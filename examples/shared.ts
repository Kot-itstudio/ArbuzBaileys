import process from 'node:process';
import { createClient, createLogger } from '../src/index.js';
import type { ArbClient } from '../src/index.js';

export const authDir = process.env.WA_AUTH_DIR ?? './auth/example';

export async function connect(): Promise<ArbClient> {
  const client = await createClient({
    authDir,
    onQr: (qr) => {
      console.log('QR:', qr);
    },
    reconnect: { resetOnLoggedOut: true },
    socketConfig: { logger: createLogger({ level: 'warn' }), markOnlineOnConnect: false },
  });
  await waitForOpen(client);
  return client;
}

export function waitForOpen(client: ArbClient): Promise<void> {
  return new Promise((resolve, reject) => {
    const off = client.on('client.status', (event) => {
      if (event.status === 'open') {
        off();
        resolve();
      }
      if (event.status === 'closed') {
        off();
        reject(new Error(`client closed (${event.reason ?? 'unknown'})`));
      }
    });
  });
}

export function targetJid(client: ArbClient): string {
  const target = process.env.WA_TO ?? client.socket.user?.id;
  if (!target) throw new Error('set WA_TO or wait for login');
  return target;
}
