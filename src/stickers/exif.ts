import { randomUUID } from 'node:crypto';

export interface StickerExifMetadata {
  pack?: string;
  author?: string;
  categories?: string[];
  id?: string;
  androidAppStoreLink?: string;
  iosAppStoreLink?: string;
  extra?: Record<string, unknown>;
}

interface WebPChunk {
  fourcc: string;
  data: Buffer;
}

const RIFF = Buffer.from('RIFF', 'ascii');
const WEBP = Buffer.from('WEBP', 'ascii');
const VP8X_FLAG_ANIM = 0x02;
const VP8X_FLAG_EXIF = 0x08;
const VP8X_FLAG_ALPHA = 0x10;

function parseWebPChunks(webp: Buffer): WebPChunk[] {
  if (webp.length < 12 || !webp.subarray(0, 4).equals(RIFF) || !webp.subarray(8, 12).equals(WEBP)) {
    throw new Error('Input buffer is not a valid WebP RIFF file');
  }
  const chunks: WebPChunk[] = [];
  let offset = 12;
  while (offset + 8 <= webp.length) {
    const fourcc = webp.subarray(offset, offset + 4).toString('ascii');
    const size = webp.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > webp.length) break;
    chunks.push({ fourcc, data: Buffer.from(webp.subarray(dataStart, dataEnd)) });
    offset = dataEnd + (size % 2);
  }
  return chunks;
}

function buildWebPFromChunks(chunks: readonly WebPChunk[]): Buffer {
  const parts: Buffer[] = [RIFF, Buffer.alloc(4), WEBP];
  let payloadBytes = 4; // 'WEBP'
  for (const chunk of chunks) {
    const header = Buffer.alloc(8);
    header.write(chunk.fourcc, 0, 4, 'ascii');
    header.writeUInt32LE(chunk.data.length, 4);
    parts.push(header, chunk.data);
    payloadBytes += 8 + chunk.data.length;
    if (chunk.data.length % 2 === 1) {
      parts.push(Buffer.from([0]));
      payloadBytes += 1;
    }
  }
  const out = Buffer.concat(parts);
  out.writeUInt32LE(payloadBytes, 4);
  return out;
}

function dimensionsFromChunks(chunks: readonly WebPChunk[]): {
  width: number;
  height: number;
  hasAlpha: boolean;
  hasAnim: boolean;
} {
  let width = 512;
  let height = 512;
  let hasAlpha = chunks.some((c) => c.fourcc === 'ALPH');
  const hasAnim = chunks.some((c) => c.fourcc === 'ANIM');

  const vp8x = chunks.find((c) => c.fourcc === 'VP8X');
  if (vp8x && vp8x.data.length >= 10) {
    width = 1 + (vp8x.data[4]! | (vp8x.data[5]! << 8) | (vp8x.data[6]! << 16));
    height = 1 + (vp8x.data[7]! | (vp8x.data[8]! << 8) | (vp8x.data[9]! << 16));
    hasAlpha = hasAlpha || Boolean(vp8x.data[0]! & VP8X_FLAG_ALPHA);
    return { width, height, hasAlpha, hasAnim };
  }

  const vp8 = chunks.find((c) => c.fourcc === 'VP8 ');
  if (vp8 && vp8.data.length >= 10 && vp8.data[3] === 0x9d && vp8.data[4] === 0x01 && vp8.data[5] === 0x2a) {
    width = vp8.data.readUInt16LE(6) & 0x3fff;
    height = vp8.data.readUInt16LE(8) & 0x3fff;
    return { width, height, hasAlpha, hasAnim };
  }

  const vp8l = chunks.find((c) => c.fourcc === 'VP8L');
  if (vp8l && vp8l.data.length >= 5 && vp8l.data[0] === 0x2f) {
    const bits = vp8l.data.readUInt32LE(1);
    width = (bits & 0x3fff) + 1;
    height = ((bits >> 14) & 0x3fff) + 1;
    hasAlpha = hasAlpha || Boolean((bits >> 28) & 0x01);
  }

  return { width, height, hasAlpha, hasAnim };
}

function writeUInt24LE(buf: Buffer, value: number, offset: number): void {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >> 8) & 0xff;
  buf[offset + 2] = (value >> 16) & 0xff;
}

export function buildExifPayload(meta: StickerExifMetadata): Buffer {
  const jsonPayload = {
    'sticker-pack-id': meta.id ?? randomUUID(),
    'sticker-pack-name': meta.pack ?? '',
    'sticker-pack-publisher': meta.author ?? '',
    emojis: meta.categories ?? [],
    ...(meta.androidAppStoreLink ? { 'android-app-store-link': meta.androidAppStoreLink } : {}),
    ...(meta.iosAppStoreLink ? { 'ios-app-store-link': meta.iosAppStoreLink } : {}),
    ...(meta.extra ?? {}),
  };
  const jsonBuf = Buffer.from(JSON.stringify(jsonPayload), 'utf8');
  const tiffHeader = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  tiffHeader.writeUInt32LE(jsonBuf.length, 14);
  return Buffer.concat([tiffHeader, jsonBuf]);
}

export function injectStickerExif(webp: Buffer, meta: StickerExifMetadata): Buffer {
  const chunks = parseWebPChunks(webp).filter((c) => c.fourcc !== 'EXIF');
  const { width, height, hasAlpha, hasAnim } = dimensionsFromChunks(chunks);

  const vp8xIndex = chunks.findIndex((c) => c.fourcc === 'VP8X');
  if (vp8xIndex !== -1) {
    const existing = chunks[vp8xIndex]!;
    const updated = Buffer.from(existing.data);
    updated[0] = (updated[0] ?? 0) | VP8X_FLAG_EXIF | (hasAnim ? VP8X_FLAG_ANIM : 0);
    chunks[vp8xIndex] = { fourcc: 'VP8X', data: updated };
  } else {
    const vp8xData = Buffer.alloc(10);
    vp8xData[0] = VP8X_FLAG_EXIF | (hasAnim ? VP8X_FLAG_ANIM : 0) | (hasAlpha ? VP8X_FLAG_ALPHA : 0);
    writeUInt24LE(vp8xData, Math.max(0, width - 1), 4);
    writeUInt24LE(vp8xData, Math.max(0, height - 1), 7);
    chunks.unshift({ fourcc: 'VP8X', data: vp8xData });
  }

  chunks.push({ fourcc: 'EXIF', data: buildExifPayload(meta) });
  return buildWebPFromChunks(chunks);
}

export function readStickerExif(webp: Buffer): StickerExifMetadata | undefined {
  let chunks: WebPChunk[];
  try {
    chunks = parseWebPChunks(webp);
  } catch {
    return undefined;
  }
  const exifChunk = chunks.find((c) => c.fourcc === 'EXIF');
  if (!exifChunk) return undefined;
  const start = exifChunk.data.indexOf(0x7b); // '{'
  if (start === -1) return undefined;
  try {
    const parsed = JSON.parse(exifChunk.data.subarray(start).toString('utf8')) as Record<
      string,
      unknown
    >;
    return {
      id: typeof parsed['sticker-pack-id'] === 'string' ? parsed['sticker-pack-id'] : undefined,
      pack:
        typeof parsed['sticker-pack-name'] === 'string' ? parsed['sticker-pack-name'] : undefined,
      author:
        typeof parsed['sticker-pack-publisher'] === 'string'
          ? parsed['sticker-pack-publisher']
          : undefined,
      categories: Array.isArray(parsed.emojis)
        ? parsed.emojis.filter((item): item is string => typeof item === 'string')
        : undefined,
      androidAppStoreLink:
        typeof parsed['android-app-store-link'] === 'string'
          ? parsed['android-app-store-link']
          : undefined,
      iosAppStoreLink:
        typeof parsed['ios-app-store-link'] === 'string' ? parsed['ios-app-store-link'] : undefined,
    };
  } catch {
    return undefined;
  }
}
