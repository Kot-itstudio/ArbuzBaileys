import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WAMessage } from '../src/index.js';
import { createFileMessageStore } from '../src/store/file-message-store.js';

const dirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'arb-store-'));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function msg(
  jid: string,
  id: string,
  timestamp: number,
  message?: WAMessage['message'],
): WAMessage {
  return {
    key: { remoteJid: jid, id, fromMe: false },
    message: message ?? { conversation: id },
    messageTimestamp: timestamp,
  } as WAMessage;
}

const CHAT = '120363428922174921@g.us';

describe('createFileMessageStore', () => {
  it('persists messages across instances', async () => {
    const dir = await tempDir();
    const store = await createFileMessageStore({ dir });
    store.set(msg(CHAT, 'm1', 100));
    store.set(msg(CHAT, 'm2', 200));
    store.set(msg('b@s.whatsapp.net', 'm3', 300));
    await store.flush();

    const reopened = await createFileMessageStore({ dir });
    expect(reopened.stats()).toEqual({ chats: 2, messages: 3 });
    expect(reopened.list(CHAT).map((m) => m.key.id)).toEqual(['m2', 'm1']);
    expect(reopened.get('b@s.whatsapp.net', 'm3')?.message?.conversation).toBe('m3');
    expect(reopened.path.endsWith('messages.jsonl')).toBe(true);
  });

  it('replays deletions and clears', async () => {
    const dir = await tempDir();
    const store = await createFileMessageStore({ dir });
    store.set(msg(CHAT, 'm1', 100));
    store.set(msg(CHAT, 'm2', 200));
    store.delete(CHAT, 'm1');
    await store.flush();

    const afterDelete = await createFileMessageStore({ dir });
    expect(afterDelete.list(CHAT).map((m) => m.key.id)).toEqual(['m2']);

    afterDelete.clear(CHAT);
    afterDelete.set(msg('c@s.whatsapp.net', 'm3', 300));
    afterDelete.clear();
    await afterDelete.flush();

    const afterClear = await createFileMessageStore({ dir });
    expect(afterClear.stats()).toEqual({ chats: 0, messages: 0 });
  });

  it('round-trips buffers and Long timestamps', async () => {
    const dir = await tempDir();
    const buffer = Buffer.from([1, 2, 3, 250]);
    const long = {
      low: 1712345678,
      high: 0,
      unsigned: false,
      toNumber: () => 1712345678,
      toString: () => '1712345678',
    };

    const store = await createFileMessageStore({ dir });
    store.set({
      key: { remoteJid: CHAT, id: 'media', fromMe: false },
      message: { imageMessage: { mimetype: 'image/jpeg', fileSha256: buffer } },
      messageTimestamp: long,
    } as unknown as WAMessage);
    await store.flush();

    const reopened = await createFileMessageStore({ dir });
    const restored = reopened.get(CHAT, 'media');
    expect(Buffer.isBuffer(restored?.message?.imageMessage?.fileSha256)).toBe(true);
    expect(Buffer.compare(restored?.message?.imageMessage?.fileSha256 as Buffer, buffer)).toBe(0);
    expect(restored?.messageTimestamp).toBe(1712345678);
  });

  it.each(['flush', 'compact'] as const)('round-trips Uint8Array fields after %s', async (method) => {
    const dir = await tempDir();
    const bytes = Uint8Array.from([99, 0, 1, 250, 255, 99]).subarray(1, 5);
    const store = await createFileMessageStore({ dir });
    store.set(
      msg(CHAT, 'typed-media', 100, {
        imageMessage: { mimetype: 'image/jpeg', fileSha256: bytes, mediaKey: new Uint8Array(0) },
      }),
    );
    await store[method]();

    const reopened = await createFileMessageStore({ dir });
    const image = reopened.get(CHAT, 'typed-media')?.message?.imageMessage;
    expect(image?.fileSha256).toBeInstanceOf(Uint8Array);
    expect(image?.fileSha256).toEqual(Buffer.from([0, 1, 250, 255]));
    expect(image?.mediaKey).toBeInstanceOf(Uint8Array);
    expect(image?.mediaKey).toEqual(Buffer.alloc(0));
  });

  it('skips corrupt lines instead of failing to load', async () => {
    const dir = await tempDir();
    const valid = JSON.stringify({ op: 'set', message: msg(CHAT, 'm1', 100) });
    await writeFile(join(dir, 'messages.jsonl'), `not json\n{"op":"set"}\n${valid}\n`, 'utf8');

    const store = await createFileMessageStore({ dir });
    expect(store.list(CHAT).map((m) => m.key.id)).toEqual(['m1']);
  });

  it('rewrites the log on compact and keeps the data', async () => {
    const dir = await tempDir();
    const store = await createFileMessageStore({ dir, compactAfter: 3 });
    store.set(msg(CHAT, 'm1', 100));
    store.set(msg(CHAT, 'm2', 200));
    store.set(msg(CHAT, 'm3', 300));
    await store.flush();

    const path = join(dir, 'messages.jsonl');
    const compacted = (await readFile(path, 'utf8')).trim().split('\n');
    expect(compacted).toHaveLength(3);

    store.delete(CHAT, 'm2');
    await store.compact();
    const afterCompact = (await readFile(path, 'utf8')).trim().split('\n');
    expect(afterCompact).toHaveLength(2);
    expect(afterCompact.some((line) => line.includes('"delete"'))).toBe(false);

    const reopened = await createFileMessageStore({ dir });
    expect(reopened.list(CHAT).map((m) => m.key.id)).toEqual(['m3', 'm1']);
  });

  it('applies retention limits on reload', async () => {
    const dir = await tempDir();
    const store = await createFileMessageStore({ dir, maxMessagesPerChat: 2 });
    store.set(msg(CHAT, 'm1', 100));
    store.set(msg(CHAT, 'm2', 200));
    store.set(msg(CHAT, 'm3', 300));
    await store.flush();

    const reopened = await createFileMessageStore({ dir, maxMessagesPerChat: 2 });
    expect(reopened.list(CHAT).map((m) => m.key.id)).toEqual(['m3', 'm2']);
  });

  it('reports write failures through onError and flush', async () => {
    const dir = await tempDir();
    const path = join(dir, 'messages.jsonl');
    const onError = vi.fn();
    const store = await createFileMessageStore({ dir, onError });

    store.set(msg(CHAT, 'm1', 100));
    await store.flush();
    await rm(path);
    await mkdir(path);

    store.set(msg(CHAT, 'm2', 200));
    await expect(store.flush()).rejects.toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(1);

    store.set(msg(CHAT, 'm3', 300));
    await expect(store.flush()).rejects.toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('ignores messages without a full key and supports default file name', async () => {
    const dir = await tempDir();
    const store = await createFileMessageStore({ dir });
    store.set({ key: { id: 'no-jid' } } as WAMessage);
    store.set({ key: { remoteJid: CHAT } } as WAMessage);
    await store.flush();

    expect(store.stats()).toEqual({ chats: 0, messages: 0 });
    const reopened = await createFileMessageStore({ dir });
    expect(reopened.stats()).toEqual({ chats: 0, messages: 0 });
  });
});
