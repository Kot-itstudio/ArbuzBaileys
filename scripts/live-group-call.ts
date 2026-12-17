import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { createClient, createGroupManager, createLogger, createVoipManager } from '../src/index.js';
import { ensureFfmpegOnPath } from './demo-media.js';

function option(argv: string[], name: string): string | undefined {
  const prefix = `--${name}=`;
  return argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

async function main(): Promise<void> {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(
      'Usage: npm run groupcall -- --group=<jid|invite-link> [--audio=<file>] [--auth=<dir>]',
    );
    return;
  }

  const groupArg = option(process.argv, 'group');
  if (!groupArg) {
    throw new Error('Missing --group=<jid|invite-link>');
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
    socketConfig: { logger: createLogger({ level: 'warn' }), markOnlineOnConnect: false },
  });

  await client.waitForOpen(120_000);
  const groups = createGroupManager(client);
  const groupJid = groupArg.endsWith('@g.us')
    ? groupArg
    : (await groups.getInviteInfo(groupArg)).id;

  const { manager, voip } = await createVoipManager(client);
  const call = await manager.placeGroupCall(groupJid);

  call.on('participantJoin', (p) => console.log('+', p.jid));
  call.on('participantLeave', (p) => console.log('-', p.jid));
  call.on('stateChange', (from, to) => console.log('[groupcall]', from.status, '->', to.status));

  await voip.entersState(call, voip.CallStatus.Active, 60_000);
  if (audioArg) {
    const player = voip.createAudioPlayer();
    call.subscribe(player);
    player.play(voip.createAudioResource(resolve(audioArg)));
  }

  await voip.entersState(call, voip.CallStatus.Ended, 180_000);
  groups.dispose();
  client.close();
}

main().catch((err: unknown) => {
  console.error('GROUP CALL FAIL:', err);
  process.exit(1);
});
