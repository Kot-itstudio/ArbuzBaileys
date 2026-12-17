# Media & Albums

Media builders accept any `WAMediaUpload` (`Buffer`, `{ url: string | URL }`, or `{ stream: Readable }`) and support `quoted`, `mentions`, and `contextInfo` uniformly.

## Images, Videos & PTV (Video Notes)

```ts
import { buildImage, buildVideo } from 'arbuz-baileys';

// Image with caption and reply quote
await client.send(
  jid,
  buildImage(
    { url: 'https://example.com/photo.jpg' },
    {
      caption: 'Snapshot',
      quoted: incomingMessage,
      userJid: client.socket.user?.id,
    },
  ),
);

// Looping GIF
await client.send(
  jid,
  buildVideo({ url: './clip.mp4' }, { gifPlayback: true, caption: 'Loop' }),
);

// Circular Video Note (PTV)
await client.send(jid, buildVideo({ url: './note.mp4' }, { ptv: true }));
```

## Audio & Voice Notes (PTT)

```ts
import { buildAudio } from 'arbuz-baileys';

// Voice note (OGG/Opus recommended for native waveform playback)
await client.send(
  jid,
  buildAudio(
    { url: './voice.ogg' },
    {
      ptt: true,
      seconds: 12,
      mimetype: 'audio/ogg; codecs=opus',
    },
  ),
);

// View-once voice note
await client.send(
  jid,
  buildAudio({ url: './secret.ogg' }, { ptt: true, viewOnce: true }),
);
```

## Documents

```ts
import { buildDocument } from 'arbuz-baileys';

await client.send(
  jid,
  buildDocument(Buffer.from('Hello world'), {
    mimetype: 'text/plain',
    fileName: 'readme.txt',
    caption: 'Attached file',
    quoted: incomingMessage,
  }),
);
```

## View-Once Wrapper

Pass `viewOnce: true` directly to `buildImage`, `buildVideo`, or `buildAudio`, or wrap any media content with `buildViewOnce()`:

```ts
import { buildImage, buildViewOnce } from 'arbuz-baileys';

await client.send(jid, buildViewOnce(buildImage({ url: './secret.png' })));
```

## Sending Media Albums

Baileys `v7.2.2+` includes fixes ensuring group albums render as grouped albums rather than separate messages. Send the album header first, then associate each child image/video with `buildAlbumImage` / `buildAlbumVideo`:

```ts
import { buildAlbum, buildAlbumImage, buildAlbumVideo } from 'arbuz-baileys';

const parent = await client.send(
  jid,
  buildAlbum({ expectedImageCount: 1, expectedVideoCount: 1 }),
);

if (parent) {
  await client.send(
    jid,
    buildAlbumImage({ url: './photo1.jpg' }, parent, { caption: 'Photo 1' }),
  );
  await client.send(
    jid,
    buildAlbumVideo({ url: './clip.mp4' }, parent, { caption: 'Clip 2' }),
  );
}
```
