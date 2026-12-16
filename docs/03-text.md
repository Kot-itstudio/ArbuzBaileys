# Текст

Все билдеры текста возвращают `AnyMessageContent` и отправляются через `client.send()`.

## `buildText(text, options?)`

```ts
client.send(jid, buildText('Привет'));
```

Опции:

| Поле       | Назначение                                                   |
| ---------- | ------------------------------------------------------------ |
| `mentions` | JID-ы для упоминаний                                         |
| `quoted`   | сообщение, на которое отвечаем                               |
| `userJid`  | собственный JID для корректной цитаты `fromMe`               |
| `chatJid`  | JID текущего чата, если цитируется сообщение из другого чата |

## `buildReply(text, quoted, options?)`

Сокращение для ответа:

```ts
const sent = await client.send(jid, buildText('Исходное'));
if (sent) await client.send(jid, buildReply('Ответ', sent, { userJid: client.socket.user?.id }));
```

`userJid` нужен, когда цитируется собственное сообщение: WhatsApp ждёт JID отправителя.

## `buildMentions(text, jids, options?)`

```ts
client.send(jid, buildMentions(`Привет @${phone}`, [`${phone}@s.whatsapp.net`]));
```

Упоминание — это `contextInfo.mentionedJid`. В тексте должен быть `@номер`, иначе клиент не покажет подсветку.

## `buildLinkPreview(text, url, title, description, options?)`

```ts
client.send(jid, buildLinkPreview('Документация', 'https://example.com', 'Example', 'Описание'));
```

Опция `thumbnailBase64` добавляет JPEG-превью. В rc14 у proto нет `canonicalUrl`; URL передаётся через `WAUrlInfo` (`canonical-url`, `matched-text`).

## Сравнение с Baileys

| ArbuzBaileys                | Baileys                    |
| --------------------------- | -------------------------- |
| `buildText(text)`           | `{ text }`                 |
| `buildReply(text, quoted)`  | `{ text, quoted }`         |
| `buildMentions(text, jids)` | `{ text, mentions: jids }` |
| `buildLinkPreview(...)`     | `{ text, linkPreview }`    |

Старый код Baileys можно оставить как есть: `client.send(jid, { text, quoted })` работает без билдеров.

## Пример

`examples/02-text.ts`.
