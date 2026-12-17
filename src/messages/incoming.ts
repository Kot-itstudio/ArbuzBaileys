import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { downloadMediaMessage, getInteractiveResponse } from '../baileys.js';
import type { InteractiveResponse, proto, WAMessage } from '../baileys.js';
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
  isPtv?: boolean;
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
  const video = content.ptvMessage ?? content.videoMessage;
  if (video) {
    return {
      kind: 'video',
      viewOnce,
      mimetype: video.mimetype ?? undefined,
      caption: video.caption ?? undefined,
      seconds: video.seconds ?? undefined,
      isGif: video.gifPlayback ?? false,
      isPtv: Boolean(content.ptvMessage),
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
  const direct =
    content.conversation ??
    content.extendedTextMessage?.text ??
    content.imageMessage?.caption ??
    content.videoMessage?.caption ??
    content.documentMessage?.caption ??
    content.buttonsResponseMessage?.selectedDisplayText ??
    content.templateButtonReplyMessage?.selectedDisplayText ??
    content.listResponseMessage?.title ??
    content.interactiveResponseMessage?.body?.text ??
    content.pollCreationMessage?.name ??
    content.pollCreationMessageV3?.name ??
    undefined;
  if (direct !== undefined) return direct;

  const edited = content.protocolMessage?.editedMessage;
  if (edited) {
    return getMessageText({ key: message.key, message: edited });
  }
  return undefined;
}

export interface PollCreationInfo {
  name: string;
  options: string[];
  selectableCount: number;
}

/**
 * Extracts normalized poll metadata from a `pollCreationMessage` or `pollCreationMessageV3`.
 */
export function getPollCreationInfo(message: WAMessage): PollCreationInfo | undefined {
  const content = getMessageContent(message);
  if (!content) return undefined;
  const poll = content.pollCreationMessage ?? content.pollCreationMessageV3;
  if (!poll?.name) return undefined;
  const options = (poll.options ?? [])
    .map((opt) => opt.optionName)
    .filter((name): name is string => typeof name === 'string' && name.length > 0);
  return {
    name: poll.name,
    options,
    selectableCount: poll.selectableOptionsCount ?? 1,
  };
}

export function getQuotedMessage(message: WAMessage): WAMessage | undefined {
  const content = getMessageContent(message);
  if (!content) return undefined;
  for (const value of Object.values(content)) {
    if (!value || typeof value !== 'object') continue;
    const ctx = (value as { contextInfo?: proto.IContextInfo | null }).contextInfo;
    if (ctx?.quotedMessage && ctx.stanzaId) {
      return {
        key: {
          remoteJid: ctx.remoteJid ?? message.key.remoteJid,
          id: ctx.stanzaId,
          participant: ctx.participant ?? undefined,
          fromMe: false,
        },
        message: ctx.quotedMessage,
      };
    }
  }
  return undefined;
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

export async function saveIncomingMedia(
  message: WAMessage,
  filePath: string,
  options: Omit<DownloadIncomingMediaOptions, 'type'> = {},
): Promise<string> {
  await mkdir(dirname(filePath), { recursive: true });
  const stream = await downloadIncomingMedia(message, { ...options, type: 'stream' });
  await pipeline(stream, createWriteStream(filePath));
  return filePath;
}

export function getMessageContent(message: WAMessage): proto.IMessage | undefined {
  return message.message ? unwrapMessage(message.message) : undefined;
}

export { getInteractiveResponse };
export type { InteractiveResponse };
