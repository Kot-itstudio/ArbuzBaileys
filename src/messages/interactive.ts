import { getInteractiveResponse, proto } from '../baileys.js';
import type { AnyMessageContent, InteractiveResponse, WASocket } from '../baileys.js';
import type { ArbClient } from '../client/create-client.js';

export interface InteractiveButton {
  id: string;
  text: string;
}

export interface SelectListRow {
  id: string;
  title: string;
  description?: string;
}

export interface SelectListSection {
  title?: string;
  rows: SelectListRow[];
}

export interface InteractiveBuildResult {
  content: proto.IMessage;
  fallback: AnyMessageContent;
}

export interface CarouselHeader {
  title?: string;
  subtitle?: string;
  imageMessage?: proto.Message.IImageMessage;
  videoMessage?: proto.Message.IVideoMessage;
  documentMessage?: proto.Message.IDocumentMessage;
  jpegThumbnail?: Uint8Array;
}

export interface CarouselQuickReplyButton extends InteractiveButton {
  type?: 'quick_reply';
}

export interface CarouselCtaButton {
  type: 'cta_url';
  url: string;
  displayText: string;
}

export interface CarouselListButton {
  type: 'single_select';
  title: string;
  sections: SelectListSection[];
}

export interface CarouselCopyButton {
  type: 'cta_copy';
  displayText: string;
  copyCode: string;
}

export interface CarouselCallButton {
  type: 'cta_call';
  displayText: string;
  phoneNumber: string;
}

export type CarouselButton =
  | CarouselQuickReplyButton
  | CarouselCtaButton
  | CarouselListButton
  | CarouselCopyButton
  | CarouselCallButton;

export interface CarouselCard {
  text: string;
  footer?: string;
  header?: CarouselHeader;
  buttons?: CarouselButton[];
  ctaUrl?: { url: string; displayText: string };
}

export interface CarouselOptions {
  layout?: 'hscroll' | 'album';
  header?: { title?: string; subtitle?: string };
}

const MAX_QUICK_REPLIES = 3;
const MAX_LIST_ROWS = 10;
const MAX_CARDS = 10;
const MAX_CARD_BUTTONS = 3;

function nativeFlow(
  buttons: proto.Message.InteractiveMessage.NativeFlowMessage.INativeFlowButton[],
): proto.IMessage {
  return {
    interactiveMessage: {
      nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.fromObject({
        buttons,
        messageVersion: 1,
      }),
    },
  };
}

function withBodyFooter(
  base: proto.IMessage,
  body: string,
  footer?: string,
  headerTitle?: string,
): proto.IMessage {
  const interactive = base.interactiveMessage;
  if (!interactive) return base;
  interactive.body = proto.Message.InteractiveMessage.Body.fromObject({ text: body });
  if (headerTitle !== undefined) {
    interactive.header = proto.Message.InteractiveMessage.Header.fromObject({
      title: headerTitle,
      subtitle: undefined,
      hasMediaAttachment: false,
    });
  }
  if (footer)
    interactive.footer = proto.Message.InteractiveMessage.Footer.fromObject({ text: footer });
  interactive.contextInfo = {};
  return base;
}

function listFallback(title: string, text: string, sections: SelectListSection[]): string {
  const lines = [title, text, ''];
  let index = 1;
  for (const section of sections) {
    if (section.title) lines.push(section.title);
    for (const row of section.rows) {
      lines.push(`${index}. ${row.title}${row.description ? ` — ${row.description}` : ''}`);
      index += 1;
    }
  }
  return lines.join('\n');
}

function toNativeFlowButton(
  button: CarouselButton,
): proto.Message.InteractiveMessage.NativeFlowMessage.INativeFlowButton {
  if (button.type === 'cta_url') {
    return {
      name: 'cta_url',
      buttonParamsJson: JSON.stringify({ display_text: button.displayText, url: button.url }),
    };
  }
  if (button.type === 'cta_copy') {
    return {
      name: 'cta_copy',
      buttonParamsJson: JSON.stringify({
        display_text: button.displayText,
        copy_code: button.copyCode,
      }),
    };
  }
  if (button.type === 'cta_call') {
    return {
      name: 'cta_call',
      buttonParamsJson: JSON.stringify({
        display_text: button.displayText,
        phone_number: button.phoneNumber,
      }),
    };
  }
  if (button.type === 'single_select') {
    return {
      name: 'single_select',
      buttonParamsJson: JSON.stringify({
        title: button.title,
        sections: button.sections.map((section) => ({
          ...(section.title ? { title: section.title } : {}),
          rows: section.rows.map((row) => ({
            id: row.id,
            title: row.title,
            ...(row.description ? { description: row.description } : {}),
          })),
        })),
      }),
    };
  }
  return {
    name: 'quick_reply',
    buttonParamsJson: JSON.stringify({ display_text: button.text, id: button.id }),
  };
}

export function buildQuickReplies(
  text: string,
  buttons: InteractiveButton[],
  footer?: string,
): InteractiveBuildResult {
  if (buttons.length === 0 || buttons.length > MAX_QUICK_REPLIES) {
    throw new Error(`quick replies require 1..${MAX_QUICK_REPLIES} buttons`);
  }
  const flowButtons = buttons.map((button) => ({
    name: 'quick_reply',
    buttonParamsJson: JSON.stringify({ display_text: button.text, id: button.id }),
  }));
  const fallback = [text, ...buttons.map((button, index) => `${index + 1}. ${button.text}`)];
  return {
    content: withBodyFooter(nativeFlow(flowButtons), text, footer),
    fallback: { text: fallback.join('\n') },
  };
}

export function buildCtaUrl(
  text: string,
  url: string,
  displayText: string,
  footer?: string,
): InteractiveBuildResult {
  const flowButtons = [
    { name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: displayText, url }) },
  ];
  return {
    content: withBodyFooter(nativeFlow(flowButtons), text, footer),
    fallback: { text: `${text}\n${displayText}: ${url}` },
  };
}

export function buildCopyCode(
  text: string,
  copyCode: string,
  displayText = 'Copy code',
  footer?: string,
): InteractiveBuildResult {
  const flowButtons = [
    {
      name: 'cta_copy',
      buttonParamsJson: JSON.stringify({ display_text: displayText, copy_code: copyCode }),
    },
  ];
  return {
    content: withBodyFooter(nativeFlow(flowButtons), text, footer),
    fallback: { text: `${text}\n${displayText}: ${copyCode}` },
  };
}

export function buildCallButton(
  text: string,
  phoneNumber: string,
  displayText = 'Call',
  footer?: string,
): InteractiveBuildResult {
  const flowButtons = [
    {
      name: 'cta_call',
      buttonParamsJson: JSON.stringify({ display_text: displayText, phone_number: phoneNumber }),
    },
  ];
  return {
    content: withBodyFooter(nativeFlow(flowButtons), text, footer),
    fallback: { text: `${text}\n${displayText}: ${phoneNumber}` },
  };
}

export function buildLocationRequest(
  text: string,
  displayText = 'Share location',
  footer?: string,
): InteractiveBuildResult {
  const flowButtons = [
    {
      name: 'send_location',
      buttonParamsJson: JSON.stringify({ display_text: displayText }),
    },
  ];
  return {
    content: withBodyFooter(nativeFlow(flowButtons), text, footer),
    fallback: { text: `${text}\n[${displayText}]` },
  };
}

export function buildSingleSelect(
  title: string,
  text: string,
  buttonText: string,
  sections: SelectListSection[],
  footer?: string,
): InteractiveBuildResult {
  const allRows = sections.flatMap((section) => section.rows);
  if (allRows.length === 0 || allRows.length > MAX_LIST_ROWS) {
    throw new Error(`single select requires 1..${MAX_LIST_ROWS} rows total`);
  }
  const listMessage = proto.Message.ListMessage.fromObject({
    title,
    description: text,
    footerText: footer,
    buttonText,
    listType: proto.Message.ListMessage.ListType.SINGLE_SELECT,
    sections: sections.map((section) => ({
      title: section.title,
      rows: section.rows.map((row) => ({
        title: row.title,
        description: row.description,
        rowId: row.id,
      })),
    })),
  });
  return {
    content: { listMessage },
    fallback: { text: listFallback(title, text, sections) },
  };
}

export function buildListMenu(
  title: string,
  text: string,
  buttonText: string,
  sections: SelectListSection[],
  footer?: string,
): InteractiveBuildResult {
  const allRows = sections.flatMap((section) => section.rows);
  if (allRows.length === 0 || allRows.length > MAX_LIST_ROWS) {
    throw new Error(`list menu requires 1..${MAX_LIST_ROWS} rows total`);
  }
  const button = {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: buttonText,
      sections: sections.map((section) => ({
        ...(section.title ? { title: section.title } : {}),
        rows: section.rows.map((row) => ({
          id: row.id,
          title: row.title,
          ...(row.description ? { description: row.description } : {}),
        })),
      })),
    }),
  };
  return {
    content: withBodyFooter(nativeFlow([button]), text, footer, title),
    fallback: { text: listFallback(title, text, sections) },
  };
}

export function buildButtons(
  body: string,
  buttons: InteractiveButton[],
  opts: { title?: string; footer?: string } = {},
): AnyMessageContent {
  if (buttons.length === 0 || buttons.length > MAX_QUICK_REPLIES) {
    throw new Error(`reply buttons require 1..${MAX_QUICK_REPLIES} buttons`);
  }
  return {
    replyButtons: {
      header: opts.title ? { title: opts.title } : undefined,
      body,
      footer: opts.footer,
      buttons,
    },
  };
}

export function buildCarousel(
  cards: CarouselCard[],
  text?: string,
  options: CarouselOptions = {},
): InteractiveBuildResult {
  if (cards.length === 0 || cards.length > MAX_CARDS) {
    throw new Error(`carousel requires 1..${MAX_CARDS} cards`);
  }
  const protoCards = cards.map((card) => {
    const buttons: CarouselButton[] = [...(card.buttons ?? [])];
    if (card.ctaUrl) buttons.push({ type: 'cta_url', ...card.ctaUrl });
    if (buttons.length > MAX_CARD_BUTTONS) {
      throw new Error(`carousel card supports at most ${MAX_CARD_BUTTONS} buttons`);
    }
    const headerOptions = card.header;
    const header = headerOptions
      ? proto.Message.InteractiveMessage.Header.fromObject({
          title: headerOptions.title,
          subtitle: headerOptions.subtitle,
          imageMessage: headerOptions.imageMessage,
          videoMessage: headerOptions.videoMessage,
          documentMessage: headerOptions.documentMessage,
          jpegThumbnail: headerOptions.jpegThumbnail,
          hasMediaAttachment: Boolean(
            headerOptions.imageMessage ??
            headerOptions.videoMessage ??
            headerOptions.documentMessage,
          ),
        })
      : undefined;
    return proto.Message.InteractiveMessage.fromObject({
      header,
      body: { text: card.text },
      footer: card.footer ? { text: card.footer } : undefined,
      nativeFlowMessage: {
        buttons: buttons.map(toNativeFlowButton),
        messageParamsJson: '',
        messageVersion: 1,
      },
    });
  });
  const carouselMessage: proto.Message.InteractiveMessage.ICarouselMessage = {
    cards: protoCards,
    messageVersion: 1,
    carouselCardType:
      options.layout === 'album'
        ? proto.Message.InteractiveMessage.CarouselMessage.CarouselCardType.ALBUM_IMAGE
        : proto.Message.InteractiveMessage.CarouselMessage.CarouselCardType.HSCROLL_CARDS,
  };
  const interactiveMessage = proto.Message.InteractiveMessage.fromObject({
    ...(options.header ? { header: { ...options.header, hasMediaAttachment: false } } : {}),
    ...(text ? { body: { text } } : {}),
    carouselMessage,
  });
  const content: proto.IMessage = { interactiveMessage };
  const fallbackLines: string[] = text ? [text, ''] : [];
  cards.forEach((card, index) => {
    fallbackLines.push(`${index + 1}. ${card.text}`);
    if (card.ctaUrl) fallbackLines.push(`   ${card.ctaUrl.displayText}: ${card.ctaUrl.url}`);
  });
  return { content, fallback: { text: fallbackLines.join('\n') } };
}

export function wrapInViewOnce(message: proto.IMessage): proto.IMessage {
  return { viewOnceMessage: { message } };
}

export async function sendInteractiveWithFallback(
  client: Pick<ArbClient, 'send' | 'sendInteractive'>,
  jid: string,
  built: InteractiveBuildResult,
  options: { useFallback?: boolean } = {},
) {
  if (options.useFallback) {
    return client.send(jid, built.fallback);
  }
  return client.sendInteractive(jid, built.content);
}

/**
 * @deprecated WhatsApp does not expose a per-chat interactive capability flag over Web;
 * send interactive payloads on Android or use `sendInteractiveWithFallback(..., { useFallback: true })`.
 */
export async function supportsInteractive(_socket: WASocket): Promise<boolean> {
  return false;
}

export { getInteractiveResponse };
export type { InteractiveResponse };
