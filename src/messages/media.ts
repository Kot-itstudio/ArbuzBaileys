import type {
  AnyMessageContent,
  proto,
  WAMediaUpload,
  WAMessage,
  WAMessageKey,
} from '../baileys.js';
import { buildContextInfo } from './text.js';

export interface MediaOptions {
  mentions?: string[];
  contextInfo?: proto.IContextInfo;
  quoted?: WAMessage;
  userJid?: string;
  chatJid?: string;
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
  seconds?: number;
  jpegThumbnail?: string;
  viewOnce?: boolean;
}

export interface AudioOptions {
  ptt?: boolean;
  seconds?: number;
  mimetype?: string;
  viewOnce?: boolean;
}

export interface StickerOptions {
  isAnimated?: boolean;
  width?: number;
  height?: number;
  sound?: WAMediaUpload;
}

export interface DocumentOptions extends MediaOptions {
  mimetype: string;
  fileName?: string;
  caption?: string;
}

export interface AlbumConfig {
  expectedImageCount?: number;
  expectedVideoCount?: number;
  mentions?: string[];
  quoted?: WAMessage;
  userJid?: string;
  chatJid?: string;
  contextInfo?: proto.IContextInfo;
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

export function buildImage(image: WAMediaUpload, opts: ImageOptions = {}): AnyMessageContent {
  assertSource(image, 'image');
  assertDimension(opts.width, 'image width');
  assertDimension(opts.height, 'image height');

  const content: Record<string, unknown> = { image };
  if (opts.caption !== undefined) content.caption = opts.caption;
  if (opts.jpegThumbnail !== undefined) content.jpegThumbnail = opts.jpegThumbnail;
  if (opts.width !== undefined) content.width = opts.width;
  if (opts.height !== undefined) content.height = opts.height;
  const contextInfo = buildContextInfo(opts);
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
  if (opts.seconds !== undefined) content.seconds = opts.seconds;
  if (opts.jpegThumbnail !== undefined) content.jpegThumbnail = opts.jpegThumbnail;
  if (opts.width !== undefined) content.width = opts.width;
  if (opts.height !== undefined) content.height = opts.height;
  const contextInfo = buildContextInfo(opts);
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
  if (opts.viewOnce) content.viewOnce = true;
  return content as AnyMessageContent;
}

export function buildSticker(sticker: WAMediaUpload, opts: StickerOptions = {}): AnyMessageContent {
  assertSource(sticker, 'sticker');
  assertDimension(opts.width, 'sticker width');
  assertDimension(opts.height, 'sticker height');
  if (opts.sound !== undefined) {
    assertSource(opts.sound, 'sticker sound');
  }

  const content: Record<string, unknown> = { sticker };
  if (opts.isAnimated) content.isAnimated = true;
  if (opts.width !== undefined) content.width = opts.width;
  if (opts.height !== undefined) content.height = opts.height;
  if (opts.sound !== undefined) content.sound = opts.sound;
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
  const contextInfo = buildContextInfo(opts);
  if (contextInfo) content.contextInfo = contextInfo;
  return content as AnyMessageContent;
}

export function buildAlbum(opts: AlbumConfig = {}): AnyMessageContent {
  const contextInfo = buildContextInfo(opts);
  const album: { expectedImageCount?: number; expectedVideoCount?: number } = {};
  if (opts.expectedImageCount !== undefined) album.expectedImageCount = opts.expectedImageCount;
  if (opts.expectedVideoCount !== undefined) album.expectedVideoCount = opts.expectedVideoCount;
  return contextInfo ? { album, contextInfo } : { album };
}

export function buildAlbumImage(
  image: WAMediaUpload,
  parent: WAMessage | WAMessageKey,
  opts: ImageOptions = {},
): AnyMessageContent {
  const base = buildImage(image, opts);
  const parentKey = 'key' in parent ? parent.key : parent;
  return { ...base, association: { type: 'MEDIA_ALBUM', parent: parentKey } } as AnyMessageContent;
}

export function buildAlbumVideo(
  video: WAMediaUpload,
  parent: WAMessage | WAMessageKey,
  opts: VideoOptions = {},
): AnyMessageContent {
  const base = buildVideo(video, opts);
  const parentKey = 'key' in parent ? parent.key : parent;
  return { ...base, association: { type: 'MEDIA_ALBUM', parent: parentKey } } as AnyMessageContent;
}
