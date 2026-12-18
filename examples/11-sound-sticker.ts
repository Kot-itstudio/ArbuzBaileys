import process from 'node:process';
import { getIncomingMediaInfo } from '../src/index.js';
import { Sticker } from '../src/stickers/index.js';
import { connect, targetJid } from './shared.js';

const client = await connect();
const audio = process.env.WA_AUDIO ?? './effect.ogg';

client.on('messages.upsert', async ({ messages, type }) => {
  if (type !== 'notify') return;
  for (const message of messages) {
    if (message.key.fromMe) continue;
    const info = getIncomingMediaInfo(message);
    if (!info || (info.kind !== 'image' && info.kind !== 'video')) continue;

    const sticker = await Sticker.fromMessage(message, {
      client,
      pack: 'Sound Sticker Demo',
      author: 'ArbuzBaileys',
      sound: { url: audio },
    });
    await client.send(
      message.key.remoteJid ?? targetJid(client),
      await sticker.toMessage({ quoted: message }),
    );
  }
});

console.log(`Отправьте фото или видео — бот ответит звуковым стикером со звуком из ${audio}`);
