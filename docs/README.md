# ArbuzBaileys Documentation

Welcome to the engineering documentation for `arbuz-baileys` (built on **Baileys v7.2.3**).

## Guides

| Guide | Topics Covered |
| --- | --- |
| [01-getting-started.md](01-getting-started.md) | Installation, optional peer dependencies, QR vs Pairing Code, Multi-file vs SQLite auth & migration |
| [02-client-and-lifecycle.md](02-client-and-lifecycle.md) | `createClient()`, disconnect classification, backoff, `SendQueue`, `withTyping()`, `waitForMessage()`, `broadcast()` |
| [03-messaging-and-builders.md](03-messaging-and-builders.md) | Text, replies, mentions, link previews, polls & vote aggregation, reactions, edit/delete/pin, locations, contacts, events |
| [04-media-and-albums.md](04-media-and-albums.md) | Images, videos, PTV video notes, PTT voice notes, documents, albums, view-once |
| [05-stickers-and-exif.md](05-stickers-and-exif.md) | Built-in Sticker Studio (`arbuz-baileys/stickers`), crop modes, pure-TS EXIF metadata, animated & sound stickers, `stealSticker()` |
| [06-interactive-and-rich-ui.md](06-interactive-and-rich-ui.md) | Quick replies, lists, carousels, CTA copy/call/URL, `<biz>` nodes, fallback strategy, `getInteractiveResponse()`, Rich/HTML UI |
| [07-incoming-and-jid-resolution.md](07-incoming-and-jid-resolution.md) | `messages.upsert`, `unwrapMessage()`, streaming media downloads, LID vs PN addressing & `resolveJid()` |
| [08-groups-and-channels.md](08-groups-and-channels.md) | `GroupManager`, moderation, `mentionAll()`, group status & history, Channels / Newsletters |
| [09-business-features.md](09-business-features.md) | Business profiles, catalogs, products, labels, agents & chat assignments (`agent.update`, `chat-assignment.update`) |
| [10-stores-and-persistence.md](10-stores-and-persistence.md) | `MessageStore`, JSONL `FileMessageStore`, `SqliteMessageStore`, `DirectoryStore`, `SqliteDirectoryStore` |
| [11-building-bots.md](11-building-bots.md) | `createBot()` router, middleware pipeline, guards, cooldowns, FSM sessions, `ctx.ask()` |
| [12-voip-and-calls.md](12-voip-and-calls.md) | Call auto-rejection, `baileys-voip` integration (`arbuz-baileys/calls`), 1:1 & group calls, call links |
| [13-production-and-security.md](13-production-and-security.md) | Auth backups, proxies (`agent`/`fetchAgent`), log redaction, anti-ban pacing, Docker/PM2 shutdown |
| [14-migration-from-baileys.md](14-migration-from-baileys.md) | Migrating from `@whiskeysockets/baileys` v6/v7 and `wa-sticker-formatter` |
| [15-troubleshooting.md](15-troubleshooting.md) | Error codes (`401`, `403`, `405`, `411`, `428`, `500`, `515`), Noise failures, `Bad MAC`, `ffmpeg`/SQLite issues |

## API Reference

Run `npm run build:docs` to generate Markdown API documentation from TypeScript sources into `docs/api/`.
