# Changelog

## 0.2.0

### Core & Protocol
- Synced upstream Baileys core from `v7.0.0-rc14` to **`v7.2.3`** (including `v7.0.2` and `v7.2.2` security fixes).
- Adopted `baileys-core`, `protococktail`, and `libsignal@^7`; removed stale vendored `WAProto/` and `whatsapp-rust-bridge`.
- Added `useSqliteAuthState` and `migrateAuthState` support, sound stickers, group status/history helpers, Business agents & chat assignment events (`agent.update`, `chat-assignment.update`), and `requestWaWebVersion`.

### Client, Stores & Builders
- `createClient`: added `sqlitePath` and custom `AuthenticationState` support, safe idempotent `close()`, listener cleanup on reconnect, `status`, `stats()`, `waitForOpen()`, `withTyping()`, `withRecording()`, `waitForMessage()` (with `sender` filter), `broadcast()`, and `reply`/`react`/`edit`/`deleteMessage` shortcuts.
- `SendQueue`: added `scope: 'per-chat' | 'global'`, `pendingCount`, `stats()`, and `clear()` on shutdown.
- `FileMessageStore`: fixed `Uint8Array` round-trip serialization (PR #1) and shared binary codec.
- Added `createSqliteMessageStore`, `createSqliteDirectoryStore`, `createSqliteSessionStore` (with TTL), `createSqliteStores` (single-connection bundle), and auto-creation of missing parent directories for SQLite paths.
- Added `src/client/jid.ts` (`extractPhone`, `isSameUser`, `toPhoneJid`, `toLidJid`, `resolveJid`, `getSenderJid`).
- Expanded `src/messages/` with `quoted` support across media builders, `buildAlbum`/`buildAlbumImage`/`buildAlbumVideo`, `buildEdit`, `buildDelete`, `buildPin`/`buildUnpin`, `buildForward`, `buildLocation`, `buildContact`/`buildContacts`, `buildEvent`, `buildGroupStatus`, `buildCopyCode`, `buildCallButton`, `buildLocationRequest`, `buildButtons`, `getPollVotes`, `getPollCreationInfo`, `getQuotedMessage`, `saveIncomingMedia`, `isPtv` media detection, edited-message text extraction, and `getInteractiveResponse`.
- Removed hardcoded personal URLs/numbers from `src/messages/rich.ts`, `scripts/live-smoke.ts`, and `scripts/live-group-commands.ts`.

### Modular Features & VoIP
- Added built-in **Sticker Studio** (`arbuz-baileys/stickers`): `Sticker`, `Sticker.fromMessage()`, `StickerTypes`, pure-TS WebP RIFF/EXIF injector (`injectStickerExif`, `readStickerExif`), `stealSticker` (with optional `convert: true`), animated & sound stickers, and pure-JS PGM alpha masks for `ffmpeg` `circle`/`rounded` stickers.
- Added `GroupManager` (`arbuz-baileys/groups`), `ChannelManager` (`arbuz-baileys/channels`), `BusinessManager` (`arbuz-baileys/business`), and modular `createBot` / `createRouter` + middleware + guards (`cooldown`, `rateLimit`, `onlyGroup`, `onlyPrivate`, `onlyOwner`, `onlyAdmin`, `onlyBotAdmin`) + `askText`/`askChoice` + auto `/help` + FSM sessions (`arbuz-baileys/bot`).
- Migrated VoIP from patched `@paiavaliable/baileys-caller` + `packages/baileys-compat` shim to official `baileys-voip` (`arbuz-baileys/calls`).

### Examples, Diagnostics & Documentation
- Added 7 runnable example bots under `examples/bots/` and `npm run doctor` environment diagnostic CLI.
- Rewrote documentation in English under `docs/` and added TypeDoc configuration (`npm run build:docs`).

## 0.1.0

- Initial release based on Baileys `7.0.0-rc14`.
