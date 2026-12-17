# Getting Started

This guide covers installing `arbuz-baileys`, choosing an authentication storage backend, and pairing your first WhatsApp account via QR code or 8-digit pairing code.

## System Requirements

- **Node.js** `^22.12.0`, `^24.0.0`, or `>=26.0.0` (native ESM).
- **Optional runtime tools**:
  - `ffmpeg` on `PATH` (or via `FFMPEG_PATH`) for animated/video sticker conversion and VoIP audio transcoding.
  - `better-sqlite3` for SQLite-backed session and message storage.
  - `sharp` for fast in-process static sticker conversion and thumbnail generation.
  - `baileys-voip` + `node-datachannel` for voice and video calls.

## Installation

```bash
npm install arbuz-baileys
```

Install optional peer dependencies only for the features you enable:

```bash
# Recommended for production bots (SQLite auth + fast image stickers)
npm install arbuz-baileys better-sqlite3 sharp

# Optional VoIP calls
npm install arbuz-baileys baileys-voip node-datachannel
```

## Choosing an Auth Backend

Every connected WhatsApp device maintains Signal protocol keys and session credentials. **Never share one auth store across two running processes** — concurrent Noise/Signal key mutations will desynchronize the session and trigger `badSession` or `Bad MAC` errors.

| Backend | Option | Best For |
| --- | --- | --- |
| Multi-file JSON | `authDir: './auth/bot'` | Quick local experiments, zero native deps |
| SQLite (WAL + `BEGIN IMMEDIATE`) | `sqlitePath: './data/bot.sqlite'` | Production bots, atomic key updates, fast startup |
| Custom adapter | `auth: { state, saveCreds, reset?, close? }` | Redis, PostgreSQL, or encrypted external vaults |

### Example: SQLite Auth (Recommended)

```ts
import { createClient, createLogger } from 'arbuz-baileys';

const client = await createClient({
  sqlitePath: './data/bot.sqlite',
  onQr: (qr) => console.log('Scan QR:', qr),
  socketConfig: {
    logger: createLogger({ level: 'warn' }),
    markOnlineOnConnect: false,
  },
});

await client.waitForOpen();
console.log('Connected as', client.socket.user?.id);
```

### Example: 8-Digit Pairing Code

Instead of scanning a QR code, you can request a phone-number pairing code:

```ts
import { createClient, createLogger } from 'arbuz-baileys';

const client = await createClient({
  sqlitePath: './data/bot.sqlite',
  pairing: {
    phoneNumber: '+1 (555) 123-4567', // non-digits are stripped automatically
    onCode: (code) => console.log(`Enter code in WhatsApp: ${code.slice(0, 4)}-${code.slice(4)}`),
    onError: (err) => console.error('Pairing error:', err),
  },
  socketConfig: { logger: createLogger({ level: 'warn' }) },
});
```

On the phone: open **WhatsApp → Linked Devices → Link a Device → Link with phone number instead** and enter the 8-character code.

## Migrating an Existing `authDir` to SQLite

If you already have a paired multi-file session in `./auth/bot`, use Baileys' `migrateAuthState` (re-exported by `arbuz-baileys`) to copy credentials and Signal keys into SQLite without re-scanning:

```ts
import { migrateAuthState, useMultiFileAuthState, useSqliteAuthState } from 'arbuz-baileys';

const legacy = await useMultiFileAuthState('./auth/bot');
const sqlite = await useSqliteAuthState({ dbPath: './data/bot.sqlite' });

const result = await migrateAuthState({ from: legacy.state, to: sqlite.state });
await sqlite.saveCreds();
sqlite.close();

console.log('Migrated:', result.counts, 'Verified:', result.verified);
```

## Pinning or Fetching the WhatsApp Web Version

WhatsApp periodically rejects outdated client revisions with HTTP/stream error `405`. If you hit `405`, fetch the live revision at startup:

```ts
import { createClient, fetchLatestBaileysVersion } from 'arbuz-baileys';

const { version } = await fetchLatestBaileysVersion();
const client = await createClient({
  sqlitePath: './data/bot.sqlite',
  socketConfig: { version },
});
```

## Next Steps

- [02-client-and-lifecycle.md](02-client-and-lifecycle.md) — Reconnect policies, `SendQueue`, and client helpers
- [11-building-bots.md](11-building-bots.md) — Building structured bots with `createBot()`
