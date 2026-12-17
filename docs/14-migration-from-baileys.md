# Migration from Upstream Baileys & `wa-sticker-formatter`

`arbuz-baileys` re-exports the full `@whiskeysockets/baileys` `v7.2.3` API from its root entry point, so existing code can be migrated incrementally.

## Package Replacement

Replace `@whiskeysockets/baileys` imports with `'arbuz-baileys'`:

```ts
// Before
import makeWASocket, { DisconnectReason, useMultiFileAuthState } from '@whiskeysockets/baileys';

// After
import { createClient, makeWASocket, DisconnectReason, useMultiFileAuthState } from 'arbuz-baileys';
```

## API Mapping

| Task | Raw Baileys | ArbuzBaileys |
| --- | --- | --- |
| Socket + reconnect | `makeWASocket({ auth })` + manual loop | `createClient({ sqlitePath / authDir })` |
| Text / reply / mention | `sock.sendMessage(jid, { text, quoted })` | `client.send(jid, buildReply(text, quoted))` |
| Media | `{ image, caption }` | `buildImage(src, { caption, quoted })` |
| Album | `album` + `association` | `buildAlbum()` + `buildAlbumImage()` |
| Interactive UI | Manual `<biz>` + `relayMessage` | `buildQuickReplies()` / `buildListMenu()` + `client.sendInteractive()` |
| Interactive responses | Manual switch over 4 proto types | `getInteractiveResponse(msg)` |
| Stickers + EXIF | `wa-sticker-formatter` | Built-in `new Sticker(...)` (`arbuz-baileys/stickers`) |
| Message & contact store | Custom store | `createSqliteMessageStore()` / `createSqliteDirectoryStore()` |
| Command routing | Manual `messages.upsert` switch | `createBot(client)` (`arbuz-baileys/bot`) |
| Calls | Separate `baileys-voip` setup | `createVoipManager(client)` (`arbuz-baileys/calls`) |

## Migrating from `wa-sticker-formatter`

`arbuz-baileys/stickers` mirrors the `Sticker` class API while eliminating `node-webpmux` / `wa-sticker-formatter` dependencies and adding sound sticker support:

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
