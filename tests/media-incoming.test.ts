import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WAMessage } from '../src/index.js';
import { createLogger } from '../src/client/logger.js';

const h = vi.hoisted(() => ({ download: vi.fn() }));

vi.mock('../src/baileys.js', () => ({
  downloadMediaMessage: h.download,
}));

const {
  downloadIncomingMedia,
  getIncomingMediaInfo,
  getMessageContent,
  getMessageText,
  getPollCreationInfo,
} = await import('../src/messages/incoming.js');

function message(content: Record<string, unknown>, wrapper?: string): WAMessage {
  const body = wrapper ? { [wrapper]: { message: content } } : content;
  return { key: { remoteJid: 'a@s.whatsapp.net', id: 'm1' }, message: body } as WAMessage;
}

beforeEach(() => {
  h.download.mockReset();
  h.download.mockResolvedValue(Buffer.from('media'));
});

describe('getIncomingMediaInfo', () => {
  it('describes image messages', () => {
    expect(
      getIncomingMediaInfo(message({ imageMessage: { mimetype: 'image/jpeg', caption: 'hello' } })),
    ).toEqual({ kind: 'image', viewOnce: false, mimetype: 'image/jpeg', caption: 'hello' });
  });

  it('describes video, audio, document and sticker messages', () => {
    expect(
      getIncomingMediaInfo(
        message({
          videoMessage: { mimetype: 'video/mp4', caption: 'clip', seconds: 5, gifPlayback: true },
        }),
      ),
    ).toEqual({
      kind: 'video',
      viewOnce: false,
      mimetype: 'video/mp4',
      caption: 'clip',
      seconds: 5,
      isGif: true,
      isPtv: false,
    });

    expect(
      getIncomingMediaInfo(
        message({
          ptvMessage: { mimetype: 'video/mp4', seconds: 12 },
        }),
      ),
    ).toEqual({
      kind: 'video',
      viewOnce: false,
      mimetype: 'video/mp4',
      caption: undefined,
      seconds: 12,
      isGif: false,
      isPtv: true,
    });

    expect(
      getIncomingMediaInfo(
        message({ audioMessage: { mimetype: 'audio/ogg', seconds: 9, ptt: true } }),
      ),
    ).toEqual({
      kind: 'audio',
      viewOnce: false,
      mimetype: 'audio/ogg',
      seconds: 9,
      isPtt: true,
    });

    expect(
      getIncomingMediaInfo(
        message({
          documentMessage: { mimetype: 'application/pdf', caption: 'doc', fileName: 'a.pdf' },
        }),
      ),
    ).toEqual({
      kind: 'document',
      viewOnce: false,
      mimetype: 'application/pdf',
      caption: 'doc',
      fileName: 'a.pdf',
    });

    expect(
      getIncomingMediaInfo(
        message({ stickerMessage: { mimetype: 'image/webp', isAnimated: true } }),
      ),
    ).toEqual({
      kind: 'sticker',
      viewOnce: false,
      mimetype: 'image/webp',
      isAnimated: true,
    });
  });

  it('flags view-once wrappers and defaults missing fields', () => {
    const info = getIncomingMediaInfo(message({ imageMessage: {} }, 'viewOnceMessageV2'));
    expect(info).toEqual({
      kind: 'image',
      viewOnce: true,
      mimetype: undefined,
      caption: undefined,
    });
  });

  it('returns undefined for text, empty and unknown messages', () => {
    expect(getIncomingMediaInfo({ key: { id: 'm1' } } as WAMessage)).toBeUndefined();
    expect(getIncomingMediaInfo(message({ conversation: 'hi' }))).toBeUndefined();
    expect(getIncomingMediaInfo(message({ unknownField: {} }))).toBeUndefined();
  });
});

describe('getMessageText', () => {
  it('reads text, captions and unwraps envelopes', () => {
    expect(getMessageText(message({ conversation: 'plain' }))).toBe('plain');
    expect(getMessageText(message({ extendedTextMessage: { text: 'rich' } }))).toBe('rich');
    expect(getMessageText(message({ imageMessage: { caption: 'img' } }))).toBe('img');
    expect(getMessageText(message({ videoMessage: { caption: 'vid' } }))).toBe('vid');
    expect(getMessageText(message({ documentMessage: { caption: 'doc' } }))).toBe('doc');
    expect(getMessageText(message({ conversation: 'ephemeral' }, 'ephemeralMessage'))).toBe(
      'ephemeral',
    );
    expect(getMessageText(message({ conversation: 'edited' }, 'editedMessage'))).toBe('edited');
    expect(
      getMessageText(
        message({ protocolMessage: { editedMessage: { conversation: 'patched' } } }),
      ),
    ).toBe('patched');
    expect(
      getPollCreationInfo(
        message({
          pollCreationMessageV3: {
            name: 'Lunch?',
            selectableOptionsCount: 1,
            options: [{ optionName: 'Pizza' }, { optionName: 'Sushi' }],
          },
        }),
      ),
    ).toEqual({ name: 'Lunch?', options: ['Pizza', 'Sushi'], selectableCount: 1 });
    expect(getMessageText({ key: { id: 'm1' } } as WAMessage)).toBeUndefined();
    expect(getMessageText(message({ conversation: undefined }))).toBeUndefined();
  });
});

describe('getMessageContent', () => {
  it('returns the innermost content', () => {
    expect(getMessageContent(message({ conversation: 'inner' }, 'viewOnceMessageV2'))).toEqual({
      conversation: 'inner',
    });
    expect(getMessageContent({ key: { id: 'm1' } } as WAMessage)).toBeUndefined();
  });
});

describe('downloadIncomingMedia', () => {
  it('downloads a buffer by default', async () => {
    const incoming = message({ imageMessage: { mimetype: 'image/jpeg' } });
    const result = await downloadIncomingMedia(incoming);

    expect(result.toString()).toBe('media');
    expect(h.download).toHaveBeenCalledWith(
      incoming,
      'buffer',
      { startByte: undefined, endByte: undefined, host: undefined, options: undefined },
      undefined,
    );
  });

  it('supports streams, byte ranges and request options', async () => {
    h.download.mockResolvedValue({ pipe: vi.fn() });
    const incoming = message({ videoMessage: {} });
    const request = { headers: { 'x-test': '1' } };

    await downloadIncomingMedia(incoming, {
      type: 'stream',
      startByte: 1,
      endByte: 2,
      host: 'media.example',
      request,
    });

    expect(h.download).toHaveBeenCalledWith(
      incoming,
      'stream',
      { startByte: 1, endByte: 2, host: 'media.example', options: request },
      undefined,
    );
  });

  it('adds re-upload context when a client is provided', async () => {
    const updateMediaMessage = vi.fn(async (target: WAMessage) => target);
    const incoming = message({ audioMessage: {} });
    const logger = createLogger({ level: 'silent' });

    await downloadIncomingMedia(incoming, {
      client: { socket: { updateMediaMessage } as never },
      logger,
    });

    const context = h.download.mock.calls[0]?.[3] as {
      logger: unknown;
      reuploadRequest: (target: WAMessage) => Promise<WAMessage>;
    };
    expect(context.logger).toBe(logger);
    await context.reuploadRequest(incoming);
    expect(updateMediaMessage).toHaveBeenCalledWith(incoming);
  });
});
