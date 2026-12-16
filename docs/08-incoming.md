# Входящие сообщения и медиа

## Подписка

```ts
client.on('messages.upsert', ({ messages, type }) => {
  if (type !== 'notify') return;
  for (const message of messages) {
    console.log(message.key.remoteJid, getMessageText(message));
  }
});
```

`type`:

- `notify` — новое сообщение;
- `append` — история/синхронизация;
- `notify` может содержать собственные сообщения (`key.fromMe`).

## `getMessageText(message)`

Возвращает текст из:

- `conversation`;
- `extendedTextMessage.text`;
- подписи `imageMessage`, `videoMessage`, `documentMessage`.

Перед этим разворачивает обёртки: ephemeral, view-once, document-with-caption, edited.

## `getIncomingMediaInfo(message)`

```ts
const info = getIncomingMediaInfo(message);
if (info) console.log(info.kind, info.mimetype, info.viewOnce);
```

Поля:

| Поле         | Тип                                              |
| ------------ | ------------------------------------------------ |
| `kind`       | `image`, `video`, `audio`, `document`, `sticker` |
| `viewOnce`   | `boolean`                                        |
| `mimetype`   | `string?`                                        |
| `caption`    | `string?`                                        |
| `fileName`   | `string?`                                        |
| `seconds`    | `number?`                                        |
| `isPtt`      | `boolean?`                                       |
| `isGif`      | `boolean?`                                       |
| `isAnimated` | `boolean?`                                       |

## `downloadIncomingMedia(message, options?)`

```ts
const buffer = await downloadIncomingMedia(message, { client });
```

Опции:

| Поле                   | Описание                                 |
| ---------------------- | ---------------------------------------- |
| `type`                 | `buffer` (по умолчанию) или `stream`     |
| `client`               | позволяет перезапросить просроченный URL |
| `logger`               | логгер Baileys                           |
| `startByte`, `endByte` | частичное скачивание                     |
| `host`                 | переопределить хост                      |
| `request`              | дополнительные `RequestInit`             |

Без `client` просроченное медиа бросит ошибку. С `client` библиотека вызовет `updateMediaMessage()` и попробует получить URL заново.

## `getMessageContent(message)`

Возвращает внутренний `proto.IMessage` после разворачивания обёрток. Полезно для кастомного разбора.

## `unwrapMessage` и `isViewOnceMessage`

Экспортируются отдельно:

```ts
import { isViewOnceMessage, unwrapMessage } from 'arbuz-baileys';

const raw = message.message;
if (raw) {
  console.log(isViewOnceMessage(raw));
  console.log(unwrapMessage(raw));
}
```

## Хранение

Автоматически складывать входящие в память или файл можно через `bindMessageStore()` — см. [stores](09-stores.md).

## Пример

`examples/07-incoming.ts`.
