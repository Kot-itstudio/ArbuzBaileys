import process from 'node:process';
import { createClient, createLogger } from '../src/index.js';

const client = await createClient({
  authDir: process.env.WA_AUTH_DIR ?? './auth/example',
  onQr: (qr) => console.log('Scan this QR in WhatsApp:', qr),
  reconnect: { maxAttempts: 10, resetOnBadSession: true },
  sendQueue: { perMinute: 20, minGapMs: 1200 },
  socketConfig: { logger: createLogger({ level: 'warn' }), markOnlineOnConnect: false },
});

client.on('client.status', (event) => console.log('status', event));
client.on('connection.update', (event) => console.log('connection', event.connection));
client.on('client.auth-reset', ({ authDir }) => console.log('auth reset', authDir));

await new Promise<void>((resolve) => {
  const off = client.on('client.status', (event) => {
    if (event.status !== 'open') return;
    off();
    console.log('ready as', client.socket.user?.id);
    resolve();
  });
});

process.on('SIGINT', () => {
  client.close();
  process.exit(0);
});
