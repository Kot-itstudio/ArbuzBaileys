import { buildHtml, buildRichMenu } from '../src/index.js';
import { connect, targetJid } from './shared.js';

const client = await connect();
const to = targetJid(client);

const menu = buildRichMenu({
  header: { title: 'Main menu', image: { url: 'https://placehold.co/640x320.png' } },
  body: { title: 'Choose', buttons: ['Profile', 'Settings', 'Help'], toast: 'Opening...' },
  footer: { text: 'Website', url: 'https://example.com' },
});
await client.sendRaw(to, menu);

const carousel = buildRichMenu({
  body: {
    carousel: true,
    cards: [
      { title: 'One', buttons: ['A', 'B'], toast: 'One' },
      { title: 'Two', buttons: ['C', 'D'], toast: 'Two' },
    ],
  },
});
await client.sendRaw(to, carousel);

const html = buildHtml('<h1>ArbuzBaileys</h1><p>HTML UI</p>');
await client.sendRaw(to, html);

client.close();
