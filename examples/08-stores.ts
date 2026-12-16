import {
  bindDirectoryStore,
  bindMessageStore,
  createDirectoryStore,
  createFileMessageStore,
} from '../src/index.js';
import { connect } from './shared.js';

const client = await connect();
const messages = await createFileMessageStore({ dir: './data', file: 'messages.jsonl' });
const directory = createDirectoryStore({ maxContacts: 5000, maxChats: 1000 });

bindMessageStore(client, messages);
bindDirectoryStore(client, directory);

console.log('store', messages.path);
console.log(
  'chats',
  directory.chats({ limit: 10 }).map((chat) => chat.name ?? chat.id),
);
console.log('messages', messages.stats());

process.on('SIGINT', async () => {
  await messages.flush();
  client.close();
  process.exit(0);
});
