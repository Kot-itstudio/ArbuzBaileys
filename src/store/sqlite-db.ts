import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type BetterSqlite3Module from 'better-sqlite3';

export type SqliteDatabase = BetterSqlite3Module.Database;
export type SqliteDatabaseConstructor = typeof BetterSqlite3Module;

/**
 * Ensures the parent directory for a file-backed SQLite database exists.
 * Skips `:memory:` and `file:` URI handles.
 */
export function ensureSqliteParentDir(dbPath: string): void {
  if (!dbPath || dbPath === ':memory:' || dbPath.startsWith('file:')) return;
  mkdirSync(dirname(dbPath), { recursive: true });
}

/**
 * Dynamically imports `better-sqlite3` with a helpful install message if missing.
 */
export async function loadSqliteConstructor(
  featureName = 'SQLite stores',
): Promise<SqliteDatabaseConstructor> {
  try {
    const mod = (await import('better-sqlite3')) as unknown as {
      default?: SqliteDatabaseConstructor;
    };
    return (mod.default ?? mod) as SqliteDatabaseConstructor;
  } catch (error) {
    const err = new Error(
      `\`better-sqlite3\` is required for ${featureName}. Install it: \`npm install better-sqlite3\`.`,
    );
    (err as Error & { cause?: unknown }).cause = error;
    throw err;
  }
}

/**
 * Opens (or adopts) a SQLite database with WAL mode, normal sync pragmas, and
 * automatic cleanup if initialization fails on an owned connection.
 */
export async function withSqliteDatabase<T>(
  options: { dbPath: string; database?: SqliteDatabase; featureName?: string },
  init: (ctx: { db: SqliteDatabase; closeOwned: () => void }) => T,
): Promise<T> {
  const ownsDb = !options.database;
  let db: SqliteDatabase | undefined;
  try {
    if (options.database) {
      db = options.database;
    } else {
      ensureSqliteParentDir(options.dbPath);
      const Database = await loadSqliteConstructor(options.featureName);
      db = new Database(options.dbPath);
    }

    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');

    const handle = db;
    const closeOwned = (): void => {
      if (ownsDb) handle.close();
    };
    return init({ db: handle, closeOwned });
  } catch (error) {
    if (ownsDb && db) {
      try {
        db.close();
      } catch {
        // ignore close failure
      }
    }
    throw error;
  }
}
