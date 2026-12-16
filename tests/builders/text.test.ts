import { describe, expect, it } from 'vitest';
import { proto } from '../../src/index.js';
import { buildLinkPreview, buildMentions, buildReply, buildText } from '../../src/index.js';
import type { AnyMessageContent, WAMessage } from '../../src/index.js';

function roundTrip(payload: proto.IMessage): Record<string, unknown> {
  const message = proto.Message.fromObject(payload);
  const decoded = proto.Message.decode(proto.Message.encode(message).finish());
  return decoded.toJSON() as Record<string, unknown>;
}

function contextOf(content: AnyMessageContent): proto.IContextInfo | undefined {
  return (content as { contextInfo?: proto.IContextInfo }).contextInfo;
}

describe('buildText', () => {
  it('plain text shape', () => {
    expect(buildText('hello')).toEqual({ text: 'hello' });
  });

  it('proto round-trip: conversation', () => {
    const back = roundTrip({ conversation: 'hello' });
    expect(back['conversation']).toBe('hello');
  });
});

describe('buildMentions', () => {
  it('puts jids into contextInfo.mentionedJid', () => {
    const content = buildMentions('hi @123', ['1234567890@s.whatsapp.net']);
    expect(contextOf(content)?.mentionedJid).toEqual(['1234567890@s.whatsapp.net']);
  });

  it('proto round-trip: contextInfo.mentionedJid survives', () => {
    const back = roundTrip({
      extendedTextMessage: {
        text: 'hi @123',
        contextInfo: { mentionedJid: ['1234567890@s.whatsapp.net'] },
      },
    });
    const ext = back['extendedTextMessage'] as { contextInfo?: { mentionedJid?: string[] } };
    expect(ext.contextInfo?.mentionedJid).toEqual(['1234567890@s.whatsapp.net']);
  });
});

describe('buildReply', () => {
  const quoted = {
    key: { remoteJid: '123@s.whatsapp.net', id: 'ABC123', fromMe: false },
    message: { conversation: 'original' },
  } as WAMessage;

  it('fills stanzaId / participant / quotedMessage', () => {
    const ctx = contextOf(buildReply('response', quoted));
    expect(ctx?.stanzaId).toBe('ABC123');
    expect(ctx?.participant).toBe('123@s.whatsapp.net');
    expect(ctx?.quotedMessage).toEqual({ conversation: 'original' });
  });

  it('uses own JID as participant when quoting a fromMe message', () => {
    const own = {
      key: { remoteJid: '123@s.whatsapp.net', id: 'MINE', fromMe: true },
      message: { conversation: 'mine' },
    } as WAMessage;
    const ctx = contextOf(buildReply('response', own, { userJid: '999:7@s.whatsapp.net' }));
    expect(ctx?.participant).toBe('999@s.whatsapp.net');
  });

  it('does not put the counterpart JID into participant for fromMe without userJid', () => {
    const own = {
      key: { remoteJid: '123@s.whatsapp.net', id: 'MINE', fromMe: true },
      message: { conversation: 'mine' },
    } as WAMessage;
    const ctx = contextOf(buildReply('response', own));
    expect(ctx?.participant).toBeUndefined();
  });

  it('quotes a group participant and sets remoteJid only for cross-chat replies', () => {
    const group = {
      key: {
        remoteJid: 'group@g.us',
        participant: '999:3@s.whatsapp.net',
        id: 'G1',
        fromMe: false,
      },
      message: { conversation: 'original' },
    } as WAMessage;
    const sameChat = contextOf(buildReply('response', group, { chatJid: 'group@g.us' }));
    expect(sameChat?.participant).toBe('999@s.whatsapp.net');
    expect(sameChat?.remoteJid).toBeUndefined();

    const crossChat = contextOf(buildReply('response', group, { chatJid: '123@s.whatsapp.net' }));
    expect(crossChat?.remoteJid).toBe('group@g.us');
  });

  it('proto round-trip: reply context survives', () => {
    const back = roundTrip({
      extendedTextMessage: {
        text: 'response',
        contextInfo: {
          stanzaId: 'ABC123',
          participant: '123@s.whatsapp.net',
          quotedMessage: { conversation: 'original' },
        },
      },
    });
    const ext = back['extendedTextMessage'] as { contextInfo?: { stanzaId?: string } };
    expect(ext.contextInfo?.stanzaId).toBe('ABC123');
  });
});

describe('buildLinkPreview', () => {
  it('returns WAUrlInfo-shaped linkPreview', () => {
    const content = buildLinkPreview(
      'see https://example.com',
      'https://example.com',
      'Example',
      'Desc',
    );
    const lp = (content as { linkPreview?: Record<string, unknown> }).linkPreview;
    expect(lp?.['canonical-url']).toBe('https://example.com');
    expect(lp?.['matched-text']).toBe('https://example.com');
    expect(lp?.title).toBe('Example');
    expect(lp?.description).toBe('Desc');
  });

  it('proto round-trip: matchedText/title/description (no canonicalUrl in proto!)', () => {
    const back = roundTrip({
      extendedTextMessage: {
        text: 'see https://example.com',
        matchedText: 'https://example.com',
        title: 'Example',
        description: 'Desc',
      },
    });
    const ext = back['extendedTextMessage'] as {
      matchedText?: string;
      title?: string;
      description?: string;
    };
    expect(ext.matchedText).toBe('https://example.com');
    expect(ext.title).toBe('Example');
    expect(ext.description).toBe('Desc');
  });

  it('thumbnail base64 becomes Buffer', () => {
    const content = buildLinkPreview('t', 'https://x.com', 'T', 'D', {
      thumbnailBase64: Buffer.from([0xff, 0xd8]).toString('base64'),
    });
    const lp = (content as { linkPreview?: { jpegThumbnail?: Buffer } }).linkPreview;
    expect(lp?.jpegThumbnail).toBeInstanceOf(Buffer);
  });
});
