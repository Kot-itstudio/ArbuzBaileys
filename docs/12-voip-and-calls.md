# VoIP и звонки (`baileys-voip`)

`arbuz-baileys` поддерживает как простое обращение со входящими звонками (автоотклонение или реакция на события `call`), так и полноценные **звонки 1:1, групповые, видеозвонки и ссылки на звонки** через официальный пакет [`baileys-voip`](https://github.com/WhiskeySockets/Baileys/tree/master/packages/voip).

## Простое автоотклонение звонков (без дополнительных зависимостей)

```ts
const client = await createClient({
  sqlitePath: './data/bot.sqlite',
  calls: { autoReject: true },
});

client.on('call', async (calls) => {
  for (const call of calls) {
    if (call.status === 'offer') {
      await client.send(call.from, { text: 'Calls are disabled on this bot.' });
    }
  }
});
```

Или отклоните вручную с помощью `client.rejectCall(call)`.

## Полноценные VoIP-звонки с `arbuz-baileys/calls`

Установите необязательные зависимости VoIP (и убедитесь, что `ffmpeg` доступен в `PATH` для воспроизведения MP3/MP4):

```bash
npm install baileys-voip node-datachannel
```

### Ответ на звонок и воспроизведение аудио

```ts
import { createClient } from 'arbuz-baileys';
import { createVoipManager } from 'arbuz-baileys/calls';

const client = await createClient({ sqlitePath: './data/caller.sqlite' });
await client.waitForOpen();

const { manager: calls, voip } = await createVoipManager(client);
const player = voip.createAudioPlayer();

calls.on('incoming', async (offer) => {
  const call = await offer.accept();
  await voip.entersState(call, voip.CallStatus.Active, 30_000);
  call.subscribe(player);
  player.play(voip.createAudioResource('./welcome.mp3'));
});
```

### Исходящие звонки 1:1, групповые звонки и ссылки на звонки

```ts
// 1:1 voice call
const call = await calls.place('15551234567@s.whatsapp.net');
await voip.entersState(call, voip.CallStatus.Active, 45_000);

// Group call
const groupCall = await calls.placeGroupCall('120363000000000000@g.us');

// Create or join a call link
const link = await calls.createCallLink('audio');
console.log(link.url);
```

См. [`examples/bots/07-voip-responder-bot/index.ts`](../examples/bots/07-voip-responder-bot/index.ts) и [`scripts/live-call.ts`](../scripts/live-call.ts).
