# Client Lifecycle & Reconnect

`createClient()` wraps Baileys' `makeWASocket` with managed authentication, automatic disconnect classification, exponential backoff, per-chat or global send pacing, and safe resource cleanup.

## Connection Lifecycle

```mermaid
stateDiagram-v2
    [*] --> connecting: createClient()
    connecting --> open: connection === 'open'
    open --> reconnecting: transient disconnect / 515 restart
    reconnecting --> connecting: backoff timer fires
    open --> closed: 401 loggedOut / 403 / 411 / 440 / client.close()
    reconnecting --> closed: maxAttempts reached / client.close()
```

Wait for the initial connection before performing queries:

```ts
await client.waitForOpen(60_000);
console.log(client.status); // 'open'
```

## Disconnect Classification & Reconnect Policy

`classifyDisconnect(statusCode)` maps Baileys `DisconnectReason` codes to one of four actions:

| Code | Constant | Action | Behavior |
| --- | --- | --- | --- |
| `401` | `loggedOut` | `stop` | Stops by default. If `reconnect.resetOnLoggedOut: true`, wipes auth and emits `client.auth-reset` + QR. |
| `403` | `forbidden` | `stop` | Account restricted or banned. Stops immediately. |
| `411` | `multideviceMismatch` | `stop` | Multi-device mismatch. Stops immediately. |
| `440` | `connectionReplaced` | `stop` | Another client took over the same session. Stops so you don't fight in a loop. |
| `500` | `badSession` | `reset-auth` | If `resetOnBadSession: true` (default), resets auth and reconnects cleanly. |
| `515` | `restartRequired` | `restart` | Normal post-pairing restart. Reconnects immediately with `attempt = 0`. |
| `408` / `428` / other | `timedOut` / `connectionClosed` | `reconnect` | Exponential backoff (`baseDelayMs * 2^attempt` capped at `maxDelayMs`, ±25% jitter). |

> [!WARNING]
> Leave `resetOnLoggedOut: false` in production unless you intentionally want a logged-out service to wipe credentials and wait for a fresh QR scan.

## Outbound Rate Limiting (`SendQueue`)

Every call to `client.send()`, `client.sendRaw()`, and `client.sendInteractive()` passes through `SendQueue` to reduce burst-spam flags from WhatsApp servers:

```ts
const client = await createClient({
  sqlitePath: './data/bot.sqlite',
  sendQueue: {
    scope: 'per-chat', // 'global' (default) or 'per-chat'
    perMinute: 25,     // sliding window cap
    minGapMs: 800,     // minimum spacing between messages
    jitterMs: 400,     // random extra delay 0..jitterMs
    windowMs: 60_000,
  },
});
```

- **`scope: 'global'`**: enforces `minGapMs` across all chats sequentially.
- **`scope: 'per-chat'`**: runs independent lanes per recipient JID so a busy group doesn't stall private chats, while still tracking the global `perMinute` window.
- Calling `client.close()` automatically clears pending queued tasks so shutdown doesn't hang.

## Presence, Waiting & Broadcast Helpers

### Typing & Recording Indicators

```ts
await client.withTyping(jid, async () => {
  const answer = await generateAiResponse();
  await client.send(jid, { text: answer });
});

await client.withRecording(jid, async () => {
  const voiceBuffer = await synthesizeSpeech();
  await client.send(jid, { audio: voiceBuffer, ptt: true });
});
```

`withTyping` / `withRecording` automatically refreshes presence every 10 seconds while your callback runs and always sends `paused` in `finally`.

### Awaiting the Next Reply (`waitForMessage`)

```ts
await client.send(jid, { text: 'Reply with YES to confirm.' });
const reply = await client.waitForMessage(jid, {
  timeoutMs: 30_000,
  filter: (m) => Boolean(m.message?.conversation || m.message?.extendedTextMessage),
});
```

### Safe Multi-Recipient Broadcast

```ts
const results = await client.broadcast(
  ['15550001111@s.whatsapp.net', '15550002222@s.whatsapp.net'],
  (jid) => ({ text: `Hello ${jid.split('@')[0]}!` }),
  {
    onProgress: (done, total, res) => console.log(`${done}/${total} ${res.jid}: ${res.ok}`),
  },
);
```

## Accessing the Underlying `WASocket`

`client.socket` always returns the active `WASocket` instance. Because reconnects replace the underlying socket, **never cache `client.socket` in a long-lived variable** — always read `client.socket` at call time.

## Graceful Shutdown

Always close the client on `SIGINT`/`SIGTERM` so pending timers, sockets, and SQLite handles close cleanly:

```ts
process.on('SIGINT', () => {
  client.close();
  process.exit(0);
});
```
