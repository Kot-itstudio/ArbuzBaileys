import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { WAMediaUpload } from '../baileys.js';
import { getAudioDuration, getStream } from '../Utils/messages-media.js';

const execFileAsync = promisify(execFile);

export const MAX_STICKER_SOUND_BYTES = 1_000_000;
export const MAX_STICKER_SOUND_SECONDS = 30;

const OPUS_BITRATES = [64, 48, 32, 24, 16, 12] as const;
const DURATION_TOLERANCE_SEC = 0.05;

export interface StickerSoundNormalizeOptions {
  ffmpegPath?: string;
  maxBytes?: number;
  maxSeconds?: number;
}

export type StickerSoundMime = 'audio/ogg; codecs=opus' | 'audio/mp4';

export function detectStickerSoundMime(buffer: Buffer): StickerSoundMime | undefined {
  if (buffer.length >= 4 && buffer.toString('latin1', 0, 4) === 'OggS') {
    const window = buffer.subarray(0, Math.min(buffer.length, 4096)).toString('latin1');
    if (window.includes('OpusHead')) return 'audio/ogg; codecs=opus';
  }
  if (buffer.length >= 8 && buffer.toString('latin1', 4, 8) === 'ftyp') {
    return 'audio/mp4';
  }
  return undefined;
}

async function readUpload(source: WAMediaUpload): Promise<Buffer> {
  if (Buffer.isBuffer(source)) {
    if (source.length === 0) throw new Error('Sticker sound is empty');
    return source;
  }
  const { stream } = await getStream(source);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const buffer = Buffer.concat(chunks);
  if (buffer.length === 0) throw new Error('Sticker sound is empty');
  return buffer;
}

function resolveFfmpeg(explicit?: string): string {
  if (explicit) return explicit;
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  return 'ffmpeg';
}

async function runFfmpeg(ffmpeg: string, args: string[]): Promise<void> {
  await execFileAsync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', ...args], {
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  });
}

function isWithinLimits(
  buffer: Buffer,
  mime: StickerSoundMime | undefined,
  maxBytes: number,
  maxSeconds: number,
): boolean {
  return Boolean(mime) && buffer.length <= maxBytes && maxSeconds > 0;
}

async function fitsDuration(buffer: Buffer, maxSeconds: number): Promise<boolean> {
  const duration = await getAudioDuration(buffer);
  return Boolean(duration) && duration! <= maxSeconds + DURATION_TOLERANCE_SEC;
}

async function transcodeToOpus(
  input: Buffer,
  ffmpeg: string,
  maxBytes: number,
  maxSeconds: number,
): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'arb-sticker-sound-'));
  const inputPath = join(dir, 'input.bin');
  try {
    await writeFile(inputPath, input);
    let lastError = 'ffmpeg did not produce sticker sound';
    for (const bitrate of OPUS_BITRATES) {
      const outputPath = join(dir, `output-${bitrate}.ogg`);
      try {
        await runFfmpeg(ffmpeg, [
          '-i',
          inputPath,
          '-t',
          String(maxSeconds),
          '-vn',
          '-map_metadata',
          '-1',
          '-ac',
          '1',
          '-ar',
          '48000',
          '-c:a',
          'libopus',
          '-b:a',
          `${bitrate}k`,
          '-vbr',
          'on',
          '-application',
          'audio',
          '-f',
          'ogg',
          outputPath,
        ]);
        const output = await readFile(outputPath);
        if (
          output.length > 0 &&
          output.length <= maxBytes &&
          detectStickerSoundMime(output) === 'audio/ogg; codecs=opus' &&
          (await fitsDuration(output, maxSeconds))
        ) {
          return output;
        }
        lastError = `result does not fit sticker sound limits (${output.length} bytes, bitrate ${bitrate}k)`;
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        break;
      }
    }
    throw new Error(`Failed to normalize sticker sound: ${lastError}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Prepares a sound for a WhatsApp sound sticker. Ogg Opus and MP4/M4A files
 * that already fit the limits (<= 1 MB, <= 30 s) pass through unchanged.
 * Everything else is transcoded with ffmpeg to mono Ogg Opus, trimmed to 30 s
 * and re-encoded at a lower bitrate if it exceeds 1 MB.
 */
export async function normalizeStickerSound(
  source: WAMediaUpload,
  options: StickerSoundNormalizeOptions = {},
): Promise<Buffer> {
  const maxBytes = options.maxBytes ?? MAX_STICKER_SOUND_BYTES;
  const maxSeconds = options.maxSeconds ?? MAX_STICKER_SOUND_SECONDS;
  const raw = await readUpload(source);
  const mime = detectStickerSoundMime(raw);
  if (
    isWithinLimits(raw, mime, maxBytes, maxSeconds) &&
    (await fitsDuration(raw, maxSeconds))
  ) {
    return raw;
  }
  return transcodeToOpus(raw, resolveFfmpeg(options.ffmpegPath), maxBytes, maxSeconds);
}
