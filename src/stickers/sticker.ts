import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import type sharp from 'sharp';
import type { AnyMessageContent, WAMediaUpload, WAMessage } from '../baileys.js';
import type { ArbClient } from '../client/create-client.js';
import { downloadIncomingMedia, getIncomingMediaInfo } from '../messages/incoming.js';
import { buildContextInfo } from '../messages/text.js';
import { injectStickerExif } from './exif.js';
import type { StickerExifMetadata } from './exif.js';
import { normalizeStickerSound } from './sound.js';

const execFileAsync = promisify(execFile);

export const StickerTypes = {
  FULL: 'full',
  CROPPED: 'crop',
  CIRCLE: 'circle',
  ROUNDED: 'rounded',
} as const;

export type StickerCropMode = (typeof StickerTypes)[keyof typeof StickerTypes];

export type StickerInput = Buffer | string | { url: string | URL } | Readable;

export interface StickerBuilderOptions extends StickerExifMetadata {
  type?: StickerCropMode;
  quality?: number;
  background?: string;
  fps?: number;
  maxDurationSec?: number;
  animated?: boolean;
  sound?: WAMediaUpload;
  /** Transcode the sound to Ogg Opus and enforce the WhatsApp limits (default `true`). */
  normalizeSound?: boolean;
  ffmpegPath?: string;
}

const STICKER_SIZE = 512;

function isWebpBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

function isAnimatedWebp(buf: Buffer): boolean {
  return isWebpBuffer(buf) && buf.includes(Buffer.from('ANIM', 'ascii'));
}

function isGifBuffer(buf: Buffer): boolean {
  const head = buf.subarray(0, 6).toString('ascii');
  return head === 'GIF87a' || head === 'GIF89a';
}

function isVideoBuffer(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') return true; // MP4/MOV
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return true; // WebM/MKV
  return false;
}

async function resolveInputBuffer(source: StickerInput): Promise<Buffer> {
  if (Buffer.isBuffer(source)) {
    if (source.length === 0) throw new Error('Sticker source buffer is empty');
    return source;
  }
  if (typeof source === 'string') {
    if (/^https?:\/\//i.test(source)) {
      const res = await fetch(source);
      if (!res.ok) throw new Error(`Failed to fetch sticker source: ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    }
    return readFile(source);
  }
  if (source instanceof Readable) {
    const chunks: Buffer[] = [];
    for await (const chunk of source) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
  }
  if (source && typeof source === 'object' && 'url' in source) {
    const href = source.url instanceof URL ? source.url.href : String(source.url);
    if (/^https?:\/\//i.test(href)) {
      const res = await fetch(href);
      if (!res.ok) throw new Error(`Failed to fetch sticker URL: ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    }
    return readFile(href);
  }
  throw new Error('Unsupported sticker source');
}

function resolveFfmpeg(explicit?: string): string {
  if (explicit) return explicit;
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  return 'ffmpeg';
}

async function runFfmpeg(ffmpeg: string, args: string[]): Promise<void> {
  await execFileAsync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', ...args], {
    windowsHide: true,
  });
}

function circleSvgMask(size: number, radius?: number): Buffer {
  const rx = radius ?? size / 2;
  return Buffer.from(
    `<svg width="${size}" height="${size}"><rect x="0" y="0" width="${size}" height="${size}" rx="${rx}" ry="${rx}" fill="#fff"/></svg>`,
  );
}

/**
 * Generates an anti-aliased binary P5 PGM alpha mask buffer in pure JS for ffmpeg
 * `alphamerge` filtering when creating `circle` or `rounded` stickers.
 */
export function buildStickerMaskPgm(
  size: number,
  mode: 'circle' | 'rounded',
  radius = 64,
): Buffer {
  const header = Buffer.from(`P5\n${size} ${size}\n255\n`, 'ascii');
  const pixels = Buffer.allocUnsafe(size * size);
  const center = (size - 1) / 2;
  const r = mode === 'circle' ? size / 2 : Math.min(radius, size / 2);

  for (let y = 0; y < size; y += 1) {
    const dy = Math.abs(y - center);
    const qy = mode === 'circle' ? dy : Math.max(0, dy - (center - r));
    for (let x = 0; x < size; x += 1) {
      const dx = Math.abs(x - center);
      const qx = mode === 'circle' ? dx : Math.max(0, dx - (center - r));
      const dist = Math.hypot(qx, qy);
      const alpha = Math.max(0, Math.min(255, Math.round((r - dist + 0.5) * 255)));
      pixels[y * size + x] = alpha;
    }
  }

  return Buffer.concat([header, pixels]);
}

async function convertImageWithSharp(
  input: Buffer,
  opts: StickerBuilderOptions,
): Promise<Buffer | undefined> {
  let sharpFn: typeof sharp | undefined;
  try {
    const loaded = (await import('sharp')) as unknown as { default?: typeof sharp };
    sharpFn = loaded.default ?? (loaded as unknown as typeof sharp);
  } catch {
    return undefined;
  }
  if (typeof sharpFn !== 'function') return undefined;

  const quality = Math.min(100, Math.max(1, opts.quality ?? 80));
  const mode = opts.type ?? 'full';
  const fit = mode === 'crop' || mode === 'circle' ? 'cover' : 'contain';
  const background = opts.background ?? { r: 0, g: 0, b: 0, alpha: 0 };

  let pipeline = sharpFn(input, { animated: opts.animated ?? false }).resize(
    STICKER_SIZE,
    STICKER_SIZE,
    {
      fit,
      background,
    },
  );

  if (mode === 'circle' || mode === 'rounded') {
    const mask = circleSvgMask(STICKER_SIZE, mode === 'circle' ? STICKER_SIZE / 2 : 64);
    pipeline = pipeline.composite([{ input: mask, blend: 'dest-in' }]);
  }

  return pipeline.webp({ quality, effort: 4 }).toBuffer();
}

async function convertWithFfmpeg(
  input: Buffer,
  opts: StickerBuilderOptions,
  animated: boolean,
): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'arb-sticker-'));
  const inPath = join(dir, animated ? 'input.bin' : 'input.img');
  const outPath = join(dir, 'output.webp');
  const ffmpeg = resolveFfmpeg(opts.ffmpegPath);

  try {
    await writeFile(inPath, input);
    const mode = opts.type ?? 'full';
    const scaleFilter =
      mode === 'crop' || mode === 'circle'
        ? `scale=${STICKER_SIZE}:${STICKER_SIZE}:force_original_aspect_ratio=increase,crop=${STICKER_SIZE}:${STICKER_SIZE}`
        : `scale=${STICKER_SIZE}:${STICKER_SIZE}:force_original_aspect_ratio=decrease,pad=${STICKER_SIZE}:${STICKER_SIZE}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`;

    const fps = opts.fps ?? 15;
    const maxSec = opts.maxDurationSec ?? 8;
    const quality = Math.min(100, Math.max(1, opts.quality ?? 75));
    const needsMask = mode === 'circle' || mode === 'rounded';
    const inputArgs: string[] = ['-i', inPath];
    let filterArgs: string[];

    if (needsMask) {
      const maskPath = join(dir, 'mask.pgm');
      await writeFile(maskPath, buildStickerMaskPgm(STICKER_SIZE, mode));
      if (animated) inputArgs.push('-loop', '1');
      inputArgs.push('-i', maskPath);
      const fpsChain = animated ? `fps=${fps},` : '';
      const shortest = animated ? '=shortest=1' : '';
      filterArgs = [
        '-filter_complex',
        `[0:v]${fpsChain}${scaleFilter},format=rgba[fg];[1:v]format=gray[m];[fg][m]alphamerge${shortest}[out]`,
        '-map',
        '[out]',
      ];
    } else {
      filterArgs = ['-vf', `${animated ? `fps=${fps},` : ''}${scaleFilter},format=rgba`];
    }

    const args = animated
      ? [
          ...inputArgs,
          '-t',
          String(maxSec),
          ...filterArgs,
          '-vcodec',
          'libwebp',
          '-lossless',
          '0',
          '-compression_level',
          '4',
          '-q:v',
          String(quality),
          '-loop',
          '0',
          '-an',
          '-vsync',
          '0',
          outPath,
        ]
      : [
          ...inputArgs,
          ...filterArgs,
          '-vcodec',
          'libwebp',
          '-lossless',
          '0',
          '-q:v',
          String(quality),
          outPath,
        ];

    await runFfmpeg(ffmpeg, args);
    if (!existsSync(outPath)) {
      throw new Error('ffmpeg did not produce a sticker output');
    }
    return await readFile(outPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export class Sticker {
  private readonly source: StickerInput;
  private readonly options: StickerBuilderOptions;

  constructor(source: StickerInput, options: StickerBuilderOptions = {}) {
    this.source = source;
    this.options = { ...options };
  }

  /**
   * Downloads an incoming WhatsApp image, video, GIF, or sticker message and
   * constructs a ready-to-build {@link Sticker} instance.
   */
  static async fromMessage(
    message: WAMessage,
    options: StickerBuilderOptions & { client?: Pick<ArbClient, 'socket'> } = {},
  ): Promise<Sticker> {
    const info = getIncomingMediaInfo(message);
    if (!info || (info.kind !== 'image' && info.kind !== 'video' && info.kind !== 'sticker')) {
      throw new Error('Incoming message does not contain an image, video, GIF, or sticker');
    }
    const { client, ...stickerOpts } = options;
    const buffer = await downloadIncomingMedia(message, { client });
    const animated =
      stickerOpts.animated ??
      (info.kind === 'video' || Boolean(info.isGif) || Boolean(info.isAnimated));
    return new Sticker(buffer, { ...stickerOpts, animated });
  }

  setPack(pack: string): this {
    this.options.pack = pack;
    return this;
  }

  setAuthor(author: string): this {
    this.options.author = author;
    return this;
  }

  setCategories(categories: string[]): this {
    this.options.categories = categories;
    return this;
  }

  setId(id: string): this {
    this.options.id = id;
    return this;
  }

  setSound(sound: WAMediaUpload): this {
    this.options.sound = sound;
    return this;
  }

  async toBuffer(): Promise<Buffer> {
    const raw = await resolveInputBuffer(this.source);
    const animated =
      this.options.animated ?? (isAnimatedWebp(raw) || isGifBuffer(raw) || isVideoBuffer(raw));

    let webp: Buffer;
    const needsTransform = Boolean(
      this.options.type || this.options.quality || this.options.background,
    );

    if (isWebpBuffer(raw) && !needsTransform) {
      webp = raw;
    } else if (!animated) {
      const sharpBuf = await convertImageWithSharp(raw, this.options);
      webp = sharpBuf ?? (await convertWithFfmpeg(raw, this.options, false));
    } else {
      webp = await convertWithFfmpeg(raw, this.options, true);
    }

    const hasMeta =
      this.options.pack !== undefined ||
      this.options.author !== undefined ||
      this.options.categories !== undefined ||
      this.options.id !== undefined ||
      this.options.androidAppStoreLink !== undefined ||
      this.options.iosAppStoreLink !== undefined;

    return hasMeta ? injectStickerExif(webp, this.options) : webp;
  }

  async toMessage(
    messageOpts: {
      quoted?: WAMessage;
      userJid?: string;
      chatJid?: string;
      mentions?: string[];
    } = {},
  ): Promise<AnyMessageContent> {
    const sticker = await this.toBuffer();
    const isAnimated = isAnimatedWebp(sticker);
    const contextInfo = buildContextInfo(messageOpts);
    const payload: Record<string, unknown> = {
      sticker,
      isAnimated,
      width: STICKER_SIZE,
      height: STICKER_SIZE,
    };
    if (this.options.sound) {
      payload.sound =
        this.options.normalizeSound === false
          ? this.options.sound
          : await normalizeStickerSound(this.options.sound, { ffmpegPath: this.options.ffmpegPath });
    }
    if (contextInfo) payload.contextInfo = contextInfo;
    return payload as AnyMessageContent;
  }
}

export function createSticker(source: StickerInput, options?: StickerBuilderOptions): Sticker {
  return new Sticker(source, options);
}

export async function stealSticker(
  message: WAMessage,
  options: StickerBuilderOptions & { client?: Pick<ArbClient, 'socket'>; convert?: boolean } = {},
): Promise<Buffer> {
  const { client, convert = false, ...stickerOpts } = options;
  const raw = await downloadIncomingMedia(message, { client });
  if (!isWebpBuffer(raw)) {
    if (!convert) {
      throw new Error('Incoming media is not a WebP sticker');
    }
    return new Sticker(raw, stickerOpts).toBuffer();
  }
  return injectStickerExif(raw, stickerOpts);
}
