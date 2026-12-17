# Сообщения и билдеры

Все билдеры в `src/messages/` возвращают `AnyMessageContent` (кроме интерактивных/расширенных билдеров, которые возвращают `InteractiveBuildResult` или `proto.IMessage`) и могут передаваться напрямую в `client.send(jid, content)`.

Вы также можете свободно смешивать сырые полезные нагрузки Baileys с билдерами ArbuzBaileys.

## Текст, ответы, упоминания и превью ссылок

```ts
import {
  buildText,
  buildReply,
  buildMentions,
  buildLinkPreview,
} from 'arbuz-baileys';

// Plain text
await client.send(jid, buildText('Hello from ArbuzBaileys'));

// Reply (pass userJid when quoting your own fromMe message)
const sent = await client.send(jid, buildText('Original message'));
if (sent) {
  await client.send(
    jid,
    buildReply('Replying to this', sent, { userJid: client.socket.user?.id }),
  );
}

// Mentions (include @number in the visible text for client highlighting)
const target = '15551234567@s.whatsapp.net';
await client.send(jid, buildMentions('Hello @15551234567', [target]));

// Explicit link preview
await client.send(
  jid,
  buildLinkPreview(
    'Check out https://github.com/Kot-itstudio/ArbuzBaileys',
    'https://github.com/Kot-itstudio/ArbuzBaileys',
    'ArbuzBaileys',
    'Typed WhatsApp Web SDK built on Baileys v7.2.3',
  ),
);
```

## Редактирование, удаление, закрепление и пересылка

```ts
import {
  buildEdit,
  buildDelete,
  buildPin,
  buildUnpin,
  buildForward,
} from 'arbuz-baileys';

const msg = await client.send(jid, { text: 'Typo here' });
if (msg) {
  // Edit your sent message
  await client.send(jid, buildEdit(msg.key, 'Fixed message'));

  // Pin for 7 days (supported durations: 86400 | 604800 | 2592000)
  await client.send(jid, buildPin(msg.key, 604800));

  // Unpin
  await client.send(jid, buildUnpin(msg.key));

  // Forward to another chat
  await client.send(otherJid, buildForward(msg));

  // Delete for everyone
  await client.send(jid, buildDelete(msg.key));
}
```

## Реакции, опросы и подсчёт голосов

```ts
import { buildReaction, buildPoll, getPollVotes } from 'arbuz-baileys';

// React (send empty string '' to remove a reaction)
await client.send(jid, buildReaction('🔥', incomingMessage.key));

// Create a poll (1..12 options; selectableCount = 0 allows multiple choices)
await client.send(jid, buildPoll('Lunch today?', ['Pizza', 'Sushi', 'Tacos'], 1));

// Aggregate poll votes from a stored WAMessage that has pollUpdates
const tally = getPollVotes(pollMessage, client.socket.user?.id);
// [{ name: 'Pizza', voters: [...] }, ...]
```

## Исчезающие сообщения и ограничение общего доступа

```ts
import { EPHEMERAL, buildDisappearingInChat, buildLimitSharing } from 'arbuz-baileys';

// Enable 7-day disappearing messages (use EPHEMERAL.OFF to disable)
await client.send(jid, buildDisappearingInChat(EPHEMERAL.DAYS_7));

// Toggle Advanced Chat Privacy / limit sharing
await client.send(jid, buildLimitSharing(true));
```

## Геолокация, контакты (vCard) и события календаря

```ts
import { buildLocation, buildContact, buildContacts, buildEvent } from 'arbuz-baileys';

// Location pin
await client.send(
  jid,
  buildLocation({
    latitude: 37.7749,
    longitude: -122.4194,
    name: 'San Francisco',
    address: 'California, USA',
  }),
);

// Single or multiple contacts (automatically builds vCard 3.0)
await client.send(
  jid,
  buildContact({
    fullName: 'Alice Support',
    phone: '+15551234567',
    organization: 'Arbuz Studio',
    email: 'alice@example.com',
  }),
);

await client.send(
  jid,
  buildContacts([
    { fullName: 'Sales', phone: '+15550001111' },
    { fullName: 'Support', phone: '+15550002222' },
  ], 'Team Contacts'),
);

// WhatsApp Calendar Event
await client.send(
  jid,
  buildEvent({
    name: 'Release Sync',
    description: 'Reviewing v0.2.0 checklist',
    startDate: new Date(Date.now() + 3600_000),
    endDate: new Date(Date.now() + 7200_000),
    call: 'video',
  }),
);
```
