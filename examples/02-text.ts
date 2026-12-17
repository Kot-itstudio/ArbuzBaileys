import { buildLinkPreview, buildMentions, buildReply, buildText } from '../src/index.js';
import { connect, targetJid } from './shared.js';

const client = await connect();
const to = targetJid(client);

await client.send(to, buildText('Plain text'));
await client.send(to, buildText('Text with a mention', { mentions: [to] }));
await client.send(
  to,
  buildLinkPreview(
    'Docs: https://github.com/Kot-itstudio/ArbuzBaileys',
    'https://github.com/Kot-itstudio/ArbuzBaileys',
    'ArbuzBaileys',
    'Typed Baileys toolkit',
  ),
);

const sent = await client.send(to, buildText('Reply to this message'));
if (sent) {
  await client.send(to, buildReply('This is a reply', sent, { userJid: client.socket.user?.id }));
}

const participant = to;
await client.send(to, buildMentions(`Hello @${participant.split('@')[0]}`, [participant]));

client.close();
