import { jidNormalizedUser, proto } from '../baileys.js';
import type {
  AnyMessageContent,
  WAMessage,
  WAMessageKey,
  WAUrlInfo,
} from '../baileys.js';

export interface QuotedContextOptions {
  mentions?: string[];
  quoted?: WAMessage;
  userJid?: string;
  chatJid?: string;
  contextInfo?: proto.IContextInfo;
}

export type TextOptions = QuotedContextOptions;

export function buildContextInfo(opts: QuotedContextOptions = {}): proto.IContextInfo | undefined {
  const contextInfo: proto.IContextInfo = { ...(opts.contextInfo ?? {}) };
  if (opts.mentions && opts.mentions.length > 0) {
    contextInfo.mentionedJid = opts.mentions;
  }
  if (opts.quoted) {
    const key = opts.quoted.key;
    contextInfo.stanzaId = key.id ?? undefined;
    if (key.fromMe) {
      if (opts.userJid) contextInfo.participant = jidNormalizedUser(opts.userJid);
    } else {
      const participant = key.participant ?? key.remoteJid;
      if (participant) contextInfo.participant = jidNormalizedUser(participant);
    }
    contextInfo.quotedMessage = opts.quoted.message ?? undefined;
    const chatJid = opts.chatJid ? jidNormalizedUser(opts.chatJid) : undefined;
    const quotedChat = key.remoteJid ? jidNormalizedUser(key.remoteJid) : undefined;
    if (chatJid && quotedChat && chatJid !== quotedChat) {
      contextInfo.remoteJid = quotedChat;
    }
  }
  const hasAny =
    contextInfo.mentionedJid !== undefined ||
    contextInfo.stanzaId !== undefined ||
    contextInfo.quotedMessage !== undefined ||
    Object.keys(opts.contextInfo ?? {}).length > 0;
  return hasAny ? contextInfo : undefined;
}

export function buildText(text: string, opts: TextOptions = {}): AnyMessageContent {
  const contextInfo = buildContextInfo(opts);
  return contextInfo ? { text, contextInfo } : { text };
}

export function buildReply(
  text: string,
  quoted: WAMessage,
  opts: Omit<TextOptions, 'quoted'> = {},
): AnyMessageContent {
  return buildText(text, { ...opts, quoted });
}

export function buildMentions(
  text: string,
  jids: string[],
  opts: Omit<TextOptions, 'mentions'> = {},
): AnyMessageContent {
  return buildText(text, { ...opts, mentions: jids });
}

export interface LinkPreviewOptions extends QuotedContextOptions {
  thumbnailBase64?: string;
}

export function buildLinkPreview(
  text: string,
  url: string,
  title: string,
  description: string,
  opts: LinkPreviewOptions = {},
): AnyMessageContent {
  const linkPreview: WAUrlInfo = {
    'canonical-url': url,
    'matched-text': url,
    title,
    description,
  };
  if (opts.thumbnailBase64) {
    linkPreview.jpegThumbnail = Buffer.from(opts.thumbnailBase64, 'base64');
  }
  const contextInfo = buildContextInfo(opts);
  return contextInfo ? { text, linkPreview, contextInfo } : { text, linkPreview };
}

export function buildEdit(key: WAMessageKey, text: string): AnyMessageContent {
  return { text, edit: key };
}

export function buildDelete(key: WAMessageKey): AnyMessageContent {
  return { delete: key };
}

export function buildPin(
  key: WAMessageKey,
  timeSeconds: 86400 | 604800 | 2592000 = 86400,
): AnyMessageContent {
  return {
    pin: key,
    type: proto.PinInChat.Type.PIN_FOR_ALL,
    time: timeSeconds,
  };
}

export function buildUnpin(key: WAMessageKey): AnyMessageContent {
  return {
    pin: key,
    type: proto.PinInChat.Type.UNPIN_FOR_ALL,
  };
}

export function buildForward(message: WAMessage, force = false): AnyMessageContent {
  return { forward: message, force };
}
