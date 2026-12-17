import { jidNormalizedUser } from '../baileys.js';
import type { Chat, Contact, LIDMapping } from '../baileys.js';
import { decodeStoreJson, encodeStoreJson, toUnixSeconds } from './codec.js';
import { contactDisplayName, jidPhone } from './directory.js';
import type { DirectoryListOptions, DirectoryStore } from './directory.js';
import { withSqliteDatabase } from './sqlite-db.js';
import type { SqliteDatabase } from './sqlite-db.js';

export interface SqliteDirectoryStoreOptions {
  dbPath: string;
  database?: SqliteDatabase;
}

export interface SqliteDirectoryStore extends DirectoryStore {
  close(): void;
  readonly dbPath: string;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  phone TEXT,
  lid TEXT,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS contacts_phone_idx ON contacts (phone);
CREATE INDEX IF NOT EXISTS contacts_lid_idx ON contacts (lid);

CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  archived INTEGER NOT NULL DEFAULT 0,
  activity INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS chats_activity_idx ON chats (activity DESC);

CREATE TABLE IF NOT EXISTS lid_mappings (
  lid TEXT PRIMARY KEY,
  pn TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lid_mappings_pn_idx ON lid_mappings (pn);
`;

function chatActivity(chat: Partial<Chat>): number {
  return Math.max(
    toUnixSeconds(chat.conversationTimestamp),
    toUnixSeconds(chat.lastMessageRecvTimestamp),
    toUnixSeconds(chat.lastMsgTimestamp),
  );
}

export async function createSqliteDirectoryStore(
  options: SqliteDirectoryStoreOptions,
): Promise<SqliteDirectoryStore> {
  return withSqliteDatabase(
    { dbPath: options.dbPath, database: options.database, featureName: 'SQLite stores' },
    ({ db, closeOwned }) => {
      db.exec(SCHEMA_SQL);

    const stmts = {
      getContact: db.prepare('SELECT payload FROM contacts WHERE id = ?'),
      findByPhone: db.prepare('SELECT payload FROM contacts WHERE phone = ? LIMIT 1'),
      findByLid: db.prepare('SELECT payload FROM contacts WHERE lid = ? LIMIT 1'),
      listContacts: db.prepare('SELECT payload FROM contacts LIMIT ?'),
      allContacts: db.prepare('SELECT payload FROM contacts'),
      upsertContact: db.prepare(
        'INSERT INTO contacts (id, phone, lid, payload) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET phone = excluded.phone, lid = excluded.lid, payload = excluded.payload',
      ),
      getChat: db.prepare('SELECT payload FROM chats WHERE id = ?'),
      listChats: db.prepare('SELECT payload FROM chats ORDER BY activity DESC LIMIT ?'),
      listChatsArchived: db.prepare(
        'SELECT payload FROM chats WHERE archived = ? ORDER BY activity DESC LIMIT ?',
      ),
      upsertChat: db.prepare(
        'INSERT INTO chats (id, archived, activity, payload) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET archived = excluded.archived, activity = excluded.activity, payload = excluded.payload',
      ),
      deleteChat: db.prepare('DELETE FROM chats WHERE id = ?'),
      upsertMap: db.prepare(
        'INSERT INTO lid_mappings (lid, pn) VALUES (?, ?) ON CONFLICT(lid) DO UPDATE SET pn = excluded.pn',
      ),
      pnByLid: db.prepare('SELECT pn FROM lid_mappings WHERE lid = ?'),
      lidByPn: db.prepare('SELECT lid FROM lid_mappings WHERE pn = ?'),
      statsContacts: db.prepare('SELECT COUNT(*) AS count FROM contacts'),
      statsChats: db.prepare('SELECT COUNT(*) AS count FROM chats'),
      clearContacts: db.prepare('DELETE FROM contacts'),
      clearChats: db.prepare('DELETE FROM chats'),
      clearMaps: db.prepare('DELETE FROM lid_mappings'),
    };

    const normalize = (jid: string): string => jidNormalizedUser(jid);

    function lookupContact(jid: string): Contact | undefined {
      const key = normalize(jid);
      const direct = stmts.getContact.get(key) as { payload: string } | undefined;
      if (direct) return decodeStoreJson<Contact>(direct.payload);
      const phone = jidPhone(key);
      if (phone) {
        const byPhone = stmts.findByPhone.get(phone) as { payload: string } | undefined;
        if (byPhone) return decodeStoreJson<Contact>(byPhone.payload);
      }
      const byLid = stmts.findByLid.get(key) as { payload: string } | undefined;
      if (byLid) return decodeStoreJson<Contact>(byLid.payload);
      const alias = stmts.pnByLid.get(key) as { pn: string } | undefined;
      if (alias) {
        const aliased = stmts.getContact.get(alias.pn) as { payload: string } | undefined;
        return aliased ? decodeStoreJson<Contact>(aliased.payload) : undefined;
      }
      return undefined;
    }

    function setContact(contact: Contact): void {
      if (!contact.id) return;
      const key = normalize(contact.id);
      const existingRow = stmts.getContact.get(key) as { payload: string } | undefined;
      const existing = existingRow ? decodeStoreJson<Contact>(existingRow.payload) : undefined;
      const merged = { ...existing, ...contact, id: key } as Contact;
      const phone = merged.phoneNumber ? merged.phoneNumber.replace(/\D/g, '') : jidPhone(key);
      const lid = merged.lid ? normalize(merged.lid) : key.endsWith('@lid') ? key : undefined;
      stmts.upsertContact.run(key, phone ?? null, lid ?? null, encodeStoreJson(merged));
      if (phone && lid) {
        stmts.upsertMap.run(lid, key);
      }
    }

    function updateContact(update: Partial<Contact>): void {
      if (update.id) {
        setContact({ ...update, id: update.id } as Contact);
        return;
      }
      const byPhone = update.phoneNumber
        ? (stmts.findByPhone.get(update.phoneNumber.replace(/\D/g, '')) as
            | { payload: string }
            | undefined)
        : undefined;
      const byLid =
        !byPhone && update.lid
          ? (stmts.findByLid.get(normalize(update.lid)) as { payload: string } | undefined)
          : undefined;
      const existing = byPhone
        ? decodeStoreJson<Contact>(byPhone.payload)
        : byLid
          ? decodeStoreJson<Contact>(byLid.payload)
          : undefined;
      if (!existing) return;
      setContact({ ...existing, ...update, id: existing.id });
    }

    function touchChat(jid: string, patch: Partial<Chat>): void {
      const key = normalize(jid);
      const existingRow = stmts.getChat.get(key) as { payload: string } | undefined;
      const existing = existingRow ? decodeStoreJson<Chat>(existingRow.payload) : undefined;
      const merged = { ...existing, ...patch, id: existing?.id ?? patch.id ?? key } as Chat;
      stmts.upsertChat.run(
        key,
        merged.archived ? 1 : 0,
        chatActivity(merged),
        encodeStoreJson(merged),
      );
    }

    function setChat(chat: Partial<Chat>): void {
      if (!chat.id) return;
      touchChat(chat.id, chat);
      if (chat.pnJid) {
        const pn = normalize(chat.pnJid);
        const phone = jidPhone(pn);
        if (phone) {
          setContact({ id: pn, phoneNumber: phone });
          stmts.upsertMap.run(normalize(chat.id), pn);
        }
      }
    }

    function updateChat(update: Partial<Chat>): void {
      if (!update.id) return;
      const {
        conditional: _conditional,
        timestamp: _timestamp,
        ...patch
      } = update as Partial<Chat> & { conditional?: unknown; timestamp?: number };
      touchChat(update.id, patch);
    }

    function phoneFor(jid: string): string | undefined {
      const key = normalize(jid);
      if (key.endsWith('@s.whatsapp.net')) return jidPhone(key);
      const row = stmts.pnByLid.get(key) as { pn: string } | undefined;
      return row ? jidPhone(row.pn) : undefined;
    }

    return {
      dbPath: options.dbPath,
      contact: lookupContact,
      findByPhone(phone) {
        const digits = phone.replace(/\D/g, '');
        const row = stmts.findByPhone.get(digits) as { payload: string } | undefined;
        return row ? decodeStoreJson<Contact>(row.payload) : undefined;
      },
      contacts(listOptions = {}) {
        const limit = Math.max(1, Math.floor(listOptions.limit ?? 50));
        const rows = stmts.listContacts.all(limit) as { payload: string }[];
        return rows
          .map((row) => decodeStoreJson<Contact>(row.payload))
          .filter((item): item is Contact => Boolean(item));
      },
      searchContacts(query, searchOptions = {}) {
        const text = query.trim().toLowerCase();
        const digits = text.replace(/\D/g, '');
        if (!text) return [];
        const limit = Math.max(1, Math.floor(searchOptions.limit ?? 20));
        const rows = stmts.allContacts.all() as { payload: string }[];
        const matches: { contact: Contact; rank: number }[] = [];
        for (const row of rows) {
          const contact = decodeStoreJson<Contact>(row.payload);
          if (!contact) continue;
          const phone = contact.phoneNumber?.replace(/\D/g, '') ?? jidPhone(contact.id);
          const names = [contact.name, contact.notify, contact.verifiedName, contact.username]
            .filter((value): value is string => Boolean(value))
            .map((value) => value.toLowerCase());
          const nameHit = names.length > 0 && names.some((name) => name.includes(text));
          const phoneHit = digits.length > 0 && Boolean(phone?.includes(digits));
          if (!nameHit && !phoneHit) continue;
          matches.push({ contact, rank: names.some((n) => n.startsWith(text)) ? 0 : 1 });
        }
        matches.sort((a, b) => {
          if (a.rank !== b.rank) return a.rank - b.rank;
          return contactDisplayName(a.contact).localeCompare(contactDisplayName(b.contact));
        });
        return matches.slice(0, limit).map((entry) => entry.contact);
      },
      chat(jid) {
        const key = normalize(jid);
        const direct = stmts.getChat.get(key) as { payload: string } | undefined;
        if (direct) return decodeStoreJson<Chat>(direct.payload);
        const byLid = stmts.pnByLid.get(key) as { pn: string } | undefined;
        if (byLid) {
          const row = stmts.getChat.get(byLid.pn) as { payload: string } | undefined;
          return row ? decodeStoreJson<Chat>(row.payload) : undefined;
        }
        const byPn = stmts.lidByPn.get(key) as { lid: string } | undefined;
        if (byPn) {
          const row = stmts.getChat.get(byPn.lid) as { payload: string } | undefined;
          return row ? decodeStoreJson<Chat>(row.payload) : undefined;
        }
        return undefined;
      },
      chats(listOptions: DirectoryListOptions = {}) {
        const limit = Math.max(1, Math.floor(listOptions.limit ?? 50));
        const rows =
          listOptions.archived !== undefined
            ? (stmts.listChatsArchived.all(listOptions.archived ? 1 : 0, limit) as {
                payload: string;
              }[])
            : (stmts.listChats.all(limit) as { payload: string }[]);
        return rows
          .map((row) => decodeStoreJson<Chat>(row.payload))
          .filter((item): item is Chat => Boolean(item));
      },
      title(jid) {
        const key = normalize(jid);
        const chatRow = stmts.getChat.get(key) as { payload: string } | undefined;
        const chat = chatRow ? decodeStoreJson<Chat>(chatRow.payload) : undefined;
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
        stmts.deleteChat.run(normalize(jid));
      },
      mapLid(mapping: LIDMapping) {
        if (!mapping.pn || !mapping.lid) return;
        stmts.upsertMap.run(normalize(mapping.lid), normalize(mapping.pn));
      },
      phoneFor,
      stats() {
        const c = stmts.statsContacts.get() as { count: number };
        const ch = stmts.statsChats.get() as { count: number };
        return { contacts: c.count ?? 0, chats: ch.count ?? 0 };
      },
      clear() {
        stmts.clearContacts.run();
        stmts.clearChats.run();
        stmts.clearMaps.run();
      },
      close: closeOwned,
    };
    },
  );
}
