# ArbuzBaileys

An independent, batteries-included TypeScript fork of [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) (**v7.2.3**), engineered for building reliable WhatsApp bots and automation services in Node.js.

`arbuz-baileys` keeps 100% compatibility with the Baileys API (`makeWASocket`, `useMultiFileAuthState`, `useSqliteAuthState`, `proto`, `DisconnectReason`, `WASocket`) while adding a resilient client lifecycle, per-chat rate-limited queues, SQLite and JSONL stores, a built-in Sticker Studio (EXIF + animated + sound stickers), high-level Group/Channel/Business managers, an optional Bot Router with FSM sessions, and official `baileys-voip` call integration.

## Why ArbuzBaileys vs Raw Baileys

| Capability | Raw Baileys | ArbuzBaileys (`arbuz-baileys`) |
| --- | --- | --- |
| Core protocol & security | `v7.2.3` (`baileys-core`, `protococktail`) | Synced `v7.2.3` + re-exported root API |
| Connection lifecycle | Manual `connection.update` reconnect loop | `createClient()` with exponential backoff, jitter, socket cleanup, `waitForOpen()` |
| Auth backends | Manual setup | Pluggable `authDir`, `sqlitePath`, or custom `AuthenticationState` |
| Outbound rate limiting | None | `SendQueue` (`global` or `per-chat` pacing + cancellation on `close()`) |
| Bot DX & routing | DIY `messages.upsert` switch | `createBot()` router, middleware, guards, deduplication, `ctx.ask()`, FSM sessions |
| Stickers & EXIF | Raw WebP buffer only | Built-in `Sticker` studio (`full`/`crop`/`circle`/`rounded`), pure-TS EXIF, `stealSticker()`, sound stickers |
| Interactive & rich UI | Manual proto & `<biz>` nodes | Typed builders (`quick_reply`, `cta_copy`, `cta_call`, `single_select`, `carousel`) + fallback helper + `getInteractiveResponse()` |
| Stores & LID/PN | DIY | `MessageStore`, `FileMessageStore` (JSONL), `SqliteMessageStore`, `DirectoryStore`, `resolveJid()` |
| Calls (VoIP) | Separate setup | Optional `createVoipManager()` bridge powered by `baileys-voip` |

## Architecture

```mermaid
flowchart TB
    App["Your Bot / Service"] --> Bot["arbuz-baileys/bot (Router, Middleware, Guards, FSM)"]
    App --> Managers["Managers: groups / channels / business / stickers / calls"]
    App --> Builders["Message Builders & Incoming Parsers"]
    Bot --> Client["createClient (Lifecycle, Backoff, SendQueue, Presence, waitForMessage)"]
    Managers --> Client
    Builders --> Client
    Client --> Core["Baileys v7.2.3 Core (Socket, Signal, LID Mapping, SQLite/File Auth)"]
    Core --> Native["baileys-core (Rust/WASM) + protococktail + libsignal"]
```

## Modular Feature Imports

Import everything from `'arbuz-baileys'`, or pick only the feature modules you need:

- `arbuz-baileys` — full bundle (Baileys `v7.2.3` + client + all feature modules)
- `arbuz-baileys/stickers` — `Sticker`, `StickerTypes`, `createSticker`, `stealSticker`, `injectStickerExif`, `readStickerExif`
- `arbuz-baileys/bot` — `createBot`, `onlyGroup`, `onlyPrivate`, `onlyAdmin`, `onlyBotAdmin`, `onlyOwner`, `cooldown`, session stores
- `arbuz-baileys/stores` — `createMessageStore`, `createFileMessageStore`, `createSqliteMessageStore`, `createDirectoryStore`, `createSqliteDirectoryStore`
- `arbuz-baileys/messages` — text, media, album, interactive, rich, location, contact, event, and incoming parsers
- `arbuz-baileys/groups` — `createGroupManager` (cached metadata, moderation, `mentionAll`, group status, group history)
- `arbuz-baileys/channels` — `createChannelManager` (Newsletter creation, posts, reactions, metadata)
- `arbuz-baileys/business` — `createBusinessManager` (catalog, products, labels, Business agents & chat assignment)
- `arbuz-baileys/calls` — `createVoipManager` (optional `baileys-voip` bridge for 1:1, group calls, call links)

## Requirements

- **Node.js**: `^22.12.0`, `^24.0.0`, or `>=26.0.0`
- **Optional peer dependencies** (install only what you use):
  - `better-sqlite3` — for `sqlitePath` auth and SQLite stores
  - `sharp` (and/or `ffmpeg` on `PATH`) — for image/video/animated sticker conversion
  - `baileys-voip` + `node-datachannel` — for voice/video calls

## Installation

```bash
npm install arbuz-baileys
```

With optional features:

```bash
# Production SQLite auth & stores + Sticker Studio
npm install arbuz-baileys better-sqlite3 sharp

# With VoIP calls
npm install arbuz-baileys baileys-voip node-datachannel
```

## 60-Second Quick Start

```ts
import { createClient, createBot, createLogger } from 'arbuz-baileys';

const client = await createClient({
  sqlitePath: './data/session.sqlite', // or authDir: './auth/bot'
  onQr: (qr) => console.log('Scan QR:', qr),
  socketConfig: { logger: createLogger({ level: 'warn' }) },
});

const bot = createBot(client);

bot.command('ping', async (ctx) => {
  await ctx.reply('pong!');
});

bot.command('ask', async (ctx) => {
  const answer = await ctx.ask('What is your name?');
  await ctx.reply(`Hello, ${answer.message?.conversation ?? 'friend'}!`);
});
```

## Feature Support Matrix

| Feature | Android | iPhone | Web | Notes |
| --- | --- | --- | --- | --- |
| Text, replies, mentions, link previews | ✅ | ✅ | ✅ | Standard messages + `buildContextInfo` |
| Edit, delete, pin, forward, reactions, polls | ✅ | ✅ | ✅ | Includes `getPollVotes()` aggregation |
| Image, video, PTV, audio/PTT, document, albums | ✅ | ✅ | ✅ | Includes `v7.2.2` group album fixes |
| Stickers, EXIF packs, animated & sound stickers | ✅ | ✅ | ✅ | Built-in `arbuz-baileys/stickers` + `v7.2.2` sound stickers |
| View-once (images, videos, voice notes) | ✅ | ✅ | ✅ | Outbound & `downloadIncomingMedia()` |
| Interactive (`quick_reply`, `single_select`, `carousel`, `cta_copy`) | ✅ | ⚠️ | ⚠️ | Use `sendInteractiveWithFallback()` for non-Android clients |
| Group status & group history sharing | ✅ | ✅ | ✅ | Synced from Baileys `v7.2.x` |
| Channels (Newsletters) & Business chat assignments | ✅ | ✅ | ✅ | Synced from Baileys `v7.2.2` |
| 1:1 & Group VoIP calls, call links | ✅ | ✅ | ✅ | Via `baileys-voip` (`arbuz-baileys/calls`) |

## Example Bots

Seven runnable, production-patterned bots live in [`examples/bots/`](examples/bots/README.md):

- `npm run bot:command` — Command router, middleware, cooldowns, owner guard, `ctx.ask()`, polls
- `npm run bot:menu` — Interactive shop/support FSM with buttons, lists, carousels, and `--fallback` mode
- `npm run bot:group` — Group moderator (welcome/bye, anti-invite, `/kick`, `/promote`, `/tagall`, `/status`, LID/PN resolution)
- `npm run bot:sticker` — Sticker Studio (crop/circle/rounded, `/steal` EXIF, `/exif`, sound stickers, albums, view-once save)
- `npm run bot:sqlite` — SQLite auth + auto-migration from `authDir` + `SqliteMessageStore` & `SqliteDirectoryStore`
- `npm run bot:channel` — Channels/Newsletters + Business catalog, agents, and chat assignments
- `npm run bot:voip` — VoIP call auto-responder / player / group calls via `baileys-voip`

## Documentation

Full documentation is in [`docs/README.md`](docs/README.md).

## Security

Never commit `auth/`, `data/`, `*.sqlite`, or `.env` files. `.gitignore` already excludes them, and `createLogger()` redacts Signal keys, `creds`, `noiseKey`, `advSecretKey`, and `routingInfo`.

## License

MIT. See [LICENSE](LICENSE), [LICENSE-BAILEYS](LICENSE-BAILEYS), and [NOTICE](NOTICE).
