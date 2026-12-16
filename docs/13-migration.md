# Перенос с Baileys

`arbuz-baileys` — независимый форк Baileys v7.0.0-rc14: исходники upstream лежат в `src/` и `WAProto/`, а `@whiskeysockets/baileys` из npm не используется. Публичный API Baileys сохранён и реэкспортируется из корня пакета, все низкоуровневые методы остаются доступны через `client.socket`. Поэтому старый код можно оставить, а новые способы добавлять постепенно.

## Что импортировать

```ts
import {
  createClient,
  createLogger,
  buildText,
  buildImage,
  buildQuickReplies,
  createMessageStore,
  createDirectoryStore,
} from 'arbuz-baileys';
```

`makeWASocket`, `useMultiFileAuthState`, `proto`, `DisconnectReason`, `jidNormalizedUser`, `fetchLatestBaileysVersion`, `DEFAULT_CONNECTION_CONFIG` и остальные экспорты Baileys тоже доступны из `arbuz-baileys`.

Если старый код импортирует `@whiskeysockets/baileys`, замени имя пакета на `arbuz-baileys` — сигнатуры и поведение совпадают. Внутри репозитория `@whiskeysockets/baileys` указывает на `packages/baileys-compat` (локальный shim поверх `dist/baileys.js`) и нужен только для `@paiavaliable/baileys-caller` в dev-скриптах звонков; в опубликованный пакет он не входит.

## Таблица соответствий

| Задача            | Baileys                           | ArbuzBaileys                                    |
| ----------------- | --------------------------------- | ----------------------------------------------- |
| создать сокет     | `makeWASocket({ auth })`          | `createClient({ authDir })`                     |
| отправить текст   | `sock.sendMessage(jid, { text })` | `client.send(jid, buildText(text))`             |
| ответ             | `{ text, quoted }`                | `buildReply(text, quoted)`                      |
| упоминание        | `{ text, mentions }`              | `buildMentions(text, jids)`                     |
| превью ссылки     | `{ text, linkPreview }`           | `buildLinkPreview(...)`                         |
| изображение       | `{ image, caption }`              | `buildImage(source, options)`                   |
| видео             | `{ video }`                       | `buildVideo(source, options)`                   |
| аудио             | `{ audio, ptt }`                  | `buildAudio(source, options)`                   |
| документ          | `{ document, mimetype }`          | `buildDocument(source, options)`                |
| стикер            | `{ sticker }`                     | `buildSticker(source, options)`                 |
| опрос             | `{ poll }`                        | `buildPoll(...)`                                |
| реакция           | `{ react }`                       | `buildReaction(emoji, key)`                     |
| view-once         | `viewOnce: true`                  | `buildViewOnce(content)`                        |
| кнопки            | сырой proto                       | `buildQuickReplies(...)`                        |
| список            | `listMessage`                     | `buildSingleSelect` / `buildListMenu`           |
| карусель          | сырой proto                       | `buildCarousel(...)`                            |
| rich menu         | сырой proto                       | `buildRichMenu(...)`                            |
| HTML              | сырой proto                       | `buildHtml(...)`                                |
| история сообщений | свой store                        | `createMessageStore` / `createFileMessageStore` |
| контакты и чаты   | свой store                        | `createDirectoryStore`                          |
| входящее медиа    | `downloadMediaMessage`            | `downloadIncomingMedia`                         |

## Что можно не менять

- `client.socket` — это обычный `WASocket`.
- `client.send(jid, content)` принимает любой `AnyMessageContent`.
- `client.on('messages.upsert', ...)` — те же payload'ы.
- `client.socket.groupMetadata`, `sendPresenceUpdate`, `readMessages` и остальные методы работают напрямую.
- Старые обработчики `connection.update` можно оставить; клиент их пробрасывает.

## Постепенная миграция

1. Замени `makeWASocket` на `createClient`.
2. Оставь отправку как есть через `client.send`.
3. Новые сообщения переводи на билдеры.
4. Включи store и directory по мере необходимости.
5. Интерактив переводи на `sendInteractive`, только если нужен UI.

## Отличия

- `createClient` сам управляет reconnect.
- `send` ограничен очередью по умолчанию (20/мин).
- `sendInteractive` добавляет `biz`-узлы и обёртку.
- `sendRaw` не оборачивает контент в `viewOnceMessage`.
