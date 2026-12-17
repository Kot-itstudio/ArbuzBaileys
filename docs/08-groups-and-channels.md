# Группы, сообщества и каналы

## Управление группами (`arbuz-baileys/groups`)

`createGroupManager(client)` оборачивает методы групп Baileys с кэшированием метаданных по TTL (автоматически сбрасывается при `group-participants.update` и `groups.update`), нормализацией JID/номеров телефонов и проверками прав администратора с учётом LID:

```ts
import { createGroupManager } from 'arbuz-baileys/groups';

const groups = createGroupManager(client, { cacheTtlMs: 60_000 });

// Metadata & admin checks (works seamlessly with both @lid and @s.whatsapp.net)
const isAdmin = await groups.isAdmin(groupJid, senderJid);
const botIsAdmin = await groups.isBotAdmin(groupJid);

// Moderation
await groups.promote(groupJid, [userJid]);
await groups.demote(groupJid, [userJid]);
await groups.remove(groupJid, [userJid]);

// Settings
await groups.setAnnouncement(groupJid, true); // admins only
await groups.setLocked(groupJid, true);       // only admins edit group info
await groups.setJoinApproval(groupJid, true); // require admin approval
await groups.setDisappearing(groupJid, 86_400);

// Mention everyone cleanly
await groups.mentionAll(groupJid, 'Meeting in 10 minutes!', { excludeSelf: true });
```

### Статусы и обмен историей в группах (Baileys v7.2.x)

```ts
// Post a status inside a group
await groups.postStatus(groupJid, { text: 'Weekly summary is out!' });

// Control who shares recent history with new members ('admin_share' | 'all_member_share')
await groups.setHistoryShareMode(groupJid, 'all_member_share');
```

Вызывайте `groups.dispose()` при завершении работы, чтобы отписать слушателей сброса кэша.

## Каналы / рассылки (`arbuz-baileys/channels`)

```ts
import { createChannelManager } from 'arbuz-baileys/channels';

const channels = createChannelManager(client);

// Look up a channel by JID or invite code
const meta = await channels.metadata('invite', '0029Va...');

// Post an update (optionally subscriber-only)
await channels.sendPost('123456@newsletter', { text: 'Release v0.2.0 is live!' });

// React to a channel post
await channels.react('123456@newsletter', serverId, '🎉');

// Subscriber count
const count = await channels.subscribersCount('123456@newsletter');
```
