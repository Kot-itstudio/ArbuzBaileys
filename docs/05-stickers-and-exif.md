# Стикеры и EXIF Studio

`arbuz-baileys/stickers` включает встроенный Sticker Studio, вдохновлённый `wa-sticker-formatter`, переписанный на строгом TypeScript с **нулевыми внешними бинарными зависимостями для EXIF** и полной поддержкой **звуковых стикеров**, появившихся в Baileys `v7.2.2`.

Его можно импортировать из корневого пакета `'arbuz-baileys'` или отдельно через `'arbuz-baileys/stickers'`.

## Создание статических и обрезанных стикеров

Установите `sharp` (или обеспечьте наличие `ffmpeg` в `PATH`) для автоматического изменения размера и преобразования формата в WebP `512x512`:

```ts
import { Sticker, StickerTypes } from 'arbuz-baileys/stickers';

const sticker = new Sticker('./avatar.png', {
  pack: 'My Pack',
  author: 'ArbuzBot',
  categories: ['🍉', '✨'],
  type: StickerTypes.CIRCLE, // 'full' | 'crop' | 'circle' | 'rounded'
  quality: 80,
});

await client.send(jid, await sticker.toMessage({ quoted: incomingMessage }));
```

### Режимы обрезки

| Режим | Константа | Поведение |
| --- | --- | --- |
| `'full'` | `StickerTypes.FULL` | Сохраняет пропорции, дополняет прозрачным фоном (`contain`) |
| `'crop'` | `StickerTypes.CROPPED` | Обрезает по центру, чтобы заполнить `512x512` (`cover`) |
| `'circle'` | `StickerTypes.CIRCLE` | Обрезает и применяет круглую альфа-маску (работает и с `sharp`, и с `ffmpeg`, включая анимированные GIF/видео-стикеры) |
| `'rounded'` | `StickerTypes.ROUNDED` | Дополняет/вписывает и применяет скруглённые углы (работает и с `sharp`, и с `ffmpeg`) |

## Создание из входящих сообщений (`Sticker.fromMessage`)

Превратите любое входящее или цитируемое фото, GIF, видео или стикер в настроенный `Sticker` одним вызовом:

```ts
const sticker = await Sticker.fromMessage(ctx.targetMessage, {
  client,
  pack: 'Arbuz Studio',
  author: 'Bot',
  type: StickerTypes.CIRCLE,
});
await ctx.send(await sticker.toMessage({ quoted: ctx.message }));
```

## Анимированные стикеры (GIF / MP4 / WebM)

Для анимированных стикеров требуется `ffmpeg` в `PATH` (или переменная `FFMPEG_PATH`):

```ts
const animated = new Sticker('./funny.mp4', {
  pack: 'Animated Pack',
  author: 'ArbuzBot',
  animated: true,
  fps: 15,
  maxDurationSec: 8,
  quality: 70,
});

await client.send(jid, await animated.toMessage());
```

## Звуковые стикеры (Baileys v7.2.2+)

Прикрепите аудиофайл OGG Opus или MP4/M4A (не более **1 МБ** и **30 секунд**), чтобы создать звуковой стикер WhatsApp:

```ts
const soundSticker = new Sticker('./image.png', {
  pack: 'Sound Pack',
  author: 'ArbuzBot',
  sound: { url: './effect.ogg' },
});

await client.send(jid, await soundSticker.toMessage());
```

> [!NOTE]
> WhatsApp автоматически удаляет звук из стикеров, отправляемых в каналы/рассылки, в статусы и в чаты с ботами/Meta AI (`canCarryStickerSound`).

## Кража и чтение EXIF-метаданных

Используйте `stealSticker()`, чтобы скачать входящий стикер и перезаписать его EXIF-метаданные pack/author одним вызовом, или работайте с `injectStickerExif()` / `readStickerExif()` напрямую с буферами WebP:

```ts
import { readStickerExif, stealSticker } from 'arbuz-baileys/stickers';
import { downloadIncomingMedia } from 'arbuz-baileys';

// Re-tag an incoming sticker (pass convert: true to also convert images/GIFs)
const updatedWebp = await stealSticker(incomingMessage, {
  pack: 'Custom Pack',
  author: 'Me',
  categories: ['🔥'],
  client,
  convert: true,
});
await client.send(jid, { sticker: updatedWebp });

// Read metadata from any WebP buffer
const raw = await downloadIncomingMedia(incomingMessage, { client });
console.log(readStickerExif(raw));
```

## Низкоуровневый `buildSticker()`

Если у вас уже есть буфер WebP `512x512`, используйте лёгкий синхронный конструктор:

```ts
import { buildSticker } from 'arbuz-baileys';

await client.send(
  jid,
  buildSticker(webpBuffer, { isAnimated: false, width: 512, height: 512 }),
);
```
