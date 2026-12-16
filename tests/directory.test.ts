import { describe, expect, it } from 'vitest';
import type { ArbClient } from '../src/client/create-client.js';
import {
  bindDirectoryStore,
  contactDisplayName,
  createDirectoryStore,
  isGroupJid,
  jidPhone,
} from '../src/store/directory.js';

const PN = '123@s.whatsapp.net';
const LID = '777@lid';

describe('jidPhone / isGroupJid / contactDisplayName', () => {
  it('extracts phone digits from PN jids only', () => {
    expect(jidPhone('123:5@s.whatsapp.net')).toBe('123');
    expect(jidPhone('123@c.us')).toBe('123');
    expect(jidPhone('777@lid')).toBeUndefined();
    expect(jidPhone('g@g.us')).toBeUndefined();
    expect(jidPhone('@s.whatsapp.net')).toBeUndefined();
  });

  it('detects groups and picks a display name', () => {
    expect(isGroupJid('g@g.us')).toBe(true);
    expect(isGroupJid(PN)).toBe(false);
    expect(contactDisplayName({ id: PN, name: 'A' })).toBe('A');
    expect(contactDisplayName({ id: PN, notify: 'B' })).toBe('B');
    expect(contactDisplayName({ id: PN, verifiedName: 'C' })).toBe('C');
    expect(contactDisplayName({ id: PN, username: 'd' })).toBe('d');
    expect(contactDisplayName({ id: PN, phoneNumber: '+7 952 774-30-88' })).toBe('+79527743088');
    expect(contactDisplayName({ id: PN })).toBe(PN);
  });
});

describe('contacts', () => {
  it('stores normalized contacts and resolves them by jid and phone', () => {
    const store = createDirectoryStore();
    store.setContact({ id: '123:5@s.whatsapp.net', name: 'Alice', phoneNumber: '79527743088' });

    expect(store.contact(PN)?.name).toBe('Alice');
    expect(store.findByPhone('+7 (952) 774-30-88')?.id).toBe(PN);
    expect(store.findByPhone('000')).toBeUndefined();
    expect(store.stats()).toEqual({ contacts: 1, chats: 0 });
  });

  it('merges partial updates and resolves a contact stored under a LID', () => {
    const store = createDirectoryStore();
    store.setContact({ id: LID, notify: 'Bob', phoneNumber: '79990001122' });
    expect(store.contact('79990001122@s.whatsapp.net')?.notify).toBe('Bob');

    store.updateContact({ id: PN, name: 'Alice', phoneNumber: '79527743088', status: 'hi' });
    store.updateContact({ phoneNumber: '79527743088', name: 'Alice 2' });
    expect(store.contact(PN)?.name).toBe('Alice 2');
    expect(store.contact(PN)?.status).toBe('hi');

    store.updateContact({ phoneNumber: 'unknown' });
    store.updateContact({ lid: 'unknown@lid' });
    store.setContact({ id: '' });
    expect(store.stats().contacts).toBe(2);
  });

  it('searches names and phone digits, ranking prefixes first', () => {
    const store = createDirectoryStore();
    store.setContact({ id: PN, name: 'Alina', phoneNumber: '79527743088' });
    store.setContact({ id: LID, notify: 'Zoe Alina', phoneNumber: '79990001122' });
    store.setContact({ id: '9@s.whatsapp.net', name: 'Charlie', phoneNumber: '79993334455' });

    expect(store.searchContacts('ALI').map((c) => c.id)).toEqual([PN, LID]);
    expect(store.searchContacts('7952').map((c) => c.id)).toEqual([PN]);
    expect(store.searchContacts('  ')).toEqual([]);
    expect(store.searchContacts('zzz')).toEqual([]);
    expect(store.searchContacts('ali', { limit: 1 })).toHaveLength(1);
    expect(store.contacts().length).toBe(3);
    expect(store.contacts({ limit: 2 })).toHaveLength(2);
  });

  it('evicts least recently used contacts and their indexes', () => {
    const store = createDirectoryStore({ maxContacts: 2 });
    store.setContact({ id: '1@s.whatsapp.net', name: 'One', phoneNumber: '111' });
    store.setContact({ id: '2@s.whatsapp.net', name: 'Two', phoneNumber: '222' });
    store.contact('1@s.whatsapp.net');
    store.setContact({ id: '3@s.whatsapp.net', name: 'Three', phoneNumber: '333' });

    expect(store.stats().contacts).toBe(2);
    expect(store.contact('2@s.whatsapp.net')).toBeUndefined();
    expect(store.findByPhone('222')).toBeUndefined();
    expect(store.contact('1@s.whatsapp.net')?.name).toBe('One');
  });
});

describe('chats', () => {
  it('merges upserts and updates, sorts by activity and filters archived', () => {
    const store = createDirectoryStore();
    store.setChat({ id: 'g1@g.us', name: 'One', conversationTimestamp: 100 });
    store.setChat({
      id: 'g2@g.us',
      name: 'Two',
      conversationTimestamp: { toNumber: () => 200 } as never,
    });
    expect(store.chats().map((chat) => chat.id)).toEqual(['g2@g.us', 'g1@g.us']);
    expect(store.chats({ limit: 1 }).map((chat) => chat.id)).toEqual(['g2@g.us']);

    store.updateChat({ id: 'g1@g.us', unreadCount: 3, archived: true, name: 'One!' });
    expect(store.chats({ archived: true }).map((chat) => chat.id)).toEqual(['g1@g.us']);
    expect(store.chats({ archived: false }).map((chat) => chat.id)).toEqual(['g2@g.us']);
    expect(store.chat('g1:9@g.us')?.name).toBe('One!');
    expect(store.chat('g1:9@g.us')?.unreadCount).toBe(3);

    store.updateChat({
      id: 'g2@g.us',
      lastMessageRecvTimestamp: 300,

      timestamp: 999,
      conditional: () => true,
    } as never);
    expect(store.chat('g2@g.us')).not.toHaveProperty('conditional');
    expect(store.chat('g2@g.us')).not.toHaveProperty('timestamp');
    expect(store.chats()[0]?.id).toBe('g2@g.us');

    store.deleteChat('g2@g.us');
    expect(store.chat('g2@g.us')).toBeUndefined();
    expect(store.stats().chats).toBe(1);
  });

  it('reads numeric string, Long and low/high timestamps', () => {
    const store = createDirectoryStore();
    store.setChat({ id: 'a@g.us', name: 'A', conversationTimestamp: '500' as never });
    store.setChat({ id: 'b@g.us', name: 'B', lastMsgTimestamp: { low: 600, high: 0 } as never });
    store.setChat({ id: 'c@g.us', name: 'C', conversationTimestamp: 'junk' as never });
    store.setChat({ id: 'd@g.us', name: 'D' });

    expect(store.chats().map((chat) => chat.id)).toEqual(['b@g.us', 'a@g.us', 'c@g.us', 'd@g.us']);
  });

  it('evicts least recently used chats and ignores chats without id', () => {
    const store = createDirectoryStore({ maxChats: 2 });
    store.setChat({ id: 'a@g.us' });
    store.setChat({ id: 'b@g.us' });
    store.chat('a@g.us');
    store.setChat({ id: 'c@g.us' });
    store.setChat({ name: 'no id' });
    store.updateChat({ name: 'no id' });

    expect(store.stats().chats).toBe(2);
    expect(store.chat('b@g.us')).toBeUndefined();
    expect(store.chat('a@g.us')).toBeDefined();
  });
});

describe('LID mapping and titles', () => {
  it('maps LIDs to phone numbers and back', () => {
    const store = createDirectoryStore();
    store.mapLid({ lid: '888@lid', pn: '79990001122@s.whatsapp.net' });
    store.mapLid({ lid: '', pn: '' });

    expect(store.phoneFor('888@lid')).toBe('79990001122');
    expect(store.phoneFor('79990001122@s.whatsapp.net')).toBe('79990001122');
    expect(store.phoneFor('nothing@lid')).toBeUndefined();
  });

  it('learns a phone number from a chat and resolves its title', () => {
    const store = createDirectoryStore();
    store.setContact({ id: LID, notify: 'Bob' });
    expect(store.contact('888@lid')).toBeUndefined();

    store.setChat({ id: '888@lid', pnJid: '79990001122@s.whatsapp.net' });
    expect(store.contact('79990001122@s.whatsapp.net')?.id).toBe('79990001122@s.whatsapp.net');
    expect(store.title('888@lid')).toBe('+79990001122');

    store.setChat({ id: 'group@g.us', name: 'Team' });
    expect(store.title('group@g.us')).toBe('Team');
    expect(store.title(LID)).toBe('Bob');
    expect(store.title('555@s.whatsapp.net')).toBe('+555');
  });

  it('clears everything', () => {
    const store = createDirectoryStore();
    store.setContact({ id: PN, name: 'A' });
    store.setChat({ id: 'g@g.us' });
    store.clear();
    expect(store.stats()).toEqual({ contacts: 0, chats: 0 });
    expect(store.chats()).toEqual([]);
  });
});

interface FakeClient {
  client: Pick<ArbClient, 'on'>;
  emit: (event: string, payload: unknown) => void;
  events: () => string[];
}

function fakeClient(): FakeClient {
  const handlers = new Map<string, Set<(payload: unknown) => void>>();
  const client = {
    on(event: string, listener: (payload: unknown) => void) {
      let set = handlers.get(event);
      if (!set) {
        set = new Set();
        handlers.set(event, set);
      }
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
  } as unknown as Pick<ArbClient, 'on'>;

  return {
    client,
    emit(event, payload) {
      for (const listener of handlers.get(event) ?? []) listener(payload);
    },
    events: () => [...handlers.keys()],
  };
}

describe('bindDirectoryStore', () => {
  it('mirrors contacts, chats, deletions, LID mappings and history', () => {
    const store = createDirectoryStore();
    const fake = fakeClient();
    const detach = bindDirectoryStore(fake.client, store);

    expect(fake.events()).toEqual([
      'contacts.upsert',
      'contacts.update',
      'chats.upsert',
      'chats.update',
      'lid-mapping.update',
      'messaging-history.set',
      'chats.delete',
    ]);

    fake.emit('contacts.upsert', [{ id: PN, name: 'Alice' }]);
    fake.emit('contacts.update', [{ id: PN, status: 'busy' }]);
    expect(store.contact(PN)?.name).toBe('Alice');
    expect(store.contact(PN)?.status).toBe('busy');

    fake.emit('chats.upsert', [{ id: 'g@g.us', name: 'Group' }]);
    fake.emit('chats.update', [{ id: 'g@g.us', unreadCount: 2 }]);
    expect(store.chat('g@g.us')?.unreadCount).toBe(2);

    fake.emit('lid-mapping.update', { lid: '999@lid', pn: '7999@s.whatsapp.net' });
    expect(store.phoneFor('999@lid')).toBe('7999');

    fake.emit('messaging-history.set', {
      chats: [{ id: 'h@g.us', name: 'History' }],
      contacts: [{ id: '321@s.whatsapp.net', name: 'Historic' }],
      lidPnMappings: [{ lid: '321@lid', pn: '321@s.whatsapp.net' }],
    });
    expect(store.chat('h@g.us')?.name).toBe('History');
    expect(store.contact('321@s.whatsapp.net')?.name).toBe('Historic');
    expect(store.phoneFor('321@lid')).toBe('321');

    fake.emit('chats.delete', ['h@g.us']);
    expect(store.chat('h@g.us')).toBeUndefined();

    detach();
    fake.emit('contacts.upsert', [{ id: '444@s.whatsapp.net', name: 'After' }]);
    expect(store.contact('444@s.whatsapp.net')).toBeUndefined();
  });

  it('can skip history, updates and deletions', () => {
    const store = createDirectoryStore();
    const fake = fakeClient();
    bindDirectoryStore(fake.client, store, {
      history: false,
      updates: false,
      deletions: false,
    });

    expect(fake.events()).toEqual([
      'contacts.upsert',
      'contacts.update',
      'chats.upsert',
      'chats.update',
      'lid-mapping.update',
    ]);

    fake.emit('contacts.update', [{ id: PN, name: 'Ignored' }]);
    fake.emit('chats.update', [{ id: 'g@g.us', unreadCount: 9 }]);
    expect(store.stats()).toEqual({ contacts: 0, chats: 0 });
  });
});
