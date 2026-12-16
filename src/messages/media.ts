import type { AnyMessageContent, proto, WAMediaUpload } from '../baileys.js';

export interface MediaOptions {
  mentions?: string[];
  contextInfo?: proto.IContextInfo;
  width?: number;
  height?: number;
}

export interface ImageOptions extends MediaOptions {
  caption?: string;
  jpegThumbnail?: string;
  viewOnce?: boolean;
}

export interface VideoOptions extends MediaOptions {
  caption?: string;
  gifPlayback?: boolean;
  ptv?: boolean;
  jpegThumbnail?: string;
  viewOnce?: boolean;
}

export interface AudioOptions {
  ptt?: boolean;
  seconds?: number;
  mimetype?: string;
}

export interface StickerOptions {
  isAnimated?: boolean;
  width?: number;
  height?: number;
}

export interface DocumentOptions extends MediaOptions {
  mimetype: string;
  fileName?: string;
  caption?: string;
}

function assertSource(source: WAMediaUpload, kind: string): void {
  if (Buffer.isBuffer(source)) {
    if (source.length === 0) throw new Error(`${kind} buffer is empty`);
    return;
  }
  if (!source || typeof source !== 'object') {
    throw new Error(`${kind} requires a Buffer, path, URL or stream`);
  }
}

function assertDimension(value: number | undefined, label: string): void {
  if (value === undefined) return;
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive integer`);
  }
}

function contextFor(opts: MediaOptions): proto.IContextInfo | undefined {
  if (!opts.mentions?.length && !opts.contextInfo) return undefined;
  const contextInfo: proto.IContextInfo = { ...opts.contextInfo };
  if (opts.mentions?.length) contextInfo.mentionedJid = opts.mentions;
  return contextInfo;
}

export function buildImage(image: WAMediaUpload, opts: ImageOptions = {}): AnyMessageContent {
  assertSource(image, 'image');
  assertDimension(opts.width, 'image width');
  assertDimension(opts.height, 'image height');

  const content: Record<string, unknown> = { image };
  if (opts.caption !== undefined) content.caption = opts.caption;
  if (opts.jpegThumbnail !== undefined) content.jpegThumbnail = opts.jpegThumbnail;
  if (opts.width !== undefined) content.width = opts.width;
  if (opts.height !== undefined) content.height = opts.height;
  const contextInfo = contextFor(opts);
  if (contextInfo) content.contextInfo = contextInfo;
  if (opts.viewOnce) content.viewOnce = true;
  return content as AnyMessageContent;
}

export function buildVideo(video: WAMediaUpload, opts: VideoOptions = {}): AnyMessageContent {
  assertSource(video, 'video');
  assertDimension(opts.width, 'video width');
  assertDimension(opts.height, 'video height');

  const content: Record<string, unknown> = { video };
  if (opts.caption !== undefined) content.caption = opts.caption;
  if (opts.gifPlayback) content.gifPlayback = true;
  if (opts.ptv) content.ptv = true;
  if (opts.jpegThumbnail !== undefined) content.jpegThumbnail = opts.jpegThumbnail;
  if (opts.width !== undefined) content.width = opts.width;
  if (opts.height !== undefined) content.height = opts.height;
  const contextInfo = contextFor(opts);
  if (contextInfo) content.contextInfo = contextInfo;
  if (opts.viewOnce) content.viewOnce = true;
  return content as AnyMessageContent;
}

export function buildAudio(audio: WAMediaUpload, opts: AudioOptions = {}): AnyMessageContent {
  assertSource(audio, 'audio');
  if (opts.seconds !== undefined && (!Number.isFinite(opts.seconds) || opts.seconds < 0)) {
    throw new Error('audio seconds must be a non-negative number');
  }

  const content: Record<string, unknown> = { audio };
  if (opts.ptt) content.ptt = true;
  if (opts.seconds !== undefined) content.seconds = opts.seconds;
  if (opts.mimetype !== undefined) {
    if (opts.mimetype.trim() === '') throw new Error('audio mimetype is empty');
    content.mimetype = opts.mimetype;
  }
  return content as AnyMessageContent;
}

export function buildSticker(sticker: WAMediaUpload, opts: StickerOptions = {}): AnyMessageContent {
  assertSource(sticker, 'sticker');
  assertDimension(opts.width, 'sticker width');
  assertDimension(opts.height, 'sticker height');

  const content: Record<string, unknown> = { sticker };
  if (opts.isAnimated) content.isAnimated = true;
  if (opts.width !== undefined) content.width = opts.width;
  if (opts.height !== undefined) content.height = opts.height;
  return content as AnyMessageContent;
}

export function buildDocument(document: WAMediaUpload, opts: DocumentOptions): AnyMessageContent {
  assertSource(document, 'document');
  if (!opts.mimetype || opts.mimetype.trim() === '') {
    throw new Error('document mimetype is required');
  }

  const content: Record<string, unknown> = { document, mimetype: opts.mimetype };
  if (opts.fileName !== undefined) content.fileName = opts.fileName;
  if (opts.caption !== undefined) content.caption = opts.caption;
  const contextInfo = contextFor(opts);
  if (contextInfo) content.contextInfo = contextInfo;
  return content as AnyMessageContent;
}
