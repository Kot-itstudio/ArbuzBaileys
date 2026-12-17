# Troubleshooting

Run the built-in environment diagnostics first to inspect Node.js version, optional peer packages, `ffmpeg`, local folders, and (`--online`) live WhatsApp Web version reachability:

```bash
npm run doctor
npm run doctor -- --online
```

## `405` Connection Rejected / Outdated Client Version

**Cause**: WhatsApp rejected the bundled `version` tuple as too old.

**Fix**: Fetch the latest WhatsApp Web revision dynamically:

```ts
import { createClient, fetchLatestBaileysVersion } from 'arbuz-baileys';

const { version } = await fetchLatestBaileysVersion();
const client = await createClient({ sqlitePath: './data/bot.sqlite', socketConfig: { version } });
```

## `Connection Failure` During Noise Handshake

**Causes**:
- Temporary IP rate-limit from WhatsApp after rapid repeated reconnects.
- Firewall, corporate proxy, or ISP blocking `wss://web.whatsapp.com/ws/chat`.
- Corrupt session credentials.

**Fixes**:
1. Wait 15–60 minutes before retrying from the same IP, or test via a different network/proxy (`socketConfig.agent`).
2. Ensure no second process is using the same `sqlitePath` or `authDir`.

## `401 loggedOut` or `440 connectionReplaced`

- `401`: the device was unlinked from WhatsApp on the phone. Re-pair by removing the session (or setting `resetOnLoggedOut: true` if intentional).
- `440`: another socket opened with the same credentials. Stop the duplicate process.

## `Bad MAC` / `Closing session` / Decryption Failures

**Causes**:
- Two processes wrote to the same `authDir` concurrently.
- `shouldSyncHistoryMessage` disabled all sync types, preventing initial LID mappings from arriving.

**Fixes**:
- Migrate from `authDir` to `sqlitePath` (`useSqliteAuthState`).
- Leave `INITIAL_BOOTSTRAP` and `NON_BLOCKING_DATA` enabled in `shouldSyncHistoryMessage`.
- Raise logger level to `'warn'` (`createLogger({ level: 'warn' })`) to silence benign Signal session rotation debug noise.

## Interactive Buttons or Carousels Not Rendering

- Send via `client.sendInteractive(jid, result.content)`, not `client.send()`.
- Remember iOS and WhatsApp Web do not reliably render `nativeFlowMessage` from non-Business API senders. Use `sendInteractiveWithFallback(client, jid, built, { useFallback: true })` or support numbered text replies (`1`, `2`, `3`).
- For carousels, media must be pre-uploaded with `prepareWAMessageMedia()`.

## `ffmpeg` or `sharp` Errors in Sticker Studio

- Animated stickers (GIF/MP4/WebM) require `ffmpeg` on `PATH` or `FFMPEG_PATH=/path/to/ffmpeg`.
- Static images work with either `sharp` (`npm install sharp`) or `ffmpeg`.
- Sound stickers require OGG Opus or MP4/M4A audio at most 1 MB and 30 seconds.

## `better-sqlite3` Module Not Found or Native ABI Mismatch

Install `better-sqlite3` matching your current Node.js major version:

```bash
npm install better-sqlite3
# If upgrading Node.js major version:
npm rebuild better-sqlite3
```
