# Production & Security Checklist

Running WhatsApp automation reliably in production requires protecting session keys, avoiding burst bans, and handling restarts cleanly.

## 1. Session & Storage Hygiene

- **Use `sqlitePath` (`useSqliteAuthState`) instead of `authDir`**: SQLite runs in WAL mode with `BEGIN IMMEDIATE` transactions, preventing torn JSON writes and `SQLITE_BUSY` races under concurrent Signal updates.
- **One active process per session**: running two instances against the same credentials causes `connectionReplaced` (`440`) or `badSession` (`500`).
- **Back up your SQLite database**: schedule periodic `.backup` copies while preserving WAL integrity.
- **Keep `resetOnLoggedOut: false`** in production so a revoked device (`401`) alerts your monitoring instead of silently deleting keys.

## 2. Anti-Ban Pacing & History Sync

- Keep `sendQueue` enabled (`scope: 'per-chat'`, `minGapMs >= 800`, `perMinute <= 30`) when running automated responders.
- Avoid unsolicited mass broadcasts to cold phone numbers; use `client.broadcast()` only for opted-in recipients.
- Do **not** disable all history sync in `shouldSyncHistoryMessage`: WhatsApp delivers initial LID mappings via `INITIAL_BOOTSTRAP` / `NON_BLOCKING_DATA`. Set `syncFullHistory: false` instead to skip heavy older history while retaining LID mappings.

## 3. Proxies (`agent` & `fetchAgent`)

Route WebSocket traffic and media uploads/downloads through a proxy via `socketConfig`:

```ts
import { HttpsProxyAgent } from 'https-proxy-agent';
import { createClient } from 'arbuz-baileys';

const proxy = new HttpsProxyAgent(process.env.HTTPS_PROXY!);

const client = await createClient({
  sqlitePath: './data/bot.sqlite',
  socketConfig: {
    agent: proxy,
    fetchAgent: proxy,
  },
});
```

## 4. Secret Redaction in Logs

Always pass `createLogger()` to `socketConfig.logger`. It automatically redacts `creds`, `keys`, `noiseKey`, `pairingEphemeralKeyPair`, `signedIdentityKey`, `signedPreKey`, `advSecretKey`, `routingInfo`, and `backupToken`.

## 5. Graceful Shutdown (Docker / PM2 / systemd)

Trap `SIGINT` and `SIGTERM`, stop your bot router, flush/close stores, and call `client.close()` before `process.exit(0)`:

```ts
process.on('SIGTERM', () => {
  bot.stop();
  messages.close();
  client.close();
  process.exit(0);
});
```
