import { describe, expect, it } from 'vitest';
import { proto } from '../../src/index.js';
import {
  buildCtaUrl,
  buildListMenu,
  buildQuickReplies,
  buildSingleSelect,
  supportsInteractive,
} from '../../src/index.js';
import type { WASocket } from '../../src/index.js';

function roundTrip(payload: proto.IMessage): Record<string, unknown> {
  const message = proto.Message.fromObject(payload);
  const decoded = proto.Message.decode(proto.Message.encode(message).finish());
  return decoded.toJSON() as Record<string, unknown>;
}

function firstButton(content: unknown): { name?: string; buttonParamsJson?: string } | undefined {
  const interactive = (
    content as {
      interactiveMessage?: {
        nativeFlowMessage?: { buttons?: { name?: string; buttonParamsJson?: string }[] };
      };
    }
  ).interactiveMessage;
  return interactive?.nativeFlowMessage?.buttons?.[0];
}

describe('buildQuickReplies', () => {
  it('produces quick_reply nativeFlow buttons + text fallback', () => {
    const { content, fallback } = buildQuickReplies('Pick one', [
      { id: 'yes', text: 'Yes' },
      { id: 'no', text: 'No' },
    ]);
    const btn = firstButton(content);
    expect(btn?.name).toBe('quick_reply');
    expect(JSON.parse(btn?.buttonParamsJson ?? '{}')).toEqual({ display_text: 'Yes', id: 'yes' });
    expect((fallback as { text: string }).text).toContain('1. Yes');
  });

  it('rejects 0 or >3 buttons', () => {
    expect(() => buildQuickReplies('x', [])).toThrow();
    expect(() =>
      buildQuickReplies('x', [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
        { id: 'c', text: 'C' },
        { id: 'd', text: 'D' },
      ]),
    ).toThrow();
  });

  it('proto round-trip: nativeFlow button survives', () => {
    const { content } = buildQuickReplies('Pick one', [{ id: 'yes', text: 'Yes' }]);
    const back = roundTrip(content);
    const interactive = back['interactiveMessage'] as {
      nativeFlowMessage?: { buttons?: { name?: string }[] };
    };
    expect(interactive?.nativeFlowMessage?.buttons?.[0]?.name).toBe('quick_reply');
  });
});

describe('buildCtaUrl', () => {
  it('produces cta_url button + link fallback', () => {
    const { content, fallback } = buildCtaUrl('Visit us', 'https://example.com', 'Open');
    const btn = firstButton(content);
    expect(btn?.name).toBe('cta_url');
    expect(JSON.parse(btn?.buttonParamsJson ?? '{}').url).toBe('https://example.com');
    expect((fallback as { text: string }).text).toContain('https://example.com');
  });
});

describe('buildSingleSelect (legacy listMessage)', () => {
  it('produces listMessage with SINGLE_SELECT + rowId + numbered fallback', () => {
    const { content, fallback } = buildSingleSelect('Choose', 'Pick a color', 'Options', [
      {
        title: 'Warm',
        rows: [
          { id: 'r', title: 'Red' },
          { id: 'o', title: 'Orange' },
        ],
      },
    ]);
    const list = (
      content as {
        listMessage?: { listType?: number; sections?: { rows?: { rowId?: string }[] }[] };
      }
    ).listMessage;
    expect(list?.listType).toBe(proto.Message.ListMessage.ListType.SINGLE_SELECT);
    expect(list?.sections?.[0]?.rows?.[0]?.rowId).toBe('r');
    expect((fallback as { text: string }).text).toContain('1. Red');
    expect((fallback as { text: string }).text).toContain('2. Orange');
  });

  it('rejects empty or >10 rows', () => {
    expect(() => buildSingleSelect('t', 'b', 'btn', [])).toThrow();
    const many = Array.from({ length: 11 }, (_, i) => ({ id: `i${i}`, title: `t${i}` }));
    expect(() => buildSingleSelect('t', 'b', 'btn', [{ rows: many }])).toThrow();
  });

  it('proto round-trip: listMessage section row survives', () => {
    const { content } = buildSingleSelect('Choose', 'Pick', 'Options', [
      { title: 'Warm', rows: [{ title: 'Red', id: 'r' }] },
    ]);
    const back = roundTrip(content);
    const list = back['listMessage'] as {
      listType?: string;
      sections?: { rows?: { rowId?: string }[] }[];
    };
    expect(list?.listType).toBe('SINGLE_SELECT');
    expect(list?.sections?.[0]?.rows?.[0]?.rowId).toBe('r');
  });
});

describe('buildListMenu (nativeFlow single_select)', () => {
  it('produces a single_select button with sections and row ids', () => {
    const { content, fallback } = buildListMenu('Menu', 'Pick one', 'Open', [
      { title: 'Warm', rows: [{ id: 'r', title: 'Red', description: 'hot' }] },
    ]);
    const btn = firstButton(content);
    expect(btn?.name).toBe('single_select');
    const params = JSON.parse(btn?.buttonParamsJson ?? '{}') as {
      title?: string;
      sections?: {
        title?: string;
        rows?: { id?: string; title?: string; description?: string }[];
      }[];
    };
    expect(params.title).toBe('Open');
    expect(params.sections?.[0]?.title).toBe('Warm');
    expect(params.sections?.[0]?.rows?.[0]).toEqual({ id: 'r', title: 'Red', description: 'hot' });
    expect((fallback as { text: string }).text).toContain('1. Red');

    const header = (
      content as { interactiveMessage?: { header?: { title?: string }; body?: { text?: string } } }
    ).interactiveMessage;
    expect(header?.header?.title).toBe('Menu');
    expect(header?.body?.text).toBe('Pick one');
  });

  it('rejects empty or >10 rows', () => {
    expect(() => buildListMenu('t', 'b', 'btn', [])).toThrow();
    const many = Array.from({ length: 11 }, (_, i) => ({ id: `i${i}`, title: `t${i}` }));
    expect(() => buildListMenu('t', 'b', 'btn', [{ rows: many }])).toThrow();
  });

  it('proto round-trip: buttonParamsJson keeps sections', () => {
    const { content } = buildListMenu('Menu', 'Pick', 'Open', [
      { title: 'Warm', rows: [{ id: 'r', title: 'Red' }] },
    ]);
    const back = roundTrip(content);
    const interactive = back['interactiveMessage'] as {
      nativeFlowMessage?: { buttons?: { name?: string; buttonParamsJson?: string }[] };
    };
    const button = interactive?.nativeFlowMessage?.buttons?.[0];
    expect(button?.name).toBe('single_select');
    expect(JSON.parse(button?.buttonParamsJson ?? '{}').sections?.[0]?.rows?.[0]?.id).toBe('r');
  });
});

describe('supportsInteractive', () => {
  it('defaults to false (conservative fallback)', async () => {
    expect(await supportsInteractive({} as WASocket)).toBe(false);
  });
});
