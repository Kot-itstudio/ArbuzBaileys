import { jidNormalizedUser } from '../baileys.js';
import type { AnyMessageContent, proto, WAUrlInfo, WAMessage } from '../baileys.js';

export interface TextOptions {
  mentions?: string[];
  quoted?: WAMessage;
  userJid?: string;
  chatJid?: string;
}

export function buildText(text: string, opts: TextOptions = {}): AnyMessageContent {
  const contextInfo: proto.IContextInfo = {};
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
  const hasContext =
    contextInfo.mentionedJid !== undefined ||
    contextInfo.stanzaId !== undefined ||
    contextInfo.quotedMessage !== undefined;
  return hasContext ? { text, contextInfo } : { text };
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

export interface LinkPreviewOptions {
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
  return { text, linkPreview };
}
