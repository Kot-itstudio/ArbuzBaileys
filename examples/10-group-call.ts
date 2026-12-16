import process from 'node:process';
import { VoipClient } from '@paiavaliable/baileys-caller';

const group = process.env.WA_GROUP;
if (!group) throw new Error('set WA_GROUP to a group JID or invite link');

const caller = new VoipClient({
  authDir: process.env.WA_CALLER_AUTH ?? './auth/caller',
  onSignaling: (event) => console.log('signal', event.direction, event.tag),
});

await caller.connect();
const call = await caller.callGroup(group, {
  audioSource: process.env.WA_AUDIO ?? 'silence',
  durationMs: 30_000,
});
call.on('ended', (reason) => console.log('ended', reason));
await call.waitForEnd();
caller.disconnect();
