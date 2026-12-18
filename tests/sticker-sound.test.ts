import { execFile, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MAX_STICKER_SOUND_BYTES,
  Sticker,
  detectStickerSoundMime,
  normalizeStickerSound,
} from '../src/stickers/index.js';
import { getAudioDuration } from '../src/Utils/messages-media.js';

const execFileAsync = promisify(execFile);

function hasFfmpeg(): boolean {
  try {
    execFileSync(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const ffmpegAvailable = hasFfmpeg();

function makeWebp(): Buffer {
  const vp8 = Buffer.alloc(10);
  vp8[3] = 0x9d;
  vp8[4] = 0x01;
  vp8[5] = 0x2a;
  vp8.writeUInt16LE(512, 6);
  vp8.writeUInt16LE(512, 8);
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.write('VP8 ', 0, 4, 'ascii');
  chunkHeader.writeUInt32LE(vp8.length, 4);
  const riffHeader = Buffer.alloc(12);
  riffHeader.write('RIFF', 0, 4, 'ascii');
  riffHeader.writeUInt32LE(4 + chunkHeader.length + vp8.length, 4);
  riffHeader.write('WEBP', 8, 4, 'ascii');
  return Buffer.concat([riffHeader, chunkHeader, vp8]);
}

async function ffmpegToFile(args: string[], out: string): Promise<Buffer> {
  await execFileAsync(
    process.env.FFMPEG_PATH ?? 'ffmpeg',
    ['-y', '-hide_banner', '-loglevel', 'error', ...args, out],
    { windowsHide: true },
  );
  return readFile(out);
}

describe('detectStickerSoundMime', () => {
  it('распознаёт Ogg Opus и MP4/M4A', () => {
    const ogg = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(20), Buffer.from('OpusHead')]);
    expect(detectStickerSoundMime(ogg)).toBe('audio/ogg; codecs=opus');
    const mp4 = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypM4A '), Buffer.alloc(8)]);
    expect(detectStickerSoundMime(mp4)).toBe('audio/mp4');
    expect(detectStickerSoundMime(Buffer.from('ID3-mp3'))).toBeUndefined();
    expect(detectStickerSoundMime(Buffer.concat([Buffer.from('OggS'), Buffer.from('vorbis')]))).toBeUndefined();
  });
});

describe.skipIf(!ffmpegAvailable)('normalizeStickerSound (ffmpeg)', () => {
  let dir = '';
  let wav: Buffer;
  let ogg: Buffer;
  let longWav: Buffer;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'arb-sound-test-'));
    wav = await ffmpegToFile(
      ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-ar', '48000', '-ac', '1'],
      join(dir, 'short.wav'),
    );
    ogg = await ffmpegToFile(
      ['-i', join(dir, 'short.wav'), '-c:a', 'libopus', '-b:a', '32k', '-f', 'ogg'],
      join(dir, 'short.ogg'),
    );
    longWav = await ffmpegToFile(
      ['-f', 'lavfi', '-i', 'sine=frequency=220:duration=35', '-ar', '48000', '-ac', '1'],
      join(dir, 'long.wav'),
    );
  }, 60_000);

  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('оставляет подходящий Ogg Opus без изменений', async () => {
    const result = await normalizeStickerSound(ogg);
    expect(result.equals(ogg)).toBe(true);
    expect(result.length).toBeLessThanOrEqual(MAX_STICKER_SOUND_BYTES);
  });

  it('конвертирует WAV в Ogg Opus в пределах лимитов', async () => {
    const result = await normalizeStickerSound({ url: join(dir, 'short.wav') });
    expect(detectStickerSoundMime(result)).toBe('audio/ogg; codecs=opus');
    expect(result.length).toBeLessThanOrEqual(MAX_STICKER_SOUND_BYTES);
    const duration = await getAudioDuration(result);
    expect(duration).toBeGreaterThan(0.8);
    expect(duration).toBeLessThanOrEqual(30);
  }, 30_000);

  it('обрезает слишком длинный звук до 30 секунд', async () => {
    const result = await normalizeStickerSound(longWav);
    expect(detectStickerSoundMime(result)).toBe('audio/ogg; codecs=opus');
    const duration = await getAudioDuration(result);
    expect(duration).toBeGreaterThan(28);
    expect(duration).toBeLessThanOrEqual(30);
  }, 30_000);

  it('отклоняет нечитаемый звук', async () => {
    await expect(normalizeStickerSound(Buffer.from('not audio at all'))).rejects.toThrow(
      /Failed to normalize sticker sound/,
    );
  }, 30_000);

  it('Sticker.toMessage нормализует звук для WhatsApp', async () => {
    const sticker = new Sticker(makeWebp(), {
      pack: 'Sound Pack',
      author: 'ArbuzBot',
      sound: wav,
    });
    const message = (await sticker.toMessage()) as { sticker: Buffer; sound?: Buffer };
    expect(Buffer.isBuffer(message.sticker)).toBe(true);
    expect(Buffer.isBuffer(message.sound)).toBe(true);
    expect(detectStickerSoundMime(message.sound!)).toBe('audio/ogg; codecs=opus');
    const duration = await getAudioDuration(message.sound!);
    expect(duration).toBeGreaterThan(0.8);
    expect(duration).toBeLessThanOrEqual(30);
    const saved = join(dir, 'message-sound.ogg');
    await writeFile(saved, message.sound!);
    expect((await readFile(saved)).equals(message.sound!)).toBe(true);
  }, 30_000);
});
