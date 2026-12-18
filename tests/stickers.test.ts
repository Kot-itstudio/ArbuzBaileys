import { describe, expect, it, vi } from 'vitest';
import type { WAMessage } from '../src/index.js';
import type * as BaileysModule from '../src/baileys.js';
import {
  Sticker,
  StickerTypes,
  buildStickerMaskPgm,
  injectStickerExif,
  readStickerExif,
  stealSticker,
} from '../src/stickers/index.js';

vi.mock('../src/baileys.js', async () => {
  const actual = await vi.importActual<typeof BaileysModule>('../src/baileys.js');
  return {
    ...actual,
    downloadMediaMessage: vi.fn(async () => makeMinimalVp8Webp(512, 512)),
  };
});

function makeMinimalVp8Webp(width = 512, height = 512): Buffer {
  // Minimal valid RIFF + WEBP + VP8 keyframe chunk
  const vp8 = Buffer.alloc(10);
  vp8[3] = 0x9d;
  vp8[4] = 0x01;
  vp8[5] = 0x2a;
  vp8.writeUInt16LE(width & 0x3fff, 6);
  vp8.writeUInt16LE(height & 0x3fff, 8);

  const chunkHeader = Buffer.alloc(8);
  chunkHeader.write('VP8 ', 0, 4, 'ascii');
  chunkHeader.writeUInt32LE(vp8.length, 4);

  const riffHeader = Buffer.alloc(12);
  riffHeader.write('RIFF', 0, 4, 'ascii');
  riffHeader.writeUInt32LE(4 + 8 + vp8.length, 4);
  riffHeader.write('WEBP', 8, 4, 'ascii');

  return Buffer.concat([riffHeader, chunkHeader, vp8]);
}

function makeAnimatedVp8xWebp(): Buffer {
  const vp8x = Buffer.alloc(10);
  vp8x[0] = 0x02; // ANIM flag
  const vp8xHdr = Buffer.alloc(8);
  vp8xHdr.write('VP8X', 0, 4, 'ascii');
  vp8xHdr.writeUInt32LE(10, 4);

  const anim = Buffer.alloc(6);
  const animHdr = Buffer.alloc(8);
  animHdr.write('ANIM', 0, 4, 'ascii');
  animHdr.writeUInt32LE(6, 4);

  const body = Buffer.concat([vp8xHdr, vp8x, animHdr, anim]);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 4, 'ascii');
  riff.writeUInt32LE(4 + body.length, 4);
  riff.write('WEBP', 8, 4, 'ascii');
  return Buffer.concat([riff, body]);
}

describe('Sticker EXIF & Studio', () => {
  it('injects and reads EXIF metadata on a VP8 WebP buffer', () => {
    const raw = makeMinimalVp8Webp(512, 512);
    const tagged = injectStickerExif(raw, {
      id: 'pack-1',
      pack: 'Arbuz Pack',
      author: 'Kot-itstudio',
      categories: ['🍉', '🔥'],
    });

    expect(tagged.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(tagged.subarray(8, 12).toString('ascii')).toBe('WEBP');
    expect(tagged.includes(Buffer.from('VP8X', 'ascii'))).toBe(true);
    expect(tagged.includes(Buffer.from('EXIF', 'ascii'))).toBe(true);

    const parsed = readStickerExif(tagged);
    expect(parsed).toEqual({
      id: 'pack-1',
      pack: 'Arbuz Pack',
      author: 'Kot-itstudio',
      categories: ['🍉', '🔥'],
      androidAppStoreLink: undefined,
      iosAppStoreLink: undefined,
    });
  });

  it('preserves ANIM flag when tagging animated VP8X WebP', () => {
    const raw = makeAnimatedVp8xWebp();
    const tagged = injectStickerExif(raw, { pack: 'Anim', author: 'Bot' });
    const vp8xOffset = tagged.indexOf(Buffer.from('VP8X', 'ascii'));
    const flags = tagged[vp8xOffset + 8]!;
    expect(flags & 0x02).toBe(0x02);
    expect(flags & 0x08).toBe(0x08);
    expect(readStickerExif(tagged)?.pack).toBe('Anim');
  });

  it('Sticker.toMessage produces sticker + sound payload without re-encoding raw WebP', async () => {
    const raw = makeMinimalVp8Webp(512, 512);
    const sound = Buffer.from('OggS-fake-sound');
    const sticker = new Sticker(raw, {
      pack: 'SoundPack',
      author: 'Me',
      type: StickerTypes.FULL,
      sound,
    });
    // Call toMessage without transform options so raw WebP passes straight to EXIF injector
    const simple = new Sticker(raw, { pack: 'SoundPack', author: 'Me', sound, normalizeSound: false });
    const msg = (await simple.toMessage()) as {
      sticker: Buffer;
      sound?: Buffer;
      width: number;
      height: number;
      isAnimated: boolean;
    };

    expect(sticker).toBeInstanceOf(Sticker);
    expect(Buffer.isBuffer(msg.sticker)).toBe(true);
    expect(readStickerExif(msg.sticker)?.pack).toBe('SoundPack');
    expect(msg.sound).toBe(sound);
    expect(msg.width).toBe(512);
    expect(msg.height).toBe(512);
    expect(msg.isAnimated).toBe(false);
  });

  it('builds valid P5 PGM alpha masks for circle and rounded ffmpeg stickers', () => {
    const circle = buildStickerMaskPgm(64, 'circle');
    const nl1 = circle.indexOf(0x0a);
    const nl2 = circle.indexOf(0x0a, nl1 + 1);
    const nl3 = circle.indexOf(0x0a, nl2 + 1);
    expect(circle.subarray(0, nl3 + 1).toString('ascii')).toBe('P5\n64 64\n255\n');
    const data = circle.subarray(nl3 + 1);
    expect(data.length).toBe(64 * 64);
    expect(data[0]).toBe(0); // outer corner transparent
    expect(data[32 * 64 + 32]).toBe(255); // center opaque

    const rounded = buildStickerMaskPgm(64, 'rounded', 12);
    expect(rounded.subarray(0, nl3 + 1).toString('ascii')).toBe('P5\n64 64\n255\n');
    expect(rounded[nl3 + 1]).toBe(0); // sharp corner transparent
    expect(rounded[nl3 + 1 + 32 * 64 + 32]).toBe(255); // center opaque
  });

  it('builds a Sticker from an incoming WAMessage and re-tags via stealSticker()', async () => {
    const incomingSticker = {
      key: { remoteJid: '1555@s.whatsapp.net', id: 'stk1' },
      message: { stickerMessage: { mimetype: 'image/webp', isAnimated: false } },
    } as unknown as WAMessage;

    const fromMsg = await Sticker.fromMessage(incomingSticker, {
      pack: 'FromMessagePack',
      author: 'ArbuzBot',
    });
    const built = await fromMsg.toBuffer();
    expect(readStickerExif(built)?.pack).toBe('FromMessagePack');

    const stolen = await stealSticker(incomingSticker, {
      pack: 'Stolen',
      author: 'Thief',
      categories: ['🍉'],
    });
    expect(readStickerExif(stolen)).toMatchObject({ pack: 'Stolen', author: 'Thief' });
  });
});
