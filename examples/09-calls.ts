import { createClient } from '../src/index.js';
import { authDir } from './shared.js';

const client = await createClient({
  authDir,
  calls: { autoReject: true },
});

client.on('call', (calls) => {
  for (const call of calls) {
    console.log('call', call.id, call.from, call.status);
  }
});

client.on('client.status', (event) => console.log('status', event.status));
