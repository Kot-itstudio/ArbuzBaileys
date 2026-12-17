# Хранилища и персистентность

`arbuz-baileys/stores` предоставляет готовые реализации `MessageStore` и `DirectoryStore` для трёх бэкендов: in-memory LRU, файл JSONL с дозаписью (`FileMessageStore`) и SQLite (`SqliteMessageStore` / `SqliteDirectoryStore`).

Все персистентные хранилища одинаково сохраняют `Uint8Array`-хэши/ключи медиа и protobuf-таймстампы `Long` после перезапуска.

## Хранилище сообщений в памяти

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

## Файловое хранилище сообщений JSONL

Дописывает операции с настраиваемой пакетной записью и автоматической компакцией:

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

## Единый SQLite-набор (рекомендуется для продакшена)

Требует `better-sqlite3`. `createSqliteStores()` открывает одно соединение SQLite в режиме WAL и вместе инициализирует историю сообщений, поиск по справочнику/LID и персистентные сессии бота (`SqliteSessionStore` с опциональным TTL), автоматически создавая недостающие родительские каталоги:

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

Также можно создать `createSqliteMessageStore`, `createSqliteDirectoryStore` или `createSqliteSessionStore` по отдельности.

### Возможности DirectoryStore

- Индексирует контакты по нормализованному JID, номеру телефона и `@lid`.
- Автоматически запоминает сопоставления PN ↔ LID из `contacts.upsert`, `chats.upsert`, `lid-mapping.update` и `messaging-history.set`.
- `directory.title(jid)` подбирает лучшее отображаемое имя (`chat.name` → `contact.name` → `notify` → `+phone` → raw user).
- `directory.searchContacts('alice', { limit: 10 })` ищет по именам, push-именам, username и цифрам номера телефона.
