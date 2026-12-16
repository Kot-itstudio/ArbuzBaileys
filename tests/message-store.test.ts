import { describe, expect, it } from 'vitest';
import type { WAMessage } from '../src/index.js';
import {
  bindMessageStore,
  createMessageStore,
  messageTimestampSeconds,
} from '../src/store/message-store.js';
import type { ArbClient } from '../src/client/create-client.js';

function msg(jid: string, id: string, timestamp: number, text = id): WAMessage {
  return {
    key: { remoteJid: jid, id, fromMe: false },
    message: { conversation: text },
    messageTimestamp: timestamp,
  } as WAMessage;
}

describe('createMessageStore', () => {
  it('stores, reads and lists messages newest-first', () => {
    const store = createMessageStore();
    store.set(msg('a@s.whatsapp.net', 'm1', 100));
    store.set(msg('a@s.whatsapp.net', 'm2', 200));
    store.set(msg('a@s.whatsapp.net', 'm3', 300));
    store.set(msg('b@s.whatsapp.net', 'm4', 400));

    expect(store.get('a@s.whatsapp.net', 'm2')?.key.id).toBe('m2');
    expect(store.get('a@s.whatsapp.net', 'nope')).toBeUndefined();
    expect(store.latest('a@s.whatsapp.net')?.key.id).toBe('m3');
    expect(store.list('a@s.whatsapp.net').map((m) => m.key.id)).toEqual(['m3', 'm2', 'm1']);
    expect(store.list('a@s.whatsapp.net', { limit: 1 }).map((m) => m.key.id)).toEqual(['m3']);
    expect(store.list('a@s.whatsapp.net', { before: 300 }).map((m) => m.key.id)).toEqual([
      'm2',
      'm1',
    ]);
    expect(store.list('missing@s.whatsapp.net')).toEqual([]);
    expect(store.latest('missing@s.whatsapp.net')).toBeUndefined();
    expect(store.stats()).toEqual({ chats: 2, messages: 4 });
  });

  it('replaces messages with the same key and keeps the newest copy', () => {
    const store = createMessageStore();
    store.set(msg('a@s.whatsapp.net', 'm1', 100, 'first'));
    store.set(msg('a@s.whatsapp.net', 'm1', 100, 'second'));

    expect(store.list('a@s.whatsapp.net')).toHaveLength(1);
    expect(store.get('a@s.whatsapp.net', 'm1')?.message?.conversation).toBe('second');
  });

  it('evicts the oldest messages per chat', () => {
    const store = createMessageStore({ maxMessagesPerChat: 2 });
    store.set(msg('a@s.whatsapp.net', 'm1', 100));
    store.set(msg('a@s.whatsapp.net', 'm2', 200));
    store.set(msg('a@s.whatsapp.net', 'm3', 300));

    expect(store.list('a@s.whatsapp.net').map((m) => m.key.id)).toEqual(['m3', 'm2']);
    expect(store.get('a@s.whatsapp.net', 'm1')).toBeUndefined();
  });

  it('evicts least recently used chats', () => {
    const store = createMessageStore({ maxChats: 2 });
    store.set(msg('a@s.whatsapp.net', 'm1', 100));
    store.set(msg('b@s.whatsapp.net', 'm2', 200));
    store.get('a@s.whatsapp.net', 'm1');
    store.set(msg('c@s.whatsapp.net', 'm3', 300));

    expect(store.stats().chats).toBe(2);
    expect(store.list('b@s.whatsapp.net')).toEqual([]);
    expect(store.list('a@s.whatsapp.net')).toHaveLength(1);
    expect(store.list('c@s.whatsapp.net')).toHaveLength(1);
  });

  it('deletes, clears and ignores messages without a full key', () => {
    const store = createMessageStore();
    store.set(msg('a@s.whatsapp.net', 'm1', 100));
    store.set(msg('a@s.whatsapp.net', 'm2', 200));
    store.set({ key: { id: 'no-jid' } } as WAMessage);
    store.set({ key: { remoteJid: 'a@s.whatsapp.net' } } as WAMessage);

    store.delete('a@s.whatsapp.net', 'm1');
    expect(store.list('a@s.whatsapp.net').map((m) => m.key.id)).toEqual(['m2']);
    store.delete('a@s.whatsapp.net', 'missing');
    store.delete('missing@s.whatsapp.net', 'm1');

    store.delete('a@s.whatsapp.net', 'm2');
    expect(store.stats()).toEqual({ chats: 0, messages: 0 });

    store.set(msg('a@s.whatsapp.net', 'm1', 100));
    store.set(msg('b@s.whatsapp.net', 'm2', 200));
    store.clear('a@s.whatsapp.net');
    expect(store.stats()).toEqual({ chats: 1, messages: 1 });
    store.clear();
    expect(store.stats()).toEqual({ chats: 0, messages: 0 });
  });

  it('reports chats in least-recently-used order', () => {
    const store = createMessageStore();
    store.set(msg('a@s.whatsapp.net', 'm1', 100));
    store.set(msg('b@s.whatsapp.net', 'm2', 200));
    expect(store.chats()).toEqual(['a@s.whatsapp.net', 'b@s.whatsapp.net']);

    store.get('a@s.whatsapp.net', 'm1');
    expect(store.chats()).toEqual(['b@s.whatsapp.net', 'a@s.whatsapp.net']);

    store.list('missing@s.whatsapp.net');
    expect(store.chats()).toEqual(['b@s.whatsapp.net', 'a@s.whatsapp.net']);
  });

  it('reads numeric and Long timestamps', () => {
    const numeric = msg('a@s.whatsapp.net', 'm1', 123);
    const long = {
      ...msg('a@s.whatsapp.net', 'm2', 0),
      messageTimestamp: { toNumber: () => 456 },
    } as unknown as WAMessage;
    const missing = { key: { remoteJid: 'a@s.whatsapp.net', id: 'm3' } } as WAMessage;

    expect(messageTimestampSeconds(numeric)).toBe(123);
    expect(messageTimestampSeconds(long)).toBe(456);
    expect(messageTimestampSeconds(missing)).toBe(0);
  });

  it('applies the default list limit and clamps explicit limits', () => {
    const store = createMessageStore();
    for (let i = 0; i < 60; i += 1) {
      store.set(msg('a@s.whatsapp.net', `m${i}`, i));
    }

    expect(store.list('a@s.whatsapp.net')).toHaveLength(50);
    expect(store.list('a@s.whatsapp.net', { limit: 0 })).toHaveLength(1);
  });

  it('clamps store limits to at least one', () => {
    const store = createMessageStore({ maxMessagesPerChat: 0, maxChats: 0 });
    store.set(msg('a@s.whatsapp.net', 'm1', 100));
    store.set(msg('a@s.whatsapp.net', 'm2', 200));
    expect(store.list('a@s.whatsapp.net')).toHaveLength(1);

    store.set(msg('b@s.whatsapp.net', 'm3', 300));
    expect(store.list('b@s.whatsapp.net')).toHaveLength(1);
    expect(store.stats()).toEqual({ chats: 1, messages: 1 });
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

describe('bindMessageStore', () => {
  it('mirrors upserts, history, updates, deletions and chat deletes', () => {
    const store = createMessageStore();
    const fake = fakeClient();
    const detach = bindMessageStore(fake.client, store);

    fake.emit('messages.upsert', {
      messages: [msg('a@s.whatsapp.net', 'm1', 100)],
      type: 'notify',
    });
    fake.emit('messaging-history.set', {
      messages: [msg('a@s.whatsapp.net', 'm0', 50)],
      chats: [],
      contacts: [],
    });
    expect(store.list('a@s.whatsapp.net').map((m) => m.key.id)).toEqual(['m1', 'm0']);

    fake.emit('messages.update', [
      {
        key: { remoteJid: 'a@s.whatsapp.net', id: 'm1' },
        update: { status: 3, message: { conversation: 'edited' } },
      },
      { key: { remoteJid: 'a@s.whatsapp.net', id: 'unknown' }, update: { status: 2 } },
      { key: { id: 'no-jid' }, update: { status: 2 } },
    ]);
    const updated = store.get('a@s.whatsapp.net', 'm1');
    expect(updated?.status).toBe(3);
    expect(updated?.message?.conversation).toBe('edited');
    expect(updated?.key.id).toBe('m1');

    fake.emit('messages.delete', {
      keys: [{ remoteJid: 'a@s.whatsapp.net', id: 'm0' }, { id: 'no-jid' }],
    });
    expect(store.list('a@s.whatsapp.net').map((m) => m.key.id)).toEqual(['m1']);

    fake.emit('messages.delete', { jid: 'a@s.whatsapp.net', all: true });
    expect(store.stats()).toEqual({ chats: 0, messages: 0 });

    fake.emit('messages.upsert', {
      messages: [msg('b@s.whatsapp.net', 'm2', 200)],
      type: 'notify',
    });
    fake.emit('chats.delete', ['b@s.whatsapp.net']);
    expect(store.stats()).toEqual({ chats: 0, messages: 0 });

    detach();
    fake.emit('messages.upsert', {
      messages: [msg('c@s.whatsapp.net', 'm3', 300)],
      type: 'notify',
    });
    expect(store.stats()).toEqual({ chats: 0, messages: 0 });
  });

  it('can skip history, updates and deletions', () => {
    const store = createMessageStore();
    const fake = fakeClient();
    bindMessageStore(fake.client, store, { history: false, updates: false, deletions: false });

    expect(fake.events()).toEqual(['messages.upsert']);
  });
});
