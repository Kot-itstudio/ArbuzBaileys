# Stickers & EXIF Studio

`arbuz-baileys/stickers` includes a built-in Sticker Studio inspired by `wa-sticker-formatter`, rewritten in strict TypeScript with **zero external EXIF binary dependencies** and full support for **sound stickers** introduced in Baileys `v7.2.2`.

You can import it from the root package `'arbuz-baileys'` or standalone via `'arbuz-baileys/stickers'`.

## Creating Static & Cropped Stickers

Install `sharp` (or have `ffmpeg` on `PATH`) for automatic resizing and format conversion to `512x512` WebP:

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

### Crop Modes

| Mode | Constant | Behavior |
| --- | --- | --- |
| `'full'` | `StickerTypes.FULL` | Preserves aspect ratio, pads with transparent background (`contain`) |
| `'crop'` | `StickerTypes.CROPPED` | Center-crops to fill `512x512` (`cover`) |
| `'circle'` | `StickerTypes.CIRCLE` | Crops and applies a circular alpha mask (works with both `sharp` and `ffmpeg`, including animated GIF/video stickers) |
| `'rounded'` | `StickerTypes.ROUNDED` | Pads/fits and applies rounded corners (works with both `sharp` and `ffmpeg`) |

## Building from Incoming Messages (`Sticker.fromMessage`)

Turn any incoming or quoted photo, GIF, video, or sticker into a customized `Sticker` in one call:

```ts
const sticker = await Sticker.fromMessage(ctx.targetMessage, {
  client,
  pack: 'Arbuz Studio',
  author: 'Bot',
  type: StickerTypes.CIRCLE,
});
await ctx.send(await sticker.toMessage({ quoted: ctx.message }));
```

## Animated Stickers (GIF / MP4 / WebM)

Animated stickers require `ffmpeg` on `PATH` (or `FFMPEG_PATH`):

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

## Sound Stickers (Baileys v7.2.2+)

Attach an OGG Opus or MP4/M4A audio file (at most **1 MB** and **30 seconds**) to create a WhatsApp sound sticker:

```ts
const soundSticker = new Sticker('./image.png', {
  pack: 'Sound Pack',
  author: 'ArbuzBot',
  sound: { url: './effect.ogg' },
});

await client.send(jid, await soundSticker.toMessage());
```

> [!NOTE]
> WhatsApp automatically strips sound from stickers sent to Channels/Newsletters, Status broadcasts, and Bot/Meta AI chats (`canCarryStickerSound`).

## Stealing & Inspecting EXIF Metadata

Use `stealSticker()` to download an incoming sticker and rewrite its pack/author EXIF metadata in one call, or use `injectStickerExif()` / `readStickerExif()` directly on WebP buffers:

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

## Raw `buildSticker()`

If you already have a `512x512` WebP buffer, use the lightweight synchronous builder:

```ts
import { buildSticker } from 'arbuz-baileys';

await client.send(
  jid,
  buildSticker(webpBuffer, { isAnimated: false, width: 512, height: 512 }),
);
```
