import { buildAudio, buildDocument, buildImage, buildSticker, buildVideo } from '../src/index.js';
import { connect, targetJid } from './shared.js';

const client = await connect();
const to = targetJid(client);

await client.send(
  to,
  buildImage({ url: 'https://placehold.co/600x400.png' }, { caption: 'Image' }),
);
await client.send(to, buildVideo({ url: 'https://example.com/video.mp4' }, { caption: 'Video' }));
await client.send(
  to,
  buildAudio(
    { url: 'https://example.com/voice.ogg' },
    {
      ptt: true,
      mimetype: 'audio/ogg; codecs=opus',
    },
  ),
);
await client.send(
  to,
  buildDocument(Buffer.from('hello'), {
    mimetype: 'text/plain',
    fileName: 'hello.txt',
    caption: 'Document',
  }),
);
await client.send(to, buildSticker({ url: 'https://example.com/sticker.webp' }));

client.close();
