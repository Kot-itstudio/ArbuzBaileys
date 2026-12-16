import { writeFile } from 'node:fs/promises';
import {
  bindDirectoryStore,
  bindMessageStore,
  createDirectoryStore,
  createMessageStore,
  downloadIncomingMedia,
  getIncomingMediaInfo,
  getMessageText,
} from '../src/index.js';
import { connect } from './shared.js';

const client = await connect();
const messages = createMessageStore();
const directory = createDirectoryStore();

bindMessageStore(client, messages);
bindDirectoryStore(client, directory);

const off = client.on('messages.upsert', async ({ messages: incoming, type }) => {
  if (type !== 'notify') return;
  for (const message of incoming) {
    console.log('text', getMessageText(message));
    console.log('chat', message.key.remoteJid, directory.title(message.key.remoteJid ?? ''));
    const media = getIncomingMediaInfo(message);
    if (!media) continue;
    const buffer = await downloadIncomingMedia(message, { client });
    await writeFile(`./data/${message.key.id}.bin`, buffer);
    console.log('saved media', media.kind, media.mimetype);
  }
});

process.on('SIGINT', () => {
  off();
  client.close();
  process.exit(0);
});
