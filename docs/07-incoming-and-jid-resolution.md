# Входящие сообщения и разрешение JID / LID

## Обработка `messages.upsert`

```ts
import {
  getIncomingMediaInfo,
  getInteractiveResponse,
  getMessageText,
  getSenderJid,
} from 'arbuz-baileys';

client.on('messages.upsert', ({ messages, type }) => {
  if (type !== 'notify') return; // 'append' is history sync

  for (const msg of messages) {
    if (msg.key.fromMe) continue;
    const chatJid = msg.key.remoteJid;
    const sender = getSenderJid(msg);
    const text = getMessageText(msg);
    const click = getInteractiveResponse(msg);
    const media = getIncomingMediaInfo(msg);

    console.log({ chatJid, sender, text, click, media });
  }
});
```

### Что извлекает `getMessageText()`

`getMessageText()` разворачивает `viewOnceMessage`, `viewOnceMessageV2`, `viewOnceMessageV2Extension`, `documentWithCaptionMessage`, `ephemeralMessage` и `editedMessage`, а затем извлекает текст из:
- `conversation` и `extendedTextMessage.text`
- `imageMessage.caption`, `videoMessage.caption`, `documentMessage.caption`
- `buttonsResponseMessage`, `templateButtonReplyMessage`, `listResponseMessage`, `interactiveResponseMessage`
- `pollCreationMessage.name` / `pollCreationMessageV3.name`

Используйте `getQuotedMessage(msg)`, чтобы восстановить `WAMessage` для сообщения, на которое отвечают (например, `/sticker` или `/steal` по цитируемому изображению/стикеру).

## Скачивание и потоковая передача входящих медиафайлов

Передайте `{ client }` в `downloadIncomingMedia()`, чтобы Baileys мог автоматически запросить свежий URL медиа через `updateMediaMessage()`, если ссылка CDN истекла:

```ts
import { downloadIncomingMedia, saveIncomingMedia } from 'arbuz-baileys';

// Load into memory as a Buffer
const buffer = await downloadIncomingMedia(msg, { client });

// Or stream directly to disk without buffering large files in RAM
await saveIncomingMedia(msg, `./downloads/${msg.key.id}.bin`, { client });
```

## Понимание LID и номера телефона (`@lid` против `@s.whatsapp.net`)

Начиная с WhatsApp с несколькими устройствами и Baileys v7, участники и чаты часто используют **LID**-адреса (`123456789@lid`) вместо JID номеров телефонов (`15551234567@s.whatsapp.net`).

`arbuz-baileys` предоставляет единые вспомогательные функции в `src/client/jid.ts` (реэкспортируются из корня):

```ts
import {
  extractPhone,
  getSenderJid,
  isSameUser,
  resolveJid,
  toLidJid,
  toPhoneJid,
} from 'arbuz-baileys';

// Always prefer the real sender JID (uses participantAlt / remoteJidAlt when available)
const sender = getSenderJid(msg);

// Resolve an @lid to @s.whatsapp.net using Signal's LID mapping store + DirectoryStore fallback
const phoneJid = await resolveJid(client.socket, sender!, 'pn', directoryStore);
const phone = extractPhone(phoneJid); // '15551234567' or undefined

// Safely compare two JIDs across device suffixes (:1, :0)
if (isSameUser(sender, ownerJid)) {
  // match
}
```
