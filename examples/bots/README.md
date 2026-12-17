# Example Bots

Runnable, production-patterned WhatsApp bots built with `ArbuzBaileys`.

## Prerequisites

1. Build or run from the repository root with `tsx` (no separate build step required when using `npm run bot:*`).
2. Copy `examples/.env.example` or export environment variables as needed:
   - `WA_PAIR_NUMBER` to pair with an 8-digit code instead of QR.
   - `WA_OWNERS` for owner-only commands.
   - `WA_AUDIO` for sound stickers (`04-media-sticker-bot`) and call audio playback (`07-voip-responder-bot`).
3. Optional system tools:
   - `ffmpeg` on `PATH` (or `FFMPEG_PATH`) for animated/video stickers and VoIP audio transcoding.
   - `node-datachannel` (`npm install node-datachannel`) if you run `07-voip-responder-bot` in Node.js.

## Bot Suite

| Script | Folder | Highlights |
| --- | --- | --- |
| `npm run bot:command` | `01-command-bot` | QR/pairing auth, `createBot` router, middleware, `cooldown`, `onlyOwner`, `ctx.ask()`, polls |
| `npm run bot:menu` | `02-interactive-menu-bot` | Multi-step FSM sessions, quick replies, list menus, carousels, promo copy button, `--fallback` mode |
| `npm run bot:group` | `03-group-moderator-bot` | Welcome/goodbye events, anti-invite filter, `/kick`, `/promote`, `/demote`, `/tagall`, `/status`, LID/PN resolution |
| `npm run bot:sticker` | `04-media-sticker-bot` | Built-in `Sticker` studio (`full`/`crop`/`circle`/`rounded`), EXIF `/steal` & `/exif`, sound stickers, albums, view-once save |
| `npm run bot:sqlite` | `05-sqlite-persistent-bot` | `useSqliteAuthState`, `migrateAuthState`, `SqliteMessageStore`, `SqliteDirectoryStore`, `/history`, `/search` |
| `npm run bot:channel` | `06-channel-business-bot` | WhatsApp Channels/Newsletters, Business catalog, Business agents & chat assignment (`agent.update`, `chat-assignment.update`) |
| `npm run bot:voip` | `07-voip-responder-bot` | `baileys-voip` auto-reject (`--mode=reject`) or auto-answer (`--mode=answer`), `/call`, `/groupcall`, `/calllink` |
