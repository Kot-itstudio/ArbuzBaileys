import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { WAMessage } from '../baileys.js';
import { createMessageStore } from './message-store.js';
import type { MessageStore, MessageStoreOptions } from './message-store.js';

export interface FileMessageStoreOptions extends MessageStoreOptions {
  dir: string;

  file?: string;

  writeDelayMs?: number;

  compactAfter?: number;

  onError?: (error: unknown) => void;
}

export interface FileMessageStore extends MessageStore {
  flush(): Promise<void>;

  compact(): Promise<void>;

  readonly path: string;
}

type FileOperation =
  | { op: 'set'; message: WAMessage }
  | { op: 'delete'; jid: string; id: string }
  | { op: 'clear'; jid?: string };

const DEFAULT_FILE = 'messages.jsonl';
const DEFAULT_WRITE_DELAY_MS = 10;
const DEFAULT_COMPACT_AFTER = 2000;

function encodeOperation(operation: FileOperation): string {
  return JSON.stringify(operation, (_key, value: unknown) => {
    if (!value || typeof value !== 'object') return value;
    if (value instanceof Uint8Array) {
      return { $bytes: Buffer.from(value).toString('base64') };
    }
    const candidate = value as {
      type?: unknown;
      data?: unknown;
      toNumber?: unknown;
    };
    if (candidate.type === 'Buffer' && Array.isArray(candidate.data)) {
      return { $bytes: Buffer.from(candidate.data as number[]).toString('base64') };
    }
    if (typeof candidate.toNumber === 'function') {
      return { $long: String(value) };
    }
    return value;
  });
}

function decodeOperation(line: string): FileOperation | undefined {
  try {
    const parsed = JSON.parse(line, (_key, value: unknown) => {
      if (!value || typeof value !== 'object') return value;
      const tagged = value as { $bytes?: unknown; $long?: unknown };
      if (typeof tagged.$bytes === 'string') return Buffer.from(tagged.$bytes, 'base64');
      if (typeof tagged.$long === 'string') {
        const numeric = Number(tagged.$long);
        return Number.isSafeInteger(numeric) ? numeric : tagged.$long;
      }
      return value;
    }) as FileOperation;
    if (parsed.op === 'set' && parsed.message?.key?.remoteJid && parsed.message.key.id)
      return parsed;
    if (parsed.op === 'delete' && typeof parsed.jid === 'string' && typeof parsed.id === 'string') {
      return parsed;
    }
    if (parsed.op === 'clear' && (parsed.jid === undefined || typeof parsed.jid === 'string')) {
      return parsed;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function numberOption(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

export async function createFileMessageStore(
  options: FileMessageStoreOptions,
): Promise<FileMessageStore> {
  const filePath = resolve(options.dir, options.file ?? DEFAULT_FILE);
  const writeDelayMs = numberOption(options.writeDelayMs, DEFAULT_WRITE_DELAY_MS);
  const compactAfter = Math.max(1, numberOption(options.compactAfter, DEFAULT_COMPACT_AFTER));
  const messages = createMessageStore(options);

  await mkdir(dirname(filePath), { recursive: true });

  let log = '';
  try {
    log = await readFile(filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  for (const line of log.split('\n')) {
    if (!line.trim()) continue;
    const operation = decodeOperation(line);
    if (!operation) continue;
    if (operation.op === 'set') messages.set(operation.message);
    else if (operation.op === 'delete') messages.delete(operation.jid, operation.id);
    else messages.clear(operation.jid);
  }

  let pending: string[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<void> = Promise.resolve();
  let writeError: unknown;
  let opsSinceCompact = 0;

  function run(task: () => Promise<void>): Promise<void> {
    queue = queue.then(async () => {
      if (writeError) return;
      try {
        await task();
      } catch (error) {
        writeError = error;
        options.onError?.(error);
      }
    });
    return queue;
  }

  async function rewrite(): Promise<void> {
    const lines: string[] = [];
    for (const jid of messages.chats()) {
      const oldestFirst = messages.list(jid, { limit: Number.MAX_SAFE_INTEGER }).reverse();
      for (const message of oldestFirst) lines.push(encodeOperation({ op: 'set', message }));
    }
    const temporary = `${filePath}.tmp`;
    await writeFile(temporary, lines.length ? `${lines.join('\n')}\n` : '', 'utf8');
    await rename(temporary, filePath);
  }

  function drain(): Promise<void> {
    if (pending.length === 0) return queue;
    const lines = pending;
    pending = [];
    opsSinceCompact += lines.length;
    const compactNow = opsSinceCompact >= compactAfter;
    return run(async () => {
      await appendFile(filePath, `${lines.join('\n')}\n`, 'utf8');
      if (compactNow) {
        await rewrite();
        opsSinceCompact = 0;
      }
    });
  }

  function schedule(): void {
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      void drain();
    }, writeDelayMs);
    (timer as { unref?: () => void }).unref?.();
  }

  function append(operation: FileOperation): void {
    pending.push(encodeOperation(operation));
    schedule();
  }

  async function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
    await drain();
    await queue;
    if (writeError) throw writeError;
  }

  async function compact(): Promise<void> {
    await flush();
    await run(rewrite);
    opsSinceCompact = 0;
    if (writeError) throw writeError;
  }

  return {
    path: filePath,
    get: (jid, id) => messages.get(jid, id),
    latest: (jid) => messages.latest(jid),
    list: (jid, listOptions) => messages.list(jid, listOptions),
    chats: () => messages.chats(),
    stats: () => messages.stats(),
    set(message) {
      if (!message.key?.remoteJid || !message.key.id) return;
      messages.set(message);
      append({ op: 'set', message });
    },
    delete(jid, id) {
      messages.delete(jid, id);
      append({ op: 'delete', jid, id });
    },
    clear(jid) {
      messages.clear(jid);
      append({ op: 'clear', jid });
    },
    flush,
    compact,
  };
}
