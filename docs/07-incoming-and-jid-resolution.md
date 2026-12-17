# Incoming Messages & JID / LID Resolution

## Handling `messages.upsert`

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

### What `getMessageText()` Extracts

`getMessageText()` unwraps `viewOnceMessage`, `viewOnceMessageV2`, `viewOnceMessageV2Extension`, `documentWithCaptionMessage`, `ephemeralMessage`, and `editedMessage`, then extracts text from:
- `conversation` and `extendedTextMessage.text`
- `imageMessage.caption`, `videoMessage.caption`, `documentMessage.caption`
- `buttonsResponseMessage`, `templateButtonReplyMessage`, `listResponseMessage`, `interactiveResponseMessage`
- `pollCreationMessage.name` / `pollCreationMessageV3.name`

Use `getQuotedMessage(msg)` to reconstruct a `WAMessage` for the message being replied to (for example, `/sticker` or `/steal` on a quoted image/sticker).

## Downloading & Streaming Incoming Media

Pass `{ client }` to `downloadIncomingMedia()` so Baileys can automatically request a fresh media URL via `updateMediaMessage()` if the CDN link has expired:

```ts
import { downloadIncomingMedia, saveIncomingMedia } from 'arbuz-baileys';

// Load into memory as a Buffer
const buffer = await downloadIncomingMedia(msg, { client });

// Or stream directly to disk without buffering large files in RAM
await saveIncomingMedia(msg, `./downloads/${msg.key.id}.bin`, { client });
```

## Understanding LID vs Phone Number (`@lid` vs `@s.whatsapp.net`)

Starting with WhatsApp multi-device and Baileys v7, participants and chats frequently use **LID** addresses (`123456789@lid`) instead of phone-number JIDs (`15551234567@s.whatsapp.net`).

`arbuz-baileys` provides unified helpers in `src/client/jid.ts` (re-exported from root):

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
