import { jidNormalizedUser } from '../baileys.js';
import type { Chat, Contact, LIDMapping } from '../baileys.js';
import type { ArbClient } from '../client/create-client.js';

export interface DirectoryStoreOptions {
  maxContacts?: number;

  maxChats?: number;
}

export interface DirectoryListOptions {
  limit?: number;

  archived?: boolean;
}

export interface DirectoryStore {
  contact(jid: string): Contact | undefined;
  findByPhone(phone: string): Contact | undefined;

  contacts(options?: { limit?: number }): Contact[];

  searchContacts(query: string, options?: { limit?: number }): Contact[];
  chat(jid: string): Chat | undefined;

  chats(options?: DirectoryListOptions): Chat[];

  title(jid: string): string;
  setContact(contact: Contact): void;
  updateContact(update: Partial<Contact>): void;
  setChat(chat: Partial<Chat>): void;
  updateChat(update: Partial<Chat>): void;
  deleteChat(jid: string): void;

  mapLid(mapping: LIDMapping): void;

  phoneFor(jid: string): string | undefined;
  stats(): { contacts: number; chats: number };
  clear(): void;
}

export interface DirectoryBindingOptions {
  history?: boolean;

  updates?: boolean;

  deletions?: boolean;
}

const DEFAULT_MAX_CONTACTS = 5000;
const DEFAULT_MAX_CHATS = 1000;
const DEFAULT_CONTACT_LIMIT = 50;
const DEFAULT_SEARCH_LIMIT = 20;
const DEFAULT_CHAT_LIMIT = 50;

function limitOption(value: number | undefined, fallback: number, min = 1): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.floor(value));
}

function normalize(jid: string): string {
  return jidNormalizedUser(jid);
}

export function jidPhone(jid: string): string | undefined {
  const [user, server] = jid.split('@');
  if (!user || (server !== 's.whatsapp.net' && server !== 'c.us')) return undefined;
  const digits = (user.split(':')[0] ?? '').replace(/\D/g, '');
  return digits || undefined;
}

export function isGroupJid(jid: string): boolean {
  return jid.endsWith('@g.us');
}

export function contactDisplayName(contact: Contact): string {
  return (
    contact.name ??
    contact.notify ??
    contact.verifiedName ??
    contact.username ??
    (contact.phoneNumber ? `+${contact.phoneNumber.replace(/\D/g, '')}` : contact.id)
  );
}

function unixSeconds(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : 0;
  }
  if (value && typeof value === 'object') {
    const candidate = value as { toNumber?: () => number; low?: number; high?: number };
    if (typeof candidate.toNumber === 'function') return candidate.toNumber();
    if (typeof candidate.low === 'number' && typeof candidate.high === 'number') {
      return candidate.low + candidate.high * 2 ** 32;
    }
  }
  return 0;
}

function chatActivity(chat: Chat): number {
  return Math.max(
    unixSeconds(chat.conversationTimestamp),
    unixSeconds(chat.lastMessageRecvTimestamp),
    unixSeconds(chat.lastMsgTimestamp),
  );
}

function evict<T>(
  map: Map<string, T>,
  max: number,
  onEvict?: (key: string, value: T) => void,
): void {
  while (map.size > max) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) return;
    const value = map.get(oldest) as T;
    map.delete(oldest);
    onEvict?.(oldest, value);
  }
}

export function createDirectoryStore(options: DirectoryStoreOptions = {}): DirectoryStore {
  const maxContacts = limitOption(options.maxContacts, DEFAULT_MAX_CONTACTS);
  const maxChats = limitOption(options.maxChats, DEFAULT_MAX_CHATS);

  const contacts = new Map<string, Contact>();
  const chats = new Map<string, Chat>();
  const phoneIndex = new Map<string, string>();
  const lidIndex = new Map<string, string>();
  const lidToPhone = new Map<string, string>();
  const phoneToLid = new Map<string, string>();

  function touchContact(jid: string, contact: Contact): void {
    const key = normalize(jid);
    const merged = { ...contacts.get(key), ...contact, id: contact.id ?? key } as Contact;
    contacts.delete(key);
    contacts.set(key, merged);
    evict(contacts, maxContacts, (evicted, removed) => {
      if (removed.phoneNumber) phoneIndex.delete(removed.phoneNumber.replace(/\D/g, ''));
      if (removed.lid) lidIndex.delete(normalize(removed.lid));
      if (evicted.endsWith('@lid')) lidIndex.delete(evicted);
    });
  }

  function indexContact(contact: Contact): void {
    const id = normalize(contact.id);
    const phone = contact.phoneNumber ? contact.phoneNumber.replace(/\D/g, '') : jidPhone(id);
    if (phone) phoneIndex.set(phone, id);
    if (contact.lid) lidIndex.set(normalize(contact.lid), id);
    if (id.endsWith('@lid')) lidIndex.set(id, id);
  }

  function touchChat(jid: string, chat: Partial<Chat>): void {
    const key = normalize(jid);
    const existing = chats.get(key);
    const merged = { ...existing, ...chat, id: existing?.id ?? chat.id ?? key } as Chat;
    chats.delete(key);
    chats.set(key, merged);
    evict(chats, maxChats);
  }

  function resolveAlias(jid: string): string {
    const key = normalize(jid);
    return lidToPhone.get(key) ?? phoneToLid.get(key) ?? key;
  }

  function phoneFor(jid: string): string | undefined {
    const key = normalize(jid);
    if (key.endsWith('@s.whatsapp.net')) return jidPhone(key);
    const mapped = lidToPhone.get(key);
    return mapped ? jidPhone(mapped) : undefined;
  }

  function lookupContact(jid: string): Contact | undefined {
    const key = normalize(jid);
    const direct = contacts.get(key);
    if (direct) {
      contacts.delete(key);
      contacts.set(key, direct);
      return direct;
    }
    const phone = jidPhone(key);
    const byPhone = phone ? contacts.get(phoneIndex.get(phone) ?? '') : undefined;
    if (byPhone) return byPhone;
    const byLid = contacts.get(lidIndex.get(key) ?? '');
    if (byLid) return byLid;
    const alias = lidToPhone.get(key);
    return alias ? contacts.get(alias) : undefined;
  }

  function setContact(contact: Contact): void {
    if (!contact.id) return;
    const key = normalize(contact.id);
    const normalizedContact = { ...contact, id: key };
    touchContact(key, normalizedContact);
    indexContact(normalizedContact);
    if (normalizedContact.phoneNumber && normalizedContact.lid) {
      const phone = normalizedContact.phoneNumber.replace(/\D/g, '');
      lidToPhone.set(normalize(normalizedContact.lid), key);
      phoneToLid.set(phone, normalize(normalizedContact.lid));
      phoneIndex.set(phone, key);
    }
  }

  function updateContact(update: Partial<Contact>): void {
    if (update.id) {
      setContact({ ...contacts.get(normalize(update.id)), ...update, id: update.id } as Contact);
      return;
    }
    const resolved =
      (update.phoneNumber ? phoneIndex.get(update.phoneNumber.replace(/\D/g, '')) : undefined) ??
      (update.lid ? lidIndex.get(normalize(update.lid)) : undefined);
    if (!resolved) return;
    const existing = contacts.get(resolved);
    if (!existing) return;
    setContact({ ...existing, ...update, id: existing.id });
  }

  function setChat(chat: Partial<Chat>): void {
    if (!chat.id) return;
    touchChat(chat.id, chat);
    if (chat.pnJid) {
      const phone = jidPhone(normalize(chat.pnJid));
      if (phone) {
        setContact({ id: normalize(chat.pnJid), phoneNumber: phone });
        lidToPhone.set(normalize(chat.id), normalize(chat.pnJid));
        phoneToLid.set(phone, normalize(chat.id));
      }
    }
  }

  function updateChat(update: Partial<Chat>): void {
    if (!update.id) return;

    const {
      conditional: _conditional,
      timestamp: _timestamp,
      ...patch
    } = update as Partial<Chat> & {
      conditional?: unknown;
      timestamp?: number;
    };
    touchChat(update.id, patch);
  }

  return {
    contact: lookupContact,
    findByPhone(phone) {
      const digits = phone.replace(/\D/g, '');
      return contacts.get(phoneIndex.get(digits) ?? '');
    },
    contacts(listOptions = {}) {
      const limit = limitOption(listOptions.limit, DEFAULT_CONTACT_LIMIT);
      return [...contacts.values()].reverse().slice(0, limit);
    },
    searchContacts(query, searchOptions = {}) {
      const text = query.trim().toLowerCase();
      const digits = text.replace(/\D/g, '');
      if (!text) return [];
      const limit = limitOption(searchOptions.limit, DEFAULT_SEARCH_LIMIT);
      const matches: { contact: Contact; rank: number }[] = [];
      for (const contact of contacts.values()) {
        const phone = contact.phoneNumber?.replace(/\D/g, '') ?? jidPhone(contact.id);
        const names = [contact.name, contact.notify, contact.verifiedName, contact.username]
          .filter((value): value is string => Boolean(value))
          .map((value) => value.toLowerCase());
        const nameHit = names.length > 0 && names.some((name) => name.includes(text));
        const phoneHit = digits.length > 0 && Boolean(phone?.includes(digits));
        if (!nameHit && !phoneHit) continue;
        const startsWith = names.some((name) => name.startsWith(text)) ? 0 : 1;
        matches.push({ contact, rank: startsWith });
      }
      matches.sort((a, b) => {
        if (a.rank !== b.rank) return a.rank - b.rank;
        return contactDisplayName(a.contact).localeCompare(contactDisplayName(b.contact));
      });
      return matches.slice(0, limit).map((entry) => entry.contact);
    },
    chat(jid) {
      const key = normalize(jid);
      const chat = chats.get(key);
      if (chat) {
        chats.delete(key);
        chats.set(key, chat);
        return chat;
      }
      const alias = resolveAlias(key);
      return alias === key ? undefined : chats.get(alias);
    },
    chats(listOptions = {}) {
      const limit = limitOption(listOptions.limit, DEFAULT_CHAT_LIMIT);
      const archived = listOptions.archived;
      return [...chats.values()]
        .filter((chat) => archived === undefined || Boolean(chat.archived) === archived)
        .sort((a, b) => chatActivity(b) - chatActivity(a))
        .slice(0, limit);
    },
    title(jid) {
      const key = normalize(jid);
      const chat = chats.get(key);
      const display = chat?.displayName ?? chat?.name;
      if (display) return display;
      const contact = lookupContact(key);
      if (contact) return contactDisplayName(contact);
      const phone = phoneFor(key);
      if (phone) return `+${phone}`;
      return key.split('@')[0] ?? key;
    },
    setContact,
    updateContact,
    setChat,
    updateChat,
    deleteChat(jid) {
      chats.delete(normalize(jid));
    },
    mapLid(mapping) {
      if (!mapping.pn || !mapping.lid) return;
      const pn = normalize(mapping.pn);
      const lid = normalize(mapping.lid);
      lidToPhone.set(lid, pn);
      phoneToLid.set(pn, lid);
      const phone = jidPhone(pn);
      if (phone) phoneIndex.set(phone, pn);
    },
    phoneFor,
    stats() {
      return { contacts: contacts.size, chats: chats.size };
    },
    clear() {
      contacts.clear();
      chats.clear();
      phoneIndex.clear();
      lidIndex.clear();
      lidToPhone.clear();
      phoneToLid.clear();
    },
  };
}

export function bindDirectoryStore(
  client: Pick<ArbClient, 'on'>,
  store: DirectoryStore,
  options: DirectoryBindingOptions = {},
): () => void {
  const subscriptions: (() => void)[] = [];

  subscriptions.push(
    client.on('contacts.upsert', (contacts) => {
      for (const contact of contacts) store.setContact(contact);
    }),
    client.on('contacts.update', (updates) => {
      if (options.updates === false) return;
      for (const update of updates) store.updateContact(update);
    }),
    client.on('chats.upsert', (chats) => {
      for (const chat of chats) store.setChat(chat);
    }),
    client.on('chats.update', (updates) => {
      if (options.updates === false) return;
      for (const update of updates) store.updateChat(update);
    }),
    client.on('lid-mapping.update', (mapping) => {
      store.mapLid(mapping);
    }),
  );

  if (options.history !== false) {
    subscriptions.push(
      client.on('messaging-history.set', ({ chats, contacts, lidPnMappings }) => {
        for (const contact of contacts) store.setContact(contact);
        for (const chat of chats) store.setChat(chat);
        for (const mapping of lidPnMappings ?? []) store.mapLid(mapping);
      }),
    );
  }

  if (options.deletions !== false) {
    subscriptions.push(
      client.on('chats.delete', (jids) => {
        for (const jid of jids) store.deleteChat(jid);
      }),
    );
  }

  return () => {
    for (const unsubscribe of subscriptions) unsubscribe();
  };
}
