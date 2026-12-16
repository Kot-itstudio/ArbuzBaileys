import { describe, expect, it } from 'vitest';
import { proto } from '../../src/index.js';
import {
  EPHEMERAL,
  buildDisappearingInChat,
  buildPoll,
  buildReaction,
  buildViewOnce,
} from '../../src/index.js';
import type { WAMessageKey } from '../../src/index.js';

const key: WAMessageKey = { remoteJid: '123@s.whatsapp.net', id: 'MSG1', fromMe: false };

function roundTrip(payload: proto.IMessage): Record<string, unknown> {
  const message = proto.Message.fromObject(payload);
  const decoded = proto.Message.decode(proto.Message.encode(message).finish());
  return decoded.toJSON() as Record<string, unknown>;
}

describe('buildReaction', () => {
  it('shape', () => {
    expect(buildReaction('🔥', key)).toEqual({ react: { text: '🔥', key } });
  });

  it('empty emoji removes reaction', () => {
    const content = buildReaction('', key) as { react: { text: string } };
    expect(content.react.text).toBe('');
  });

  it('proto round-trip: reactionMessage', () => {
    const back = roundTrip({
      reactionMessage: {
        text: '🔥',
        key: { id: 'MSG1', remoteJid: '123@s.whatsapp.net', fromMe: false },
      },
    });
    const reaction = back['reactionMessage'] as { text?: string };
    expect(reaction.text).toBe('🔥');
  });
});

describe('buildPoll', () => {
  it('shape with clamped selectableCount', () => {
    expect(buildPoll('Color?', ['Red', 'Green'], 5)).toEqual({
      poll: { name: 'Color?', values: ['Red', 'Green'], selectableCount: 2 },
    });
  });

  it('rejects empty options', () => {
    expect(() => buildPoll('X', [])).toThrow();
  });

  it('rejects more than 12 options', () => {
    expect(() =>
      buildPoll(
        'X',
        Array.from({ length: 13 }, (_, i) => `o${i}`),
      ),
    ).toThrow();
  });
});

describe('buildDisappearingInChat', () => {
  it('toggle on with EPHEMERAL constant', () => {
    expect(buildDisappearingInChat(EPHEMERAL.DAYS_7)).toEqual({
      disappearingMessagesInChat: 604_800,
    });
  });

  it('toggle off', () => {
    expect(buildDisappearingInChat(false)).toEqual({ disappearingMessagesInChat: false });
  });
});

describe('buildViewOnce', () => {
  it('adds viewOnce flag to media content', () => {
    const content = buildViewOnce({ image: Buffer.from('x'), caption: 'sec' });
    expect(content.viewOnce).toBe(true);
    expect((content as { caption?: string }).caption).toBe('sec');
  });

  it('proto round-trip: imageMessage.viewOnce survives', () => {
    const back = roundTrip({ imageMessage: { viewOnce: true, caption: 'sec' } });
    const image = back['imageMessage'] as { viewOnce?: boolean };
    expect(image.viewOnce).toBe(true);
  });
});
