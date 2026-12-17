import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { WAMessage } from '../src/index.js';
import {
  createSqliteDirectoryStore,
  createSqliteMessageStore,
  createSqliteSessionStore,
  createSqliteStores,
} from '../src/store/index.js';

const CHAT = '15551234567@s.whatsapp.net';

function makeMessage(id: string, ts: number, text = 'hi', extra?: Record<string, unknown>): WAMessage {
  return {
    key: { remoteJid: CHAT, id, fromMe: false },
    messageTimestamp: ts,
    message: { conversation: text, ...extra },
  } as unknown as WAMessage;
}

describe('createSqliteMessageStore', () => {
  it('stores, retrieves, lists, and deletes messages including Uint8Array fields', async () => {
    const store = await createSqliteMessageStore({ dbPath: ':memory:' });
    const sha = Uint8Array.from([1, 2, 3, 4]);
    store.set(makeMessage('m1', 100, 'first'));
    store.set(makeMessage('m2', 200, 'second', { imageMessage: { mimetype: 'image/png', fileSha256: sha } }));
    store.set(makeMessage('m3', 300, 'third'));

    expect(store.stats()).toEqual({ chats: 1, messages: 3 });
    expect(store.latest(CHAT)?.key.id).toBe('m3');
    expect(store.list(CHAT, { limit: 2 }).map((m) => m.key.id)).toEqual(['m3', 'm2']);
    expect(store.list(CHAT, { before: 250 }).map((m) => m.key.id)).toEqual(['m2', 'm1']);

    const restored = store.get(CHAT, 'm2');
    expect(restored?.message?.imageMessage?.fileSha256).toBeInstanceOf(Uint8Array);
    expect(restored?.message?.imageMessage?.fileSha256).toEqual(Buffer.from([1, 2, 3, 4]));

    store.delete(CHAT, 'm2');
    expect(store.get(CHAT, 'm2')).toBeUndefined();

    store.clear(CHAT);
    expect(store.stats()).toEqual({ chats: 0, messages: 0 });
    store.close();
  });
});

describe('createSqliteDirectoryStore', () => {
  it('indexes contacts, searches, maps LIDs, and lists chats', async () => {
    const dir = await createSqliteDirectoryStore({ dbPath: ':memory:' });
    dir.setContact({ id: CHAT, name: 'Alice', phoneNumber: '15551234567', lid: '999@lid' });
    dir.mapLid({ lid: '999@lid', pn: CHAT });
    dir.setChat({ id: '999@lid', name: 'Alice Chat', conversationTimestamp: 500 });

    expect(dir.findByPhone('15551234567')?.name).toBe('Alice');
    expect(dir.phoneFor('999@lid')).toBe('15551234567');
    expect(dir.searchContacts('ali').map((c) => c.name)).toEqual(['Alice']);
    expect(dir.chat(CHAT)?.name).toBe('Alice Chat');
    expect(dir.title('999@lid')).toBe('Alice Chat');
    expect(dir.stats()).toEqual({ contacts: 1, chats: 1 });

    dir.clear();
    expect(dir.stats()).toEqual({ contacts: 0, chats: 0 });
    dir.close();
  });
});

describe('createSqliteSessionStore & createSqliteStores', () => {
  it('persists sessions with TTL expiration and shares a single SQLite DB across all stores', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arb-sqlite-'));
    try {
      const dbPath = join(dir, 'nested', 'deep', 'bot.sqlite');
      const bundle = await createSqliteStores<{ step: string }>({ dbPath, sessionTtlMs: 60_000 });

      bundle.messages.set(makeMessage('m1', 100, 'hello'));
      bundle.directory.setContact({ id: CHAT, name: 'Bob', phoneNumber: '15551234567' });
      bundle.sessions.set('chat1:user1', { step: 'awaiting_name' });

      expect(bundle.messages.stats()).toEqual({ chats: 1, messages: 1 });
      expect(bundle.directory.findByPhone('15551234567')?.name).toBe('Bob');
      expect(bundle.sessions.get('chat1:user1')).toEqual({ step: 'awaiting_name' });
      expect(bundle.sessions.count()).toBe(1);
      bundle.close();

      // Reopen and verify persistence
      const reopened = await createSqliteStores<{ step: string }>({ dbPath });
      expect(reopened.messages.get(CHAT, 'm1')?.message?.conversation).toBe('hello');
      expect(reopened.sessions.get('chat1:user1')).toEqual({ step: 'awaiting_name' });
      reopened.close();

      // Standalone TTL test
      const ttlStore = await createSqliteSessionStore<{ v: number }>({
        dbPath: ':memory:',
        ttlMs: 1,
      });
      ttlStore.set('temp', { v: 42 });
      await new Promise((r) => setTimeout(r, 15));
      expect(ttlStore.pruneExpired()).toBe(1);
      expect(ttlStore.get('temp')).toBeUndefined();
      ttlStore.close();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
