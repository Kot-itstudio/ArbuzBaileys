# Stores & Persistence

`arbuz-baileys/stores` provides drop-in `MessageStore` and `DirectoryStore` implementations across three backends: in-memory LRU, append-only JSONL file (`FileMessageStore`), and SQLite (`SqliteMessageStore` / `SqliteDirectoryStore`).

All persistent stores preserve `Uint8Array` media hashes/keys and protobuf `Long` timestamps identically across restarts.

## In-Memory Message Store

```ts
import { bindMessageStore, createMessageStore } from 'arbuz-baileys/stores';

const messages = createMessageStore({
  maxChats: 200,
  maxMessagesPerChat: 500,
});
const unbind = bindMessageStore(client, messages);

const latest = messages.latest(jid);
const page = messages.list(jid, { limit: 20 });
```

## JSONL File Message Store

Appends operations with configurable batching and automatic compaction:

```ts
import { bindMessageStore, createFileMessageStore } from 'arbuz-baileys/stores';

const messages = await createFileMessageStore({
  dir: './data',
  file: 'messages.jsonl',
  writeDelayMs: 10,
  compactAfter: 2000,
  onError: (err) => console.error('Store write error:', err),
});

bindMessageStore(client, messages);

// Flush pending writes before exiting
await messages.flush();
```

## Unified SQLite Bundle (Recommended for Production)

Requires `better-sqlite3`. `createSqliteStores()` opens a single WAL-mode SQLite connection and initializes message history, directory/LID lookups, and persistent bot sessions (`SqliteSessionStore` with optional TTL) together—automatically creating missing parent directories:

```ts
import {
  bindDirectoryStore,
  bindMessageStore,
  createSqliteStores,
} from 'arbuz-baileys/stores';
import { createBot } from 'arbuz-baileys/bot';

const dbPath = './data/bot.sqlite';
const stores = await createSqliteStores({
  dbPath,
  sessionTtlMs: 30 * 24 * 60 * 60 * 1000, // optional TTL
});

bindMessageStore(client, stores.messages);
bindDirectoryStore(client, stores.directory);
const bot = createBot(client, { sessions: stores.sessions });
```

You can also instantiate `createSqliteMessageStore`, `createSqliteDirectoryStore`, or `createSqliteSessionStore` individually.

### DirectoryStore Features

- Indexes contacts by normalized JID, phone number, and `@lid`.
- Automatically learns PN ↔ LID mappings from `contacts.upsert`, `chats.upsert`, `lid-mapping.update`, and `messaging-history.set`.
- `directory.title(jid)` resolves the best display name (`chat.name` → `contact.name` → `notify` → `+phone` → raw user).
- `directory.searchContacts('alice', { limit: 10 })` searches across names, push names, usernames, and phone digits.
