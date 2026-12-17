# WhatsApp Business Features

`arbuz-baileys/business` exposes a typed `createBusinessManager(client)` facade over business profiles, product catalogs, labels, quick replies, and **WhatsApp Business Agent Chat Assignments** (added in Baileys `v7.2.2`).

## Business Agents & Chat Assignment (Baileys v7.2.2+)

```ts
import { createBusinessManager } from 'arbuz-baileys/business';

const business = createBusinessManager(client);

// List agents linked to this WhatsApp Business account
const agents = await business.listAgents();
console.log(agents);

// Assign a customer chat to an agent
if (agents[0]) {
  await business.assignChat(customerJid, agents[0]);
}

// Check current assignment or clear it
const assignedId = await business.getAssignedAgent(customerJid);
await business.unassignChat(customerJid);
```

Subscribe to real-time assignment events directly on `client`:

```ts
client.on('agent.update', (agent) => {
  console.log('Agent updated:', agent.id, agent.name, agent.removed);
});

client.on('chat-assignment.update', ({ jid, agentId }) => {
  console.log(`Chat ${jid} assigned to ${agentId || '(unassigned)'}`);
});
```

## Catalog & Products

```ts
const catalog = await business.getCatalog({ limit: 20 });

const created = await business.createProduct({
  name: 'Pro Subscription',
  description: 'Monthly access',
  price: 2900,
  currency: 'USD',
  images: [{ url: 'https://example.com/product.png' }],
  isHidden: false,
});

await business.deleteProducts([created.id]);
```

## Labels & Quick Replies

```ts
await business.addChatLabel(customerJid, 'label-id');
await business.removeChatLabel(customerJid, 'label-id');

await business.upsertQuickReply({
  shortcut: 'hours',
  message: 'We are open Monday–Friday, 09:00–18:00 UTC.',
  count: 0,
  keywords: ['hours', 'open'],
});
```
