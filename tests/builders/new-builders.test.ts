import { describe, expect, it } from 'vitest';
import {
  buildAlbum,
  buildAlbumImage,
  buildButtons,
  buildCallButton,
  buildContact,
  buildContacts,
  buildCopyCode,
  buildDelete,
  buildEdit,
  buildForward,
  buildLocation,
  buildLocationRequest,
  buildPin,
  buildSticker,
  buildUnpin,
  extractPhone,
  getInteractiveResponse,
  getQuotedMessage,
  getSenderJid,
  isSameUser,
  sendInteractiveWithFallback,
} from '../../src/index.js';
import type { WAMessage } from '../../src/index.js';

describe('expanded builders & helpers', () => {
  it('builds edit, delete, pin, unpin, forward, album, location, contact', () => {
    const key = { remoteJid: '1555@s.whatsapp.net', id: 'm1', fromMe: true };
    expect(buildEdit(key, 'fixed')).toEqual({ text: 'fixed', edit: key });
    expect(buildDelete(key)).toEqual({ delete: key });
    expect(buildPin(key, 604800)).toMatchObject({ pin: key, time: 604800 });
    expect(buildUnpin(key)).toMatchObject({ pin: key });

    const msg = { key, message: { conversation: 'hi' } } as WAMessage;
    expect(buildForward(msg, true)).toEqual({ forward: msg, force: true });
    expect(buildAlbum({ expectedImageCount: 2 })).toEqual({
      album: { expectedImageCount: 2 },
    });
    expect(buildAlbumImage(Buffer.from('img'), msg)).toMatchObject({
      association: { type: 'MEDIA_ALBUM', parent: key },
    });

    expect(buildLocation({ latitude: 10, longitude: 20, name: 'HQ' })).toEqual({
      location: {
        degreesLatitude: 10,
        degreesLongitude: 20,
        name: 'HQ',
        address: undefined,
        url: undefined,
        isLive: undefined,
        accuracyInMeters: undefined,
      },
    });
    expect(() => buildLocation({ latitude: 120, longitude: 0 })).toThrow();

    const contact = buildContact({ fullName: 'Alice', phone: '+1 555 123 4567' }) as {
      contacts: { displayName: string; contacts: { vcard: string }[] };
    };
    expect(contact.contacts.displayName).toBe('Alice');
    expect(contact.contacts.contacts[0]?.vcard).toContain('waid=15551234567:+15551234567');
    expect(
      (
        buildContacts([{ fullName: 'A', phone: '111' }, { fullName: 'B', phone: '222' }]) as {
          contacts: { contacts: unknown[] };
        }
      ).contacts.contacts,
    ).toHaveLength(2);
  });

  it('builds sound stickers, extended interactive buttons, and fallback helper', async () => {
    const sound = Buffer.from('audio');
    expect(buildSticker(Buffer.from('webp'), { sound })).toEqual({
      sticker: Buffer.from('webp'),
      sound,
    });

    const copy = buildCopyCode('Code:', 'SAVE20', 'Copy');
    expect(copy.content.interactiveMessage?.nativeFlowMessage?.buttons?.[0]?.name).toBe('cta_copy');
    expect(buildCallButton('Call:', '+1555').content.interactiveMessage?.nativeFlowMessage?.buttons?.[0]?.name).toBe('cta_call');
    expect(buildLocationRequest('Where?').content.interactiveMessage?.nativeFlowMessage?.buttons?.[0]?.name).toBe('send_location');
    expect(buildButtons('Pick', [{ id: 'a', text: 'A' }])).toMatchObject({
      replyButtons: { body: 'Pick', buttons: [{ id: 'a', text: 'A' }] },
    });

    const sentFallback: unknown[] = [];
    await sendInteractiveWithFallback(
      {
        send: async (_j, c) => {
          sentFallback.push(c);
          return undefined;
        },
        sendInteractive: async () => undefined,
      },
      '1555@s.whatsapp.net',
      copy,
      { useFallback: true },
    );
    expect(sentFallback).toEqual([copy.fallback]);
  });

  it('extracts quoted message, interactive response, and sender/phone JIDs', () => {
    const msg = {
      key: {
        remoteJid: '120363@g.us',
        id: 'm2',
        participant: '999@lid',
        participantAlt: '15551234567:2@s.whatsapp.net',
        fromMe: false,
      },
      message: {
        extendedTextMessage: {
          text: 'reply',
          contextInfo: {
            stanzaId: 'm1',
            participant: '1555000@s.whatsapp.net',
            quotedMessage: { conversation: 'original' },
          },
        },
      },
    } as unknown as WAMessage;

    expect(getSenderJid(msg)).toBe('15551234567@s.whatsapp.net');
    expect(extractPhone('15551234567:2@s.whatsapp.net')).toBe('15551234567');
    expect(isSameUser('15551234567:2@s.whatsapp.net', '15551234567@s.whatsapp.net')).toBe(true);
    expect(getQuotedMessage(msg)?.message?.conversation).toBe('original');

    const btnReply = {
      key: { remoteJid: '1555@s.whatsapp.net', id: 'm3', fromMe: false },
      message: {
        buttonsResponseMessage: { selectedButtonId: 'yes', selectedDisplayText: 'Yes' },
      },
    } as unknown as WAMessage;
    expect(getInteractiveResponse(btnReply)).toMatchObject({ type: 'buttons', id: 'yes', text: 'Yes' });
  });
});
