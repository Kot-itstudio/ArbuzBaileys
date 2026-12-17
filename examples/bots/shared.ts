import { createRequire } from 'node:module';
import process from 'node:process';
import { createClient, createLogger } from '../../src/index.js';
import type { ArbClient, CreateClientOptions } from '../../src/index.js';

const require = createRequire(import.meta.url);
const qrcodeTerminal = require('qrcode-terminal') as {
  generate(qr: string, opts?: { small?: boolean }): void;
};

export interface StartBotClientOptions {
  authDir?: string;
  sqlitePath?: string;
  calls?: CreateClientOptions['calls'];
  sendQueue?: CreateClientOptions['sendQueue'];
}

export async function startBotClient(opts: StartBotClientOptions = {}): Promise<ArbClient> {
  const pairNumber = process.env.WA_PAIR_NUMBER;
  const authConfig = opts.sqlitePath
    ? { sqlitePath: opts.sqlitePath }
    : { authDir: opts.authDir ?? process.env.WA_AUTH_DIR ?? './auth/bot' };

  const client = await createClient({
    ...authConfig,
    onQr: (qr) => {
      console.log('\nScan this QR code in WhatsApp -> Linked Devices:');
      qrcodeTerminal.generate(qr, { small: true });
    },
    pairing: pairNumber
      ? {
          phoneNumber: pairNumber,
          onCode: (code) => {
            const formatted = `${code.slice(0, 4)}-${code.slice(4)}`;
            console.log(`\nPairing code: ${formatted}`);
          },
          onError: (err) => console.error('[pairing] error:', err),
        }
      : undefined,
    calls: opts.calls,
    sendQueue: opts.sendQueue ?? { scope: 'per-chat', minGapMs: 800, jitterMs: 400, perMinute: 30 },
    reconnect: { resetOnBadSession: true, resetOnLoggedOut: false },
    socketConfig: {
      logger: createLogger({ level: 'warn' }),
      markOnlineOnConnect: false,
      syncFullHistory: false,
    },
  });

  client.on('client.status', (ev) => {
    if (ev.status === 'open') {
      console.log(`[bot] connected as ${client.socket.user?.id ?? 'unknown'}`);
    } else if (ev.status === 'reconnecting') {
      console.log(`[bot] reconnecting (attempt=${ev.attempt ?? 0}, delay=${ev.delayMs ?? 0}ms)`);
    } else if (ev.status === 'closed') {
      console.log(`[bot] closed (reason=${ev.reason ?? 'manual'})`);
    }
  });

  await client.waitForOpen(120_000);
  return client;
}

export function attachGracefulShutdown(onStop: () => Promise<void> | void): void {
  let shuttingDown = false;
  const handler = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[bot] received ${signal}, shutting down...`);
    try {
      await onStop();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', () => void handler('SIGINT'));
  process.on('SIGTERM', () => void handler('SIGTERM'));
}

export function parseOwnersEnv(): string[] {
  return (process.env.WA_OWNERS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
