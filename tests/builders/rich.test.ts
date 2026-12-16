import { describe, expect, it } from 'vitest';
import { proto } from '../../src/index.js';
import { buildHtml, buildRichMenu } from '../../src/index.js';

type DecodedSection = {
  __typename?: string;
  view_model?: {
    __typename?: string;
    primitive?: Record<string, unknown>;
    primitives?: Record<string, unknown>[];
  };
};

function decodeSections(message: proto.IMessage): DecodedSection[] {
  const data = message.botForwardedMessage?.message?.richResponseMessage?.unifiedResponse?.data;
  expect(data).toBeTruthy();
  const parsed = JSON.parse(Buffer.from(data as Uint8Array).toString('utf8')) as {
    sections: DecodedSection[];
  };
  return parsed.sections;
}

function decodeHtml(message: proto.IMessage): Record<string, unknown> {
  const data = message.botForwardedMessage?.message?.richResponseMessage?.unifiedResponse?.data;
  expect(data).toBeTruthy();
  return JSON.parse(Buffer.from(data as Uint8Array).toString('utf8')) as Record<string, unknown>;
}

describe('buildRichMenu', () => {
  it('builds header, quick-reply buttons and an open-URL footer', () => {
    const message = buildRichMenu({
      header: {
        title: 'Main Menu',
        image: { url: 'https://example.com/banner.png', width: 640, height: 320 },
      },
      body: { title: 'Pick one', buttons: ['Profile', 'Settings'], toast: 'opening...' },
      footer: { text: 'Join us', url: 'https://example.com' },
    });

    const sections = decodeSections(message);
    expect(sections).toHaveLength(4);
    expect(sections[0]?.view_model?.primitive).toMatchObject({
      __typename: 'FOATextPrimitive',
      text: '# Main Menu',
    });
    expect(sections[1]?.view_model?.primitive).toMatchObject({ __typename: 'GenAIImagePrimitive' });

    const widget = sections[2]?.view_model?.primitive as {
      header?: { title?: string };
      body?: { ctas?: { label?: string; toast?: { label?: string } }[] };
    };
    expect(widget.header?.title).toBe('Pick one');
    expect(widget.body?.ctas?.map((item) => item.label)).toEqual(['Profile', 'Settings']);
    expect(widget.body?.ctas?.[0]?.toast?.label).toBe('opening...');

    const footer = sections[3]?.view_model?.primitives?.[0] as {
      cta_text?: string;
      cta_url?: string;
      cta_type?: string;
    };
    expect(footer).toMatchObject({
      cta_text: 'Join us',
      cta_url: 'https://example.com',
      cta_type: 'OPEN_URL',
    });

    const rich = message.botForwardedMessage?.message?.richResponseMessage;
    expect(rich?.contextInfo?.isForwarded).toBe(true);
    expect(rich?.contextInfo?.forwardOrigin).toBe(proto.ContextInfo.ForwardOrigin.META_AI);
  });

  it('builds a horizontal carousel of cards', () => {
    const message = buildRichMenu({
      body: {
        carousel: true,
        cards: [
          { title: 'Card 1', buttons: ['A', 'B'], toast: 'one' },
          { title: 'Card 2', buttons: ['C'] },
        ],
      },
    });

    const sections = decodeSections(message);
    const view = sections[0]?.view_model;
    expect(view?.__typename).toBe('GenAIHScrollLayoutViewModel');
    expect(view?.primitives).toHaveLength(2);
    const first = view?.primitives?.[0] as {
      header?: { title?: string };
      body?: { ctas?: { label?: string; toast?: { label?: string } }[] };
    };
    expect(first.header?.title).toBe('Card 1');
    expect(first.body?.ctas?.map((item) => item.label)).toEqual(['A', 'B']);
    expect(first.body?.ctas?.[0]?.toast?.label).toBe('one');
  });

  it('renders inline header images as markdown entities', () => {
    const message = buildRichMenu({
      header: { image: { url: 'https://example.com/inline.png', inline: true } },
    });

    const primitive = decodeSections(message)[0]?.view_model?.primitive as {
      __typename?: string;
      inline_entities?: { metadata?: { latex_image?: { url?: string } } }[];
    };
    expect(primitive.__typename).toBe('GenAIMarkdownTextUXPrimitive');
    expect(primitive.inline_entities?.[0]?.metadata?.latex_image?.url).toBe(
      'https://example.com/inline.png',
    );
  });

  it('adds the disclaimer metadata when requested', () => {
    const message = buildRichMenu({
      header: { title: 'Hi', disclaimer: true, disclaimerText: 'AI generated' },
    });
    expect(message.messageContextInfo?.botMetadata?.messageDisclaimerText).toBe('AI generated');
  });

  it('survives a proto encode/decode round-trip', () => {
    const message = buildRichMenu({ body: { buttons: ['One'] } });
    const decoded = proto.Message.decode(
      proto.Message.encode(proto.Message.fromObject(message)).finish(),
    );
    const encoded =
      decoded.botForwardedMessage?.message?.richResponseMessage?.unifiedResponse?.data;
    expect(encoded).toBeInstanceOf(Uint8Array);
    const sections = JSON.parse(Buffer.from(encoded as Uint8Array).toString('utf8')) as {
      sections: DecodedSection[];
    };
    expect(sections.sections).toHaveLength(1);
  });
});

describe('buildHtml', () => {
  it('wraps raw HTML into a GenAI unified response', () => {
    const message = buildHtml('  <h1>Hello</h1><p>rendered</p>  ');

    const rich = message.botForwardedMessage?.message?.richResponseMessage;
    expect(rich?.messageType).toBe(proto.AIRichResponseMessageType.AI_RICH_RESPONSE_TYPE_STANDARD);
    expect(rich?.contextInfo?.forwardOrigin).toBe(proto.ContextInfo.ForwardOrigin.META_AI);

    const parsed = decodeHtml(message) as {
      __typename?: string;
      response_id?: string;
      sections?: {
        view_model?: {
          primitive?: { __typename?: string; payload?: string };
        };
      }[];
    };
    expect(parsed.__typename).toBe('GenAIUnifiedResponse');
    expect(parsed.response_id).toBeTruthy();
    expect(parsed.sections?.[0]?.view_model?.primitive).toMatchObject({
      __typename: 'FOAHtmlPrimitiveDemoDONOTUSE',
      payload: '<h1>Hello</h1><p>rendered</p>',
    });
  });

  it('survives a proto encode/decode round-trip', () => {
    const message = buildHtml('<b>ok</b>');
    const decoded = proto.Message.decode(
      proto.Message.encode(proto.Message.fromObject(message)).finish(),
    );
    expect(decoded.botForwardedMessage?.message?.richResponseMessage?.messageType).toBe(
      proto.AIRichResponseMessageType.AI_RICH_RESPONSE_TYPE_STANDARD,
    );
  });
});
