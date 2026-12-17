import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { createClient, createLogger, createVoipManager } from '../src/index.js';
import { ensureFfmpegOnPath } from './demo-media.js';

function option(argv: string[], name: string): string | undefined {
  const prefix = `--${name}=`;
  return argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

function toPhoneJid(value: string): string {
  if (value.includes('@')) return value;
  const digits = value.replace(/\D/g, '');
  if (!digits) throw new Error(`Invalid --to target: "${value}"`);
  return `${digits}@s.whatsapp.net`;
}

async function main(): Promise<void> {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log('Usage: npm run call -- --to=<phone|jid> [--audio=<file>] [--auth=<dir>]');
    return;
  }

  const toArg = option(process.argv, 'to');
  if (!toArg) {
    throw new Error('Missing --to=<phone|jid>');
  }

  const audioArg = option(process.argv, 'audio');
  if (audioArg) {
    ensureFfmpegOnPath();
    if (!existsSync(resolve(audioArg))) {
      throw new Error(`Audio file not found: ${resolve(audioArg)}`);
    }
  }

  const client = await createClient({
    authDir: option(process.argv, 'auth') ?? './auth/caller',
    onQr: (qr) => console.log('Scan QR:', qr),
    pairing: process.env.WA_PAIR_NUMBER
      ? {
          phoneNumber: process.env.WA_PAIR_NUMBER,
          onCode: (code) => console.log('Pairing code:', code),
        }
      : undefined,
    socketConfig: { logger: createLogger({ level: 'warn' }), markOnlineOnConnect: false },
  });

  await client.waitForOpen(120_000);
  const { manager, voip } = await createVoipManager(client);

  const targetJid = toPhoneJid(toArg);
  const call = await manager.place(targetJid);
  call.on('stateChange', (from, to) => console.log('[call]', from.status, '->', to.status));

  await voip.entersState(call, voip.CallStatus.Active, 45_000);
  if (audioArg) {
    const player = voip.createAudioPlayer();
    call.subscribe(player);
    player.play(voip.createAudioResource(resolve(audioArg)));
  }

  await voip.entersState(call, voip.CallStatus.Ended, 120_000);
  client.close();
}

main().catch((err: unknown) => {
  console.error('CALL FAIL:', err);
  process.exit(1);
});
