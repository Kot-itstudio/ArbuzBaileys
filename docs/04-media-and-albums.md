# Медиа и альбомы

Медиа-билдеры принимают любой `WAMediaUpload` (`Buffer`, `{ url: string | URL }` или `{ stream: Readable }`) и единообразно поддерживают `quoted`, `mentions` и `contextInfo`.

## Изображения, видео и PTV (видеосообщения)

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

## Аудио и голосовые сообщения (PTT)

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

## Документы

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

## Обёртка для просмотра один раз

Передайте `viewOnce: true` напрямую в `buildImage`, `buildVideo` или `buildAudio` либо оберните любое медиа-содержимое с помощью `buildViewOnce()`:

```ts
import { buildImage, buildViewOnce } from 'arbuz-baileys';

await client.send(jid, buildViewOnce(buildImage({ url: './secret.png' })));
```

## Отправка медиа-альбомов

В Baileys `v7.2.2+` включены исправления, гарантирующие, что групповые альбомы отображаются как сгруппированные альбомы, а не как отдельные сообщения. Сначала отправьте заголовок альбома, затем свяжите каждое дочернее изображение/видео с помощью `buildAlbumImage` / `buildAlbumVideo`:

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
