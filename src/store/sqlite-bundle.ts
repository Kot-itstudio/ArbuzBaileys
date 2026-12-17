import { createSqliteDirectoryStore } from './sqlite-directory.js';
import type { SqliteDirectoryStore } from './sqlite-directory.js';
import { ensureSqliteParentDir, loadSqliteConstructor } from './sqlite-db.js';
import type { SqliteDatabase } from './sqlite-db.js';
import { createSqliteMessageStore } from './sqlite-message-store.js';
import type { SqliteMessageStore } from './sqlite-message-store.js';
import { createSqliteSessionStore } from './sqlite-session-store.js';
import type { SqliteSessionStore } from './sqlite-session-store.js';

export interface SqliteStoresOptions {
  dbPath: string;
  sessionTtlMs?: number;
}

export interface SqliteStores<TSession = Record<string, unknown>> {
  readonly dbPath: string;
  readonly database: SqliteDatabase;
  readonly messages: SqliteMessageStore;
  readonly directory: SqliteDirectoryStore;
  readonly sessions: SqliteSessionStore<TSession>;
  close(): void;
}

/**
 * Opens a single shared SQLite database connection and initializes message,
 * directory, and bot session stores on top of it.
 */
export async function createSqliteStores<TSession = Record<string, unknown>>(
  options: SqliteStoresOptions,
): Promise<SqliteStores<TSession>> {
  ensureSqliteParentDir(options.dbPath);
  const Database = await loadSqliteConstructor('SQLite stores');
  const database = new Database(options.dbPath);

  try {
    database.pragma('journal_mode = WAL');
    database.pragma('synchronous = NORMAL');

    const [messages, directory, sessions] = await Promise.all([
      createSqliteMessageStore({ dbPath: options.dbPath, database }),
      createSqliteDirectoryStore({ dbPath: options.dbPath, database }),
      createSqliteSessionStore<TSession>({
        dbPath: options.dbPath,
        database,
        ttlMs: options.sessionTtlMs,
      }),
    ]);

    let closed = false;
    return {
      dbPath: options.dbPath,
      database,
      messages,
      directory,
      sessions,
      close() {
        if (closed) return;
        closed = true;
        database.close();
      },
    };
  } catch (error) {
    try {
      database.close();
    } catch {
      // ignore close failure
    }
    throw error;
  }
}
