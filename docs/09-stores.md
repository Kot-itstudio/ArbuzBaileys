# Хранилища

В проекте три независимых хранилища:

| Хранилище                | Модуль                        | Назначение                       |
| ------------------------ | ----------------------------- | -------------------------------- |
| `createMessageStore`     | `store/message-store.ts`      | сообщения в памяти, LRU          |
| `createFileMessageStore` | `store/file-message-store.ts` | те же сообщения + JSONL на диске |
| `createDirectoryStore`   | `store/directory.ts`          | контакты, чаты, LID ↔ PN         |

Все они синхронные для чтения и подключаются к клиенту через `bind*`.

## Message store

```ts
import { createMessageStore, bindMessageStore } from 'arbuz-baileys';

const store = createMessageStore({ maxMessagesPerChat: 500, maxChats: 200 });
const off = bindMessageStore(client, store);
```

Методы:

| Метод                          | Описание                 |
| ------------------------------ | ------------------------ |
| `get(jid, id)`                 | сообщение по ключу       |
| `latest(jid)`                  | последнее сообщение чата |
| `list(jid, { limit, before })` | новые первыми            |
| `chats()`                      | JID чатов, LRU-порядок   |
| `set(message)`                 | добавить/заменить        |
| `delete(jid, id)`              | удалить                  |
| `clear(jid?)`                  | очистить чат или всё     |
| `stats()`                      | `{ chats, messages }`    |

`bindMessageStore(client, store, options)` слушает:

- `messages.upsert`;
- `messaging-history.set` (`history: false` отключает);
- `messages.update` (`updates: false`);
- `messages.delete` и `chats.delete` (`deletions: false`).

Возвращает функцию отписки.

Медиа не скачивается: хранится только `WAMessage`. Скачивай через `downloadIncomingMedia()`.

## Файловый store

```ts
import { createFileMessageStore, bindMessageStore } from 'arbuz-baileys';

const store = await createFileMessageStore({
  dir: './data',
  file: 'messages.jsonl',
  writeDelayMs: 10,
  compactAfter: 2000,
});
bindMessageStore(client, store);
```

Дополнительные методы:

| Метод       | Описание                            |
| ----------- | ----------------------------------- |
| `flush()`   | дождаться записи всех операций      |
| `compact()` | перезаписать лог текущим состоянием |
| `path`      | абсолютный путь файла               |

Формат — append-only JSONL. При старте лог проигрывается. `Buffer` и protobuf `Long` кодируются тегами `$bytes` и `$long`, поэтому переживают перезапуск. Битые строки пропускаются.

Перед выходом вызывай `flush()`, иначе последние операции могут остаться в памяти.

```ts
process.on('SIGINT', async () => {
  await store.flush();
  client.close();
  process.exit(0);
});
```

## Directory store

```ts
import { bindDirectoryStore, createDirectoryStore } from 'arbuz-baileys';

const directory = createDirectoryStore({ maxContacts: 5000, maxChats: 1000 });
bindDirectoryStore(client, directory);
```

Методы:

| Метод                              | Описание                         |
| ---------------------------------- | -------------------------------- |
| `contact(jid)`                     | контакт по JID, телефону или LID |
| `findByPhone(phone)`               | контакт по номеру                |
| `contacts({ limit })`              | недавние контакты                |
| `searchContacts(query, { limit })` | поиск по имени и цифрам          |
| `chat(jid)`                        | чат                              |
| `chats({ limit, archived })`       | чаты по активности               |
| `title(jid)`                       | имя чата/контакта или `+номер`   |
| `setContact(contact)`              | добавить/обновить                |
| `updateContact(update)`            | частичное обновление             |
| `setChat(chat)`                    | добавить/обновить чат            |
| `updateChat(update)`               | частичное обновление             |
| `deleteChat(jid)`                  | удалить чат                      |
| `mapLid(mapping)`                  | связать LID и PN                 |
| `phoneFor(jid)`                    | телефон по JID/LID               |
| `stats()`                          | `{ contacts, chats }`            |
| `clear()`                          | очистить всё                     |

Помощники:

- `contactDisplayName(contact)` — имя, notify, verifiedName, username или `+phone`;
- `jidPhone(jid)` — телефон из `@s.whatsapp.net`/`@c.us`;
- `isGroupJid(jid)` — `@g.us`.

`bindDirectoryStore()` слушает `contacts.upsert/update`, `chats.upsert/update`, `lid-mapping.update`, `messaging-history.set`, `chats.delete`.

## Ограничения

- Directory store только в памяти. Для персистентности сохраняй `contacts()`, `chats()` и `mapLid()` самостоятельно.
- LRU-эвикция удаляет старые записи без предупреждения.
- Store не заменяет `makeInMemoryStore` из Baileys; это лёгкий слой для типовых задач.

## Примеры

`examples/07-incoming.ts`, `examples/08-stores.ts`.
