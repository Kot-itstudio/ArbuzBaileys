import { describe, expect, it } from 'vitest';
import { proto } from '../../src/index.js';
import { buildCarousel, wrapInViewOnce } from '../../src/index.js';

type LooseCard = {
  header?: {
    title?: string;
    subtitle?: string;
    hasMediaAttachment?: boolean;
    imageMessage?: { url?: string };
  };
  body?: { text?: string };
  nativeFlowMessage?: {
    buttons?: { name?: string; buttonParamsJson?: string }[];
    messageParamsJson?: string;
  };
};

type LooseCarousel = {
  cards?: LooseCard[];
  messageVersion?: number;
  carouselCardType?: string;
};

function roundTrip(payload: proto.IMessage): Record<string, unknown> {
  const message = proto.Message.fromObject(payload);
  const decoded = proto.Message.decode(proto.Message.encode(message).finish());
  return decoded.toJSON() as Record<string, unknown>;
}

function carouselOf(content: unknown): LooseCarousel | undefined {
  return (content as { interactiveMessage?: { carouselMessage?: LooseCarousel } })
    .interactiveMessage?.carouselMessage;
}

describe('buildCarousel', () => {
  it('builds cards and numbered fallback', () => {
    const { content, fallback } = buildCarousel(
      [{ text: 'Card one' }, { text: 'Card two', footer: 'f2' }],
      'Browse:',
    );
    const cards = carouselOf(content)?.cards;
    expect(cards?.length).toBe(2);
    expect(cards?.[0]?.body?.text).toBe('Card one');
    expect((fallback as { text: string }).text).toContain('1. Card one');
    expect((fallback as { text: string }).text).toContain('2. Card two');
  });

  it('cta card produces cta_url button', () => {
    const { content } = buildCarousel([
      { text: 'Site', ctaUrl: { url: 'https://example.com', displayText: 'Open' } },
    ]);
    const btn = carouselOf(content)?.cards?.[0]?.nativeFlowMessage?.buttons?.[0];
    expect(btn?.name).toBe('cta_url');
  });

  it('rejects 0 or more than 10 cards', () => {
    expect(() => buildCarousel([])).toThrow();
    const many = Array.from({ length: 11 }, (_, i) => ({ text: `c${i}` }));
    expect(() => buildCarousel(many)).toThrow();
  });

  it('sets messageVersion 1 and HSCROLL_CARDS by default', () => {
    const { content } = buildCarousel([{ text: 'Card' }]);
    const carousel = carouselOf(content);
    expect(carousel?.messageVersion).toBe(1);
    expect(carousel?.carouselCardType).toBe(
      proto.Message.InteractiveMessage.CarouselMessage.CarouselCardType.HSCROLL_CARDS,
    );
    expect(carousel?.cards?.[0]?.nativeFlowMessage?.messageParamsJson).toBe('');
  });

  it('supports explicit hscroll and album layouts', () => {
    const hscroll = buildCarousel([{ text: 'Card' }], undefined, { layout: 'hscroll' });
    expect(carouselOf(hscroll.content)?.carouselCardType).toBe(
      proto.Message.InteractiveMessage.CarouselMessage.CarouselCardType.HSCROLL_CARDS,
    );
    const album = buildCarousel([{ text: 'Card' }], undefined, { layout: 'album' });
    expect(carouselOf(album.content)?.carouselCardType).toBe(
      proto.Message.InteractiveMessage.CarouselMessage.CarouselCardType.ALBUM_IMAGE,
    );
  });

  it('keeps up to 3 mixed buttons in insertion order', () => {
    const { content } = buildCarousel([
      {
        text: 'Card',
        buttons: [
          {
            type: 'single_select',
            title: 'Options',
            sections: [{ title: 'S', rows: [{ id: 'r1', title: 'Row' }] }],
          },
          { id: 'yes', text: 'Yes' },
          { type: 'cta_url', url: 'https://example.com', displayText: 'Open' },
        ],
      },
    ]);
    const buttons = carouselOf(content)?.cards?.[0]?.nativeFlowMessage?.buttons;
    expect(buttons?.map((b) => b.name)).toEqual(['single_select', 'quick_reply', 'cta_url']);
    expect(JSON.parse(buttons?.[0]?.buttonParamsJson ?? '{}')).toMatchObject({
      title: 'Options',
      sections: [{ rows: [{ id: 'r1', title: 'Row' }] }],
    });
  });

  it('rejects more than 3 buttons per card instead of slicing', () => {
    expect(() =>
      buildCarousel([
        {
          text: 'Card',
          buttons: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
            { id: 'c', text: 'C' },
            { id: 'd', text: 'D' },
          ],
        },
      ]),
    ).toThrow();
  });

  it('adds card header with uploaded media and top-level header', () => {
    const { content } = buildCarousel(
      [
        {
          text: 'Card',
          header: { title: 'Title', subtitle: 'Sub', imageMessage: { url: 'https://img' } },
        },
      ],
      'Browse',
      { header: { title: 'Deck', subtitle: 'Top' } },
    );
    const card = carouselOf(content)?.cards?.[0];
    expect(card?.header).toMatchObject({
      title: 'Title',
      subtitle: 'Sub',
      hasMediaAttachment: true,
      imageMessage: { url: 'https://img' },
    });
    const interactive = (content as { interactiveMessage?: { header?: { title?: string } } })
      .interactiveMessage;
    expect(interactive?.header?.title).toBe('Deck');
  });

  it('proto round-trip: builder output survives encode/decode', () => {
    const { content } = buildCarousel(
      [
        {
          text: 'Card one',
          header: { title: 'Header', imageMessage: { url: 'https://img' } },
          buttons: [{ id: 'y', text: 'Yes' }],
        },
      ],
      'Browse',
      { layout: 'album' },
    );
    const back = roundTrip(content);
    const carousel = (back['interactiveMessage'] as { carouselMessage?: LooseCarousel })
      ?.carouselMessage;
    expect(carousel?.messageVersion).toBe(1);
    expect(carousel?.carouselCardType).toBe('ALBUM_IMAGE');
    expect(carousel?.cards?.[0]?.body?.text).toBe('Card one');
    expect(carousel?.cards?.[0]?.header?.hasMediaAttachment).toBe(true);
    expect(carousel?.cards?.[0]?.header?.imageMessage?.url).toBe('https://img');
    expect(carousel?.cards?.[0]?.nativeFlowMessage?.buttons?.[0]?.name).toBe('quick_reply');
  });
});

describe('wrapInViewOnce', () => {
  it('wraps raw content and survives round-trip', () => {
    const { content } = buildCarousel([{ text: 'Card' }]);
    const wrapped = wrapInViewOnce(content);
    const back = roundTrip(wrapped);
    const inner = (back['viewOnceMessage'] as { message?: { interactiveMessage?: unknown } })
      ?.message;
    expect(inner?.interactiveMessage).toBeDefined();
  });
});
