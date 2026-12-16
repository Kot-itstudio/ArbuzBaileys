import { prepareWAMessageMedia } from '../src/index.js';
import { buildCarousel, buildCtaUrl, buildListMenu, buildQuickReplies } from '../src/index.js';
import { connect, targetJid } from './shared.js';

const client = await connect();
const to = targetJid(client);

const replies = buildQuickReplies('Choose an action', [
  { id: 'yes', text: 'Yes' },
  { id: 'no', text: 'No' },
]);
await client.sendInteractive(to, replies.content);

const menu = buildListMenu('Menu', 'Pick a section', 'Open', [
  { title: 'Account', rows: [{ id: 'profile', title: 'Profile' }] },
  { title: 'Support', rows: [{ id: 'help', title: 'Help', description: 'FAQ and contact' }] },
]);
await client.sendInteractive(to, menu.content);

const link = buildCtaUrl('Read more', 'https://example.com', 'Open site');
await client.sendInteractive(to, link.content);

const uploaded = await prepareWAMessageMedia(
  { image: { url: 'https://placehold.co/600x400.png' } },
  { upload: client.socket.waUploadToServer },
);
const carousel = buildCarousel(
  [
    {
      text: 'First card',
      header: { title: 'Card 1', imageMessage: uploaded.imageMessage ?? undefined },
      buttons: [{ id: 'first', text: 'Select first' }],
    },
    {
      text: 'Second card',
      ctaUrl: { url: 'https://example.com', displayText: 'Open' },
    },
  ],
  'Carousel',
);
await client.sendInteractive(to, carousel.content);

client.close();
