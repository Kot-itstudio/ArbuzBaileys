import type { Transform } from 'node:stream';
import { downloadMediaMessage } from '../baileys.js';
import type { proto, WAMessage } from '../baileys.js';
import type { ArbClient } from '../client/create-client.js';
import { createLogger } from '../client/logger.js';
import { isViewOnceMessage, unwrapMessage } from '../client/message.js';

export type IncomingMediaKind = 'image' | 'video' | 'audio' | 'document' | 'sticker';

export interface IncomingMediaInfo {
  kind: IncomingMediaKind;

  viewOnce: boolean;
  mimetype?: string;
  caption?: string;
  fileName?: string;
  seconds?: number;

  isPtt?: boolean;

  isGif?: boolean;

  isAnimated?: boolean;
}

export function getIncomingMediaInfo(message: WAMessage): IncomingMediaInfo | undefined {
  if (!message.message) return undefined;
  const viewOnce = isViewOnceMessage(message.message);
  const content = unwrapMessage(message.message);

  if (content.imageMessage) {
    const image = content.imageMessage;
    return {
      kind: 'image',
      viewOnce,
      mimetype: image.mimetype ?? undefined,
      caption: image.caption ?? undefined,
    };
  }
  if (content.videoMessage) {
    const video = content.videoMessage;
    return {
      kind: 'video',
      viewOnce,
      mimetype: video.mimetype ?? undefined,
      caption: video.caption ?? undefined,
      seconds: video.seconds ?? undefined,
      isGif: video.gifPlayback ?? false,
    };
  }
  if (content.audioMessage) {
    const audio = content.audioMessage;
    return {
      kind: 'audio',
      viewOnce,
      mimetype: audio.mimetype ?? undefined,
      seconds: audio.seconds ?? undefined,
      isPtt: audio.ptt ?? false,
    };
  }
  if (content.documentMessage) {
    const document = content.documentMessage;
    return {
      kind: 'document',
      viewOnce,
      mimetype: document.mimetype ?? undefined,
      caption: document.caption ?? undefined,
      fileName: document.fileName ?? undefined,
    };
  }
  if (content.stickerMessage) {
    const sticker = content.stickerMessage;
    return {
      kind: 'sticker',
      viewOnce,
      mimetype: sticker.mimetype ?? undefined,
      isAnimated: sticker.isAnimated ?? false,
    };
  }
  return undefined;
}

export function getMessageText(message: WAMessage): string | undefined {
  if (!message.message) return undefined;
  const content = unwrapMessage(message.message);
  return (
    content.conversation ??
    content.extendedTextMessage?.text ??
    content.imageMessage?.caption ??
    content.videoMessage?.caption ??
    content.documentMessage?.caption ??
    undefined
  );
}

export interface DownloadIncomingMediaOptions {
  type?: 'buffer' | 'stream';

  client?: Pick<ArbClient, 'socket'>;
  logger?: ReturnType<typeof createLogger>;
  startByte?: number;
  endByte?: number;
  host?: string;

  request?: RequestInit;
}

export function downloadIncomingMedia(
  message: WAMessage,
  options: DownloadIncomingMediaOptions & { type: 'stream' },
): Promise<Transform>;
export function downloadIncomingMedia(
  message: WAMessage,
  options?: DownloadIncomingMediaOptions,
): Promise<Buffer>;

export async function downloadIncomingMedia(
  message: WAMessage,
  options: DownloadIncomingMediaOptions = {},
): Promise<Buffer | Transform> {
  const { type = 'buffer', client, logger, startByte, endByte, host, request } = options;
  const context = client
    ? {
        logger: logger ?? createLogger({ level: 'silent' }),
        reuploadRequest: (target: WAMessage) => client.socket.updateMediaMessage(target),
      }
    : undefined;

  return downloadMediaMessage(
    message,
    type,
    { startByte, endByte, host, options: request },
    context,
  );
}

export function getMessageContent(message: WAMessage): proto.IMessage | undefined {
  return message.message ? unwrapMessage(message.message) : undefined;
}
