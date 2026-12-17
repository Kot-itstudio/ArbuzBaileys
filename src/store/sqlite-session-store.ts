import type { SessionStore } from '../bot/session.js';
import { decodeStoreJson, encodeStoreJson } from './codec.js';
import { withSqliteDatabase } from './sqlite-db.js';
import type { SqliteDatabase } from './sqlite-db.js';

export interface SqliteSessionStoreOptions {
  dbPath: string;
  database?: SqliteDatabase;
  ttlMs?: number;
}

export interface SqliteSessionStore<T> extends SessionStore<T> {
  readonly dbPath: string;
  pruneExpired(): number;
  count(): number;
  close(): void;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS bot_sessions (
  key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER
);
CREATE INDEX IF NOT EXISTS bot_sessions_expires_idx ON bot_sessions (expires_at);
`;

/**
 * Persistent SQLite-backed bot {@link SessionStore} with optional entry TTL.
 */
export async function createSqliteSessionStore<T>(
  options: SqliteSessionStoreOptions,
): Promise<SqliteSessionStore<T>> {
  return withSqliteDatabase(
    { dbPath: options.dbPath, database: options.database, featureName: 'SQLite session store' },
    ({ db, closeOwned }) => {
      db.exec(SCHEMA_SQL);

      const stmts = {
        getOne: db.prepare('SELECT payload, expires_at FROM bot_sessions WHERE key = ?'),
        upsert: db.prepare(
          'INSERT INTO bot_sessions (key, payload, updated_at, expires_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at, expires_at = excluded.expires_at',
        ),
        delOne: db.prepare('DELETE FROM bot_sessions WHERE key = ?'),
        clearAll: db.prepare('DELETE FROM bot_sessions'),
        prune: db.prepare(
          'DELETE FROM bot_sessions WHERE expires_at IS NOT NULL AND expires_at <= ?',
        ),
        countAll: db.prepare(
          'SELECT COUNT(*) AS count FROM bot_sessions WHERE expires_at IS NULL OR expires_at > ?',
        ),
      };

      const ttlMs = options.ttlMs;

      return {
        dbPath: options.dbPath,
        get(key) {
          const row = stmts.getOne.get(key) as
            | { payload: string; expires_at: number | null }
            | undefined;
          if (!row) return undefined;
          if (row.expires_at !== null && row.expires_at <= Date.now()) {
            stmts.delOne.run(key);
            return undefined;
          }
          return decodeStoreJson<T>(row.payload);
        },
        set(key, value) {
          const now = Date.now();
          const expiresAt = ttlMs && ttlMs > 0 ? now + ttlMs : null;
          stmts.upsert.run(key, encodeStoreJson(value), now, expiresAt);
        },
        delete(key) {
          stmts.delOne.run(key);
        },
        clear() {
          stmts.clearAll.run();
        },
        pruneExpired() {
          return stmts.prune.run(Date.now()).changes;
        },
        count() {
          const row = stmts.countAll.get(Date.now()) as { count: number };
          return row.count ?? 0;
        },
        close: closeOwned,
      };
    },
  );
}
