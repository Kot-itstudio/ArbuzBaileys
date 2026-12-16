# Медиа

Источником может быть `Buffer`, путь, URL или поток — всё, что принимает `WAMediaUpload` из Baileys.

```ts
import { buildImage, buildVideo, buildAudio, buildSticker, buildDocument } from 'arbuz-baileys';
```

## Изображение

```ts
client.send(
  jid,
  buildImage(
    { url: 'https://example.com/a.png' },
    {
      caption: 'Подпись',
      width: 600,
      height: 400,
      mentions: [jid],
      viewOnce: true,
    },
  ),
);
```

Опции: `caption`, `jpegThumbnail` (base64 JPEG), `width`, `height`, `mentions`, `contextInfo`, `viewOnce`.

## Видео

```ts
client.send(jid, buildVideo({ url }, { caption: 'Видео', gifPlayback: false }));
```

- `gifPlayback: true` — крутить как GIF.
- `ptv: true` — видео-заметка (круглый пузырь).
- `viewOnce: true` — одноразовое.

## Аудио и голосовые

```ts
client.send(
  jid,
  buildAudio(
    { url },
    {
      ptt: true,
      seconds: 12,
      mimetype: 'audio/ogg; codecs=opus',
    },
  ),
);
```

Для голосового сообщения (`ptt`) лучше OGG/Opus. `seconds` помогает клиенту показать длительность. Пустой Buffer запрещён.

## Стикер

```ts
client.send(jid, buildSticker({ url }, { width: 512, height: 512, isAnimated: false }));
```

Нужен WebP. Для анимированного — `isAnimated: true`.

## Документ

```ts
client.send(
  jid,
  buildDocument(Buffer.from('hello'), {
    mimetype: 'text/plain',
    fileName: 'hello.txt',
    caption: 'Файл',
  }),
);
```

`mimetype` обязателен.

## Ограничения

- Размеры и кодеки проверяет WhatsApp, не библиотека.
- Билдеры синхронные: загрузка и подготовка медиа происходят внутри `sendMessage`.
- Для карусели медиа нужно загрузить заранее через `prepareWAMessageMedia` — см. [interactive](06-interactive.md).
- `buildViewOnce()` принимает только медиа-контент. Для произвольного proto используйте `wrapInViewOnce()`.

## Пример

`examples/03-media.ts`.
