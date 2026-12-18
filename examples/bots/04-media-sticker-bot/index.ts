import process from 'node:process';
import {
  buildAlbum,
  buildAlbumImage,
  createBot,
  getIncomingMediaInfo,
  saveIncomingMedia,
} from '../../../src/index.js';
import {
  Sticker,
  StickerTypes,
  readStickerExif,
  stealSticker,
} from '../../../src/stickers/index.js';
import { attachGracefulShutdown, startBotClient } from '../shared.js';

const client = await startBotClient({ authDir: process.env.WA_AUTH_DIR ?? './auth/sticker-bot' });
const bot = createBot(client, { prefixes: ['/', '!'] });

bot.command(['help', 'start'], { description: 'Show Sticker Studio commands' }, async (ctx) => {
  await ctx.reply(bot.formatHelp({ title: 'ArbuzBaileys Sticker & Media Studio' }));
});

bot.command(
  ['sticker', 's'],
  { description: 'Convert image/video/GIF (or quoted media) into a sticker', usage: '/sticker [crop|circle|rounded]' },
  async (ctx) => {
    const info = getIncomingMediaInfo(ctx.targetMessage);
    if (!info || (info.kind !== 'image' && info.kind !== 'video')) {
      await ctx.reply('Send or reply to an image, GIF, or short video with /sticker');
      return;
    }

    const arg = ctx.args[0]?.toLowerCase();
    const type =
      arg === 'crop'
        ? StickerTypes.CROPPED
        : arg === 'circle'
          ? StickerTypes.CIRCLE
          : arg === 'rounded'
            ? StickerTypes.ROUNDED
            : StickerTypes.FULL;

    await ctx.withTyping(async () => {
      const sticker = await Sticker.fromMessage(ctx.targetMessage, {
        client,
        pack: 'ArbuzBaileys Studio',
        author: 'ArbuzBot',
        categories: ['🍉', '✨'],
        type,
        quality: 75,
      });
      await ctx.send(await sticker.toMessage({ quoted: ctx.message, userJid: client.socket.user?.id }));
    });
  },
);

bot.command(
  'steal',
  { description: 'Reply to a sticker (or image) to rewrite EXIF metadata', usage: '/steal <pack> | <author>' },
  async (ctx) => {
    const target = ctx.quoted;
    const info = target ? getIncomingMediaInfo(target) : undefined;
    if (!target || !info || (info.kind !== 'sticker' && info.kind !== 'image')) {
      await ctx.reply('Reply to a sticker or image: /steal My Pack | My Name');
      return;
    }
    const [packRaw, authorRaw] = ctx.rawArgs.split('|');
    const pack = packRaw?.trim() || 'Stolen Pack';
    const author = authorRaw?.trim() || 'ArbuzBot';

    const retagged = await stealSticker(target, {
      pack,
      author,
      categories: ['🔥'],
      client,
      convert: true,
    });
    await ctx.send({ sticker: retagged, isAnimated: info.isAnimated });
  },
);

bot.command('exif', { description: 'Reply to a sticker to inspect EXIF metadata' }, async (ctx) => {
  const target = ctx.quoted;
  const info = target ? getIncomingMediaInfo(target) : undefined;
  if (!target || info?.kind !== 'sticker') {
    await ctx.reply('Reply to a sticker with /exif');
    return;
  }
  const buf = await ctx.downloadMedia(target);
  const meta = readStickerExif(buf);
  await ctx.reply(meta ? JSON.stringify(meta, null, 2) : 'No WhatsApp EXIF metadata found.');
});

bot.command('soundsticker', { description: 'Ответьте на фото или видео — бот сделает звуковой стикер (звук из WA_AUDIO или путь/URL в аргументе)' }, async (ctx) => {
  const audioSource = ctx.rawArgs.trim() || process.env.WA_AUDIO;
  if (!audioSource) {
    await ctx.reply('Укажите файл или URL звука: /soundsticker ./effect.mp3 — или задайте WA_AUDIO.');
    return;
  }
  const info = getIncomingMediaInfo(ctx.targetMessage);
  if (!info || (info.kind !== 'image' && info.kind !== 'video')) {
    await ctx.reply('Ответьте на фото или видео командой /soundsticker.');
    return;
  }

  try {
    const sticker = await Sticker.fromMessage(ctx.targetMessage, {
      client,
      pack: 'Sound Stickers',
      author: 'ArbuzBaileys',
      sound: { url: audioSource },
    });
    await ctx.withTyping(async () => {
      await ctx.send(await sticker.toMessage({ quoted: ctx.message, userJid: client.socket.user?.id }));
    });
  } catch (error) {
    await ctx.reply(`Не удалось создать звуковой стикер: ${error instanceof Error ? error.message : String(error)}`);
  }
});

bot.command('save', { description: 'Reply to any media (including view-once) to save it to ./data/' }, async (ctx) => {
  const target = ctx.targetMessage;
  const info = getIncomingMediaInfo(target);
  if (!info) {
    await ctx.reply('Reply to a media message with /save');
    return;
  }
  const ext = info.mimetype?.split('/')[1]?.split(';')[0] ?? 'bin';
  const outPath = `./data/saved-${target.key.id ?? Date.now()}.${ext}`;
  await saveIncomingMedia(target, outPath, { client });
  await ctx.reply(`Saved ${info.kind}${info.viewOnce ? ' (view-once)' : ''} to ${outPath}`);
});

bot.command('album', { description: 'Send a demo 2-image album' }, async (ctx) => {
  const parent = await ctx.send(buildAlbum({ expectedImageCount: 2 }));
  if (!parent) return;
  await ctx.send(
    buildAlbumImage({ url: 'https://placehold.co/600x400/png?text=One' }, parent, {
      caption: 'First photo',
    }),
  );
  await ctx.send(
    buildAlbumImage({ url: 'https://placehold.co/600x400/png?text=Two' }, parent, {
      caption: 'Second photo',
    }),
  );
});

attachGracefulShutdown(() => {
  bot.stop();
  client.close();
});
