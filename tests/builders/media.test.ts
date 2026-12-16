import { describe, expect, it } from 'vitest';
import {
  buildAudio,
  buildDocument,
  buildImage,
  buildSticker,
  buildVideo,
} from '../../src/index.js';

const file = Buffer.from('arb-baileys');

describe('buildImage', () => {
  it('produces the baileys DX shape with caption and dimensions', () => {
    const content = buildImage(file, {
      caption: 'hello',
      width: 600,
      height: 400,
      jpegThumbnail: 'dGh1bWI=',
    });
    expect(content).toEqual({
      image: file,
      caption: 'hello',
      width: 600,
      height: 400,
      jpegThumbnail: 'dGh1bWI=',
    });
  });

  it('adds mentions and merges contextInfo', () => {
    const content = buildImage(file, {
      mentions: ['111@s.whatsapp.net'],
      contextInfo: { forwardingScore: 1 },
    }) as { contextInfo?: { forwardingScore?: number; mentionedJid?: string[] } };
    expect(content.contextInfo).toEqual({
      forwardingScore: 1,
      mentionedJid: ['111@s.whatsapp.net'],
    });
  });

  it('omits contextInfo when there is nothing to add', () => {
    expect(buildImage(file)).toEqual({ image: file });
  });

  it('supports view-once', () => {
    expect(buildImage(file, { viewOnce: true })).toMatchObject({ image: file, viewOnce: true });
  });

  it('rejects an empty buffer and invalid dimensions', () => {
    expect(() => buildImage(Buffer.alloc(0))).toThrow(/empty/);
    expect(() => buildImage(file, { width: 0 })).toThrow(/positive integer/);
    expect(() => buildImage(file, { height: 1.5 })).toThrow(/positive integer/);
  });

  it('rejects a source that is not a buffer or payload object', () => {
    expect(() => buildImage(null as unknown as Buffer)).toThrow(/Buffer, path, URL or stream/);
  });
});

describe('buildVideo', () => {
  it('supports gif playback and video notes', () => {
    expect(buildVideo(file, { gifPlayback: true, caption: 'gif' })).toEqual({
      video: file,
      gifPlayback: true,
      caption: 'gif',
    });
    expect(buildVideo(file, { ptv: true })).toMatchObject({ ptv: true });
  });

  it('supports view-once and mentions', () => {
    const content = buildVideo(file, {
      viewOnce: true,
      mentions: ['222@s.whatsapp.net'],
    }) as { viewOnce?: boolean; contextInfo?: { mentionedJid?: string[] } };
    expect(content.viewOnce).toBe(true);
    expect(content.contextInfo?.mentionedJid).toEqual(['222@s.whatsapp.net']);
  });

  it('rejects empty media', () => {
    expect(() => buildVideo(Buffer.alloc(0))).toThrow(/empty/);
  });
});

describe('buildAudio', () => {
  it('produces a voice note shape', () => {
    expect(buildAudio(file, { ptt: true, seconds: 3, mimetype: 'audio/ogg; codecs=opus' })).toEqual(
      {
        audio: file,
        ptt: true,
        seconds: 3,
        mimetype: 'audio/ogg; codecs=opus',
      },
    );
  });

  it('accepts zero seconds and rejects negative/non-finite values', () => {
    expect(buildAudio(file, { seconds: 0 })).toMatchObject({ seconds: 0 });
    expect(() => buildAudio(file, { seconds: -1 })).toThrow(/non-negative/);
    expect(() => buildAudio(file, { seconds: Number.NaN })).toThrow(/non-negative/);
  });

  it('rejects an empty buffer or mimetype', () => {
    expect(() => buildAudio(Buffer.alloc(0))).toThrow(/empty/);
    expect(() => buildAudio(file, { mimetype: '  ' })).toThrow(/mimetype/);
  });
});

describe('buildSticker', () => {
  it('supports animated stickers and dimensions', () => {
    expect(buildSticker(file, { isAnimated: true, width: 512, height: 512 })).toEqual({
      sticker: file,
      isAnimated: true,
      width: 512,
      height: 512,
    });
  });

  it('rejects invalid dimensions', () => {
    expect(() => buildSticker(file, { width: -5 })).toThrow(/positive integer/);
  });
});

describe('buildDocument', () => {
  it('requires a MIME type and passes the file name', () => {
    expect(
      buildDocument(file, { mimetype: 'text/plain', fileName: 'notes.txt', caption: 'read me' }),
    ).toEqual({
      document: file,
      mimetype: 'text/plain',
      fileName: 'notes.txt',
      caption: 'read me',
    });
  });

  it('rejects a missing/blank MIME type', () => {
    expect(() => buildDocument(file, { mimetype: '' })).toThrow(/mimetype/);
    expect(() => buildDocument(file, { mimetype: '   ' })).toThrow(/mimetype/);
  });

  it('forwards nested context info', () => {
    const content = buildDocument(file, {
      mimetype: 'application/pdf',
      contextInfo: { stanzaId: 'ABC' },
      mentions: ['333@s.whatsapp.net'],
    }) as { contextInfo?: { stanzaId?: string; mentionedJid?: string[] } };
    expect(content.contextInfo).toEqual({
      stanzaId: 'ABC',
      mentionedJid: ['333@s.whatsapp.net'],
    });
  });
});
