import type { WAMessage } from '../baileys.js';
import type { ArbClient } from '../client/create-client.js';

export interface MessageStoreOptions {
  maxMessagesPerChat?: number;

  maxChats?: number;
}

export interface MessageStoreListOptions {
  limit?: number;

  before?: number;
}

export interface MessageStore {
  get(jid: string, id: string): WAMessage | undefined;
  latest(jid: string): WAMessage | undefined;

  list(jid: string, options?: MessageStoreListOptions): WAMessage[];

  chats(): string[];
  set(message: WAMessage): void;
  delete(jid: string, id: string): void;
  clear(jid?: string): void;
  stats(): { chats: number; messages: number };
}

export interface MessageStoreBindingOptions {
  history?: boolean;

  updates?: boolean;

  deletions?: boolean;
}

const DEFAULT_MAX_MESSAGES_PER_CHAT = 500;
const DEFAULT_MAX_CHATS = 200;
const DEFAULT_LIST_LIMIT = 50;

function positiveInt(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.floor(value));
}

export function messageTimestampSeconds(message: WAMessage): number {
  const timestamp = message.messageTimestamp;
  if (typeof timestamp === 'number') return timestamp;
  if (timestamp && typeof timestamp === 'object' && 'toNumber' in timestamp) {
    return timestamp.toNumber();
  }
  return 0;
}

function messageKey(message: WAMessage): { jid: string; id: string } | undefined {
  const jid = message.key?.remoteJid;
  const id = message.key?.id;
  return jid && id ? { jid, id } : undefined;
}

export function createMessageStore(options: MessageStoreOptions = {}): MessageStore {
  const maxMessages = positiveInt(options.maxMessagesPerChat, DEFAULT_MAX_MESSAGES_PER_CHAT);
  const maxChats = positiveInt(options.maxChats, DEFAULT_MAX_CHATS);
  const chats = new Map<string, Map<string, WAMessage>>();

  function touch(jid: string): Map<string, WAMessage> {
    let bucket = chats.get(jid);
    if (bucket) chats.delete(jid);
    else bucket = new Map();
    chats.set(jid, bucket);
    while (chats.size > maxChats) {
      const oldest = chats.keys().next().value;
      if (oldest === undefined) break;
      chats.delete(oldest);
    }
    return bucket;
  }

  function touchExisting(jid: string): Map<string, WAMessage> | undefined {
    const bucket = chats.get(jid);
    if (!bucket) return undefined;
    chats.delete(jid);
    chats.set(jid, bucket);
    return bucket;
  }

  return {
    get(jid, id) {
      const bucket = touchExisting(jid);
      if (!bucket) return undefined;
      return bucket.get(id);
    },
    latest(jid) {
      const bucket = touchExisting(jid);
      if (!bucket) return undefined;
      let latest: WAMessage | undefined;
      for (const message of bucket.values()) {
        if (!latest || messageTimestampSeconds(message) >= messageTimestampSeconds(latest)) {
          latest = message;
        }
      }
      return latest;
    },
    list(jid, listOptions = {}) {
      const bucket = touchExisting(jid);
      if (!bucket) return [];
      const limit = positiveInt(listOptions.limit, DEFAULT_LIST_LIMIT);
      const before = listOptions.before;
      return [...bucket.values()]
        .filter((message) => before === undefined || messageTimestampSeconds(message) < before)
        .sort((a, b) => messageTimestampSeconds(b) - messageTimestampSeconds(a))
        .slice(0, limit);
    },
    set(message) {
      const key = messageKey(message);
      if (!key) return;
      const bucket = touch(key.jid);
      bucket.delete(key.id);
      bucket.set(key.id, message);
      while (bucket.size > maxMessages) {
        const oldest = bucket.keys().next().value;
        if (oldest === undefined) break;
        bucket.delete(oldest);
      }
    },
    chats() {
      return [...chats.keys()];
    },
    delete(jid, id) {
      const bucket = chats.get(jid);
      if (!bucket) return;
      bucket.delete(id);
      if (bucket.size === 0) chats.delete(jid);
    },
    clear(jid) {
      if (jid === undefined) chats.clear();
      else chats.delete(jid);
    },
    stats() {
      let messages = 0;
      for (const bucket of chats.values()) messages += bucket.size;
      return { chats: chats.size, messages };
    },
  };
}

export function bindMessageStore(
  client: Pick<ArbClient, 'on'>,
  store: MessageStore,
  options: MessageStoreBindingOptions = {},
): () => void {
  const subscriptions: (() => void)[] = [];

  subscriptions.push(
    client.on('messages.upsert', ({ messages }) => {
      for (const message of messages) store.set(message);
    }),
  );

  if (options.history !== false) {
    subscriptions.push(
      client.on('messaging-history.set', ({ messages }) => {
        for (const message of messages) store.set(message);
      }),
    );
  }

  if (options.updates !== false) {
    subscriptions.push(
      client.on('messages.update', (updates) => {
        for (const { key, update } of updates) {
          if (!key.remoteJid || !key.id) continue;
          const existing = store.get(key.remoteJid, key.id);
          if (!existing) continue;
          store.set({ ...existing, ...update, key: existing.key });
        }
      }),
    );
  }

  if (options.deletions !== false) {
    subscriptions.push(
      client.on('messages.delete', (payload) => {
        if ('keys' in payload) {
          for (const key of payload.keys) {
            if (key.remoteJid && key.id) store.delete(key.remoteJid, key.id);
          }
          return;
        }
        store.clear(payload.jid);
      }),
      client.on('chats.delete', (jids) => {
        for (const jid of jids) store.clear(jid);
      }),
    );
  }

  return () => {
    for (const unsubscribe of subscriptions) unsubscribe();
  };
}
