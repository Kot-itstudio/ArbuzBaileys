import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export interface SessionStore<T> {
  get(key: string): Promise<T | undefined> | T | undefined;
  set(key: string, value: T): Promise<void> | void;
  delete(key: string): Promise<void> | void;
  clear(): Promise<void> | void;
}

export function createMemorySessionStore<T>(): SessionStore<T> {
  const store = new Map<string, T>();
  return {
    get: (key) => store.get(key),
    set: (key, value) => {
      store.set(key, value);
    },
    delete: (key) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

export async function createFileSessionStore<T>(filePath: string): Promise<SessionStore<T>> {
  const store = new Map<string, T>();
  await mkdir(dirname(filePath), { recursive: true });
  try {
    const raw = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, T>;
    for (const [k, v] of Object.entries(parsed)) {
      store.set(k, v);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  let writeChain: Promise<void> = Promise.resolve();
  const persist = (): Promise<void> => {
    writeChain = writeChain.then(async () => {
      const obj = Object.fromEntries(store.entries());
      const tmp = `${filePath}.tmp`;
      await writeFile(tmp, JSON.stringify(obj, null, 2), 'utf8');
      await rename(tmp, filePath);
    });
    return writeChain;
  };

  return {
    get: (key) => store.get(key),
    set: async (key, value) => {
      store.set(key, value);
      await persist();
    },
    delete: async (key) => {
      store.delete(key);
      await persist();
    },
    clear: async () => {
      store.clear();
      await persist();
    },
  };
}
