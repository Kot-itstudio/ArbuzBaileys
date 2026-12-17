# Миграция с апстрим-версии Baileys и `wa-sticker-formatter`

`arbuz-baileys` реэкспортирует полный API `@whiskeysockets/baileys` `v7.2.3` из своей корневой точки входа, поэтому существующий код можно мигрировать постепенно.

## Замена пакета

Замените импорты `@whiskeysockets/baileys` на `'arbuz-baileys'`:

```ts
// Before
import makeWASocket, { DisconnectReason, useMultiFileAuthState } from '@whiskeysockets/baileys';

// After
import { createClient, makeWASocket, DisconnectReason, useMultiFileAuthState } from 'arbuz-baileys';
```

## Соответствие API

| Задача | Исходный Baileys | ArbuzBaileys |
| --- | --- | --- |
| Сокет + переподключение | `makeWASocket({ auth })` + ручной цикл | `createClient({ sqlitePath / authDir })` |
| Текст / ответ / упоминание | `sock.sendMessage(jid, { text, quoted })` | `client.send(jid, buildReply(text, quoted))` |
| Медиа | `{ image, caption }` | `buildImage(src, { caption, quoted })` |
| Альбом | `album` + `association` | `buildAlbum()` + `buildAlbumImage()` |
| Интерактивный интерфейс | Ручной `<biz>` + `relayMessage` | `buildQuickReplies()` / `buildListMenu()` + `client.sendInteractive()` |
| Интерактивные ответы | Ручной `switch` по 4 типам proto | `getInteractiveResponse(msg)` |
| Стикеры + EXIF | `wa-sticker-formatter` | Встроенный `new Sticker(...)` (`arbuz-baileys/stickers`) |
| Хранилище сообщений и контактов | Собственное хранилище | `createSqliteMessageStore()` / `createSqliteDirectoryStore()` |
| Маршрутизация команд | Ручной `switch` по `messages.upsert` | `createBot(client)` (`arbuz-baileys/bot`) |
| Звонки | Отдельная настройка `baileys-voip` | `createVoipManager(client)` (`arbuz-baileys/calls`) |

## Миграция с `wa-sticker-formatter`

`arbuz-baileys/stickers` повторяет API класса `Sticker`, избавляясь от зависимостей `node-webpmux` / `wa-sticker-formatter` и добавляя поддержку звуковых стикеров:

```ts
// Before
import { Sticker, StickerTypes } from 'wa-sticker-formatter';

// After
import { Sticker, StickerTypes } from 'arbuz-baileys/stickers';

const sticker = new Sticker(buffer, {
  pack: 'My Pack',
  author: 'My Bot',
  type: StickerTypes.CROPPED,
  categories: ['✨'],
  sound: audioSource, // optional Baileys 7.2.2 sound sticker
});

await client.send(jid, await sticker.toMessage());
```
