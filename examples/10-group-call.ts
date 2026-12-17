import process from 'node:process';
import { createClient, createGroupManager, createLogger, createVoipManager } from '../src/index.js';

const group = process.env.WA_GROUP;
if (!group) throw new Error('Set WA_GROUP to a group JID or invite link');

const client = await createClient({
  authDir: process.env.WA_CALLER_AUTH ?? './auth/caller',
  onQr: (qr) => console.log('QR:', qr),
  socketConfig: { logger: createLogger({ level: 'warn' }), markOnlineOnConnect: false },
});

await client.waitForOpen(120_000);
const groups = createGroupManager(client);
const groupJid = group.endsWith('@g.us') ? group : (await groups.getInviteInfo(group)).id;

const { manager, voip } = await createVoipManager(client);
const call = await manager.placeGroupCall(groupJid);

call.on('participantJoin', (participant) => console.log('joined:', participant.jid));
call.on('participantLeave', (participant) => console.log('left:', participant.jid));
await voip.entersState(call, voip.CallStatus.Active, 60_000);

if (process.env.WA_AUDIO) {
  const player = voip.createAudioPlayer();
  call.subscribe(player);
  player.play(voip.createAudioResource(process.env.WA_AUDIO));
}

await voip.entersState(call, voip.CallStatus.Ended, 60_000);
groups.dispose();
client.close();
