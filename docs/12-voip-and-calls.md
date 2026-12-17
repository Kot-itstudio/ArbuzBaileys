# VoIP & Calls (`baileys-voip`)

`arbuz-baileys` supports both lightweight incoming call handling (auto-rejecting or reacting to `call` events) and full **1:1, group calls, video calls, and call links** through the official [`baileys-voip`](https://github.com/WhiskeySockets/Baileys/tree/master/packages/voip) package.

## Simple Call Auto-Rejection (No Extra Dependencies)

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

Or reject manually with `client.rejectCall(call)`.

## Full VoIP Calls with `arbuz-baileys/calls`

Install the optional VoIP dependencies (and ensure `ffmpeg` is on `PATH` for MP3/MP4 playback):

```bash
npm install baileys-voip node-datachannel
```

### Answering Calls & Playing Audio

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

### Placing 1:1, Group Calls & Call Links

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

See [`examples/bots/07-voip-responder-bot/index.ts`](../examples/bots/07-voip-responder-bot/index.ts) and [`scripts/live-call.ts`](../scripts/live-call.ts).
