import { randomBytes, randomUUID } from 'node:crypto';
import { proto } from '../baileys.js';

export interface RichImage {
  url: string;
  mimeType?: string;
  width?: number;
  height?: number;

  inline?: boolean;
}

export interface RichMenuHeader {
  title?: string;

  disclaimer?: boolean;
  disclaimerText?: string;
  image?: RichImage;
}

export interface RichMenuCard {
  title?: string;
  buttons?: string[];
  toast?: string;
}

export interface RichMenuBody {
  title?: string;

  buttons?: string[];

  toast?: string;

  carousel?: boolean;

  row?: boolean;
  cards?: RichMenuCard[];
}

export interface RichMenuFooter {
  text?: string;
  url?: string;
  image?: RichImage;
}

export interface RichMenuOptions {
  header?: RichMenuHeader;
  body?: RichMenuBody;
  footer?: RichMenuFooter;
  contextInfo?: proto.IContextInfo;
}

function mediaItem(image: RichImage, defaults: { width: number; height: number }): object {
  return {
    __typename: 'GenAIMediaItem',
    mime_type: image.mimeType ?? 'image/png',
    url: image.url,
    url_fallback: image.url,
    width: image.width ?? defaults.width,
    height: image.height ?? defaults.height,
    expiration_timestamp_ms: Date.now() + 86_400_000,
  };
}

function markdownImage(image: RichImage, height: number, padding: number): object {
  return {
    __typename: 'GenAIMarkdownTextUXPrimitive',
    text: '{{header}}.{{/header}}',
    inline_entities: [
      {
        __typename: 'GenAITextInlineEntity',
        key: 'header',
        metadata: {
          __typename: 'GenAILatexItem',
          latex_expression: '.',
          font_height: height,
          padding,
          latex_image: mediaItem(image, { width: 100, height: 100 }),
        },
      },
    ],
  };
}

function cta(label: string, toast: string): object {
  return {
    label,
    state: 'PENDING',
    kind: 'OTHER',
    tool_call_id: randomBytes(8).toString('hex'),
    toast: { label: toast, __typename: 'GenAI3PExtWidgetToast' },
    __typename: 'GenAI3PExtWidgetCTA',
  };
}

function widgetSection(title: string, buttons: string[], toast: string): object {
  return {
    __typename: 'GenAI3PExtWidgetPrimitive',
    header: { __typename: 'GenAI3PExtWidgetStandardHeader', title },
    body: {
      __typename: 'GenAI3PExtCalendarEventList',
      ctas: buttons.map((label) => cta(label, toast)),
      sections: [],
    },
  };
}

function section(viewModel: object): object {
  return { __typename: 'GenAIUnifiedResponseSection', view_model: viewModel };
}

function encode(payload: unknown): Uint8Array {
  return Buffer.from(JSON.stringify(payload), 'utf8');
}

export function buildRichMenu(options: RichMenuOptions = {}): proto.IMessage {
  const sections: object[] = [];
  let contextInfo: proto.IMessage['messageContextInfo'] | undefined;

  const { header } = options;
  if (header) {
    if (header.disclaimer) {
      contextInfo = {
        botMetadata: { messageDisclaimerText: header.disclaimerText ?? ' ' },
      };
    }
    if (header.title) {
      sections.push(
        section({
          __typename: 'GenAISingleLayoutViewModel',
          primitive: { __typename: 'FOATextPrimitive', text: `# ${header.title}` },
        }),
      );
    }
    if (header.image?.url) {
      if (header.image.inline) {
        sections.push(
          section({
            __typename: 'GenAISingleLayoutViewModel',
            primitive: markdownImage(header.image, 24, 4),
          }),
        );
      } else {
        sections.push(
          section({
            __typename: 'GenAISingleLayoutViewModel',
            primitive: {
              __typename: 'GenAIImagePrimitive',
              preview_image: mediaItem(header.image, { width: 500, height: 500 }),
              full_image: mediaItem(header.image, { width: 500, height: 500 }),
            },
          }),
        );
      }
    }
  }

  const { body } = options;
  if (body) {
    if (body.carousel || body.row) {
      const cards = body.cards ?? [];
      if (cards.length > 0) {
        sections.push(
          section({
            primitives: cards.map((card) =>
              widgetSection(card.title ?? '', card.buttons ?? [], card.toast ?? ''),
            ),
            __typename: body.carousel
              ? 'GenAIHScrollLayoutViewModel'
              : 'GenAIActionRowLayoutViewModel',
          }),
        );
      }
    } else if (body.buttons && body.buttons.length > 0) {
      sections.push(
        section({
          primitive: widgetSection(body.title ?? '', body.buttons, body.toast ?? ''),
          __typename: 'GenAISingleLayoutViewModel',
        }),
      );
    }
  }

  const { footer } = options;
  if (footer) {
    const primitives: object[] = [];
    if (footer.url) {
      primitives.push({
        cta_text: footer.text || 'Open',
        cta_type: 'OPEN_URL',
        cta_url: footer.url,
        __typename: 'GenAIFooterActionPrimitive',
      });
    } else if (footer.text) {
      primitives.push({
        __typename: 'FOATextPrimitive',
        text: footer.text,
      });
    }
    if (footer.image?.url) {
      primitives.push(markdownImage(footer.image, 24, -5));
    }

    if (primitives.length > 0) {
      sections.push({
        view_model: {
          primitives,
          __typename: 'GenAIActionRowLayoutViewModel',
        },
      });
    }
  }

  return {
    ...(contextInfo ? { messageContextInfo: contextInfo } : {}),
    botForwardedMessage: {
      message: {
        richResponseMessage: {
          unifiedResponse: { data: encode({ sections }) },
          contextInfo: {
            isForwarded: true,
            forwardOrigin: proto.ContextInfo.ForwardOrigin.META_AI,
            ...(options.contextInfo ?? {}),
          },
        },
      },
    },
  };
}

export function buildHtml(html: string): proto.IMessage {
  return {
    botForwardedMessage: {
      message: {
        richResponseMessage: {
          messageType: proto.AIRichResponseMessageType.AI_RICH_RESPONSE_TYPE_STANDARD,
          unifiedResponse: {
            data: encode({
              __typename: 'GenAIUnifiedResponse',
              response_id: randomUUID(),
              sections: [
                {
                  __typename: 'GenAIUnifiedResponseSection',
                  view_model: {
                    __typename: 'GenAISingleLayoutViewModel',
                    primitive: {
                      __typename: 'FOAHtmlPrimitiveDemoDONOTUSE',
                      trusted_sources: [],
                      payload: html.trim(),
                    },
                  },
                },
              ],
            }),
          },
          contextInfo: {
            isForwarded: true,
            forwardOrigin: proto.ContextInfo.ForwardOrigin.META_AI,
          },
        },
      },
    },
  };
}
