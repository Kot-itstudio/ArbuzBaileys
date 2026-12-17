import type { WAMessage } from '../baileys.js';
import { decodeStoreJson, encodeStoreJson } from './codec.js';
import { messageTimestampSeconds } from './message-store.js';
import type { MessageStore, MessageStoreListOptions } from './message-store.js';
import { withSqliteDatabase } from './sqlite-db.js';
import type { SqliteDatabase } from './sqlite-db.js';

export interface SqliteMessageStoreOptions {
  dbPath: string;
  database?: SqliteDatabase;
}

export interface SqliteMessageStore extends MessageStore {
  close(): void;
  readonly dbPath: string;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS messages (
  jid TEXT NOT NULL,
  id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (jid, id)
);
CREATE INDEX IF NOT EXISTS messages_jid_ts_idx ON messages (jid, ts DESC);
`;

/**
 * Creates a SQLite-backed {@link MessageStore} with WAL persistence.
 */
export async function createSqliteMessageStore(
  options: SqliteMessageStoreOptions,
): Promise<SqliteMessageStore> {
  return withSqliteDatabase(
    { dbPath: options.dbPath, database: options.database, featureName: 'SQLite stores' },
    ({ db, closeOwned }) => {
      db.exec(SCHEMA_SQL);

      const stmts = {
        getOne: db.prepare('SELECT payload FROM messages WHERE jid = ? AND id = ?'),
        latest: db.prepare('SELECT payload FROM messages WHERE jid = ? ORDER BY ts DESC LIMIT 1'),
        listAll: db.prepare('SELECT payload FROM messages WHERE jid = ? ORDER BY ts DESC LIMIT ?'),
        listBefore: db.prepare(
          'SELECT payload FROM messages WHERE jid = ? AND ts < ? ORDER BY ts DESC LIMIT ?',
        ),
        chats: db.prepare('SELECT DISTINCT jid FROM messages'),
        upsert: db.prepare(
          'INSERT INTO messages (jid, id, ts, payload) VALUES (?, ?, ?, ?) ON CONFLICT(jid, id) DO UPDATE SET ts = excluded.ts, payload = excluded.payload',
        ),
        delOne: db.prepare('DELETE FROM messages WHERE jid = ? AND id = ?'),
        clearJid: db.prepare('DELETE FROM messages WHERE jid = ?'),
        clearAll: db.prepare('DELETE FROM messages'),
        stats: db.prepare('SELECT COUNT(DISTINCT jid) AS chats, COUNT(*) AS messages FROM messages'),
      };

      const decodeRows = (rows: { payload: string }[]): WAMessage[] => {
        const out: WAMessage[] = [];
        for (const row of rows) {
          const msg = decodeStoreJson<WAMessage>(row.payload);
          if (msg) out.push(msg);
        }
        return out;
      };

      return {
        dbPath: options.dbPath,
        get(jid, id) {
          const row = stmts.getOne.get(jid, id) as { payload: string } | undefined;
          return row ? decodeStoreJson<WAMessage>(row.payload) : undefined;
        },
        latest(jid) {
          const row = stmts.latest.get(jid) as { payload: string } | undefined;
          return row ? decodeStoreJson<WAMessage>(row.payload) : undefined;
        },
        list(jid, listOptions: MessageStoreListOptions = {}) {
          const limit = Math.max(1, Math.floor(listOptions.limit ?? 50));
          if (listOptions.before !== undefined) {
            const rows = stmts.listBefore.all(jid, listOptions.before, limit) as {
              payload: string;
            }[];
            return decodeRows(rows);
          }
          const rows = stmts.listAll.all(jid, limit) as { payload: string }[];
          return decodeRows(rows);
        },
        chats() {
          const rows = stmts.chats.all() as { jid: string }[];
          return rows.map((row) => row.jid);
        },
        set(message) {
          const jid = message.key?.remoteJid;
          const id = message.key?.id;
          if (!jid || !id) return;
          const ts = messageTimestampSeconds(message);
          stmts.upsert.run(jid, id, ts, encodeStoreJson(message));
        },
        delete(jid, id) {
          stmts.delOne.run(jid, id);
        },
        clear(jid) {
          if (jid === undefined) stmts.clearAll.run();
          else stmts.clearJid.run(jid);
        },
        stats() {
          const row = stmts.stats.get() as { chats: number; messages: number };
          return { chats: row.chats ?? 0, messages: row.messages ?? 0 };
        },
        close: closeOwned,
      };
    },
  );
}
