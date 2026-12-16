import {
  EPHEMERAL,
  buildDisappearingInChat,
  buildPoll,
  buildReaction,
  buildViewOnce,
} from '../src/index.js';
import { connect, targetJid } from './shared.js';

const client = await connect();
const to = targetJid(client);

await client.send(to, buildPoll('Lunch?', ['Pizza', 'Sushi', 'Salad'], 1));
await client.send(to, buildDisappearingInChat(EPHEMERAL.HOURS_24));
await client.send(to, buildViewOnce({ image: { url: 'https://placehold.co/600x400.png' } }));

const sent = await client.send(to, { text: 'React to me' });
if (sent) await client.send(to, buildReaction('👍', sent.key));

client.close();
