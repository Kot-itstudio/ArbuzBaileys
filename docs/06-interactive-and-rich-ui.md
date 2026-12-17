# Interactive & Rich UI

WhatsApp interactive messages (`nativeFlowMessage`, `listMessage`, `carouselMessage`, `buttonsMessage`) require specific protobuf wrappers and binary `<biz>` stanza children; otherwise clients silently accept the message without rendering UI controls.

## Interactive Builders & Fallback Pattern

Every interactive builder returns:

```ts
interface InteractiveBuildResult {
  content: proto.IMessage;
  fallback: AnyMessageContent; // Plain-text equivalent for unsupported clients
}
```

Use `client.sendInteractive(jid, built.content)` or `sendInteractiveWithFallback(client, jid, built, { useFallback })`:

```ts
import {
  buildQuickReplies,
  buildListMenu,
  buildCtaUrl,
  buildCopyCode,
  buildCallButton,
  buildLocationRequest,
  sendInteractiveWithFallback,
} from 'arbuz-baileys';

const replies = buildQuickReplies('Choose an option:', [
  { id: 'opt_a', text: 'Option A' },
  { id: 'opt_b', text: 'Option B' },
], 'Footer text');

await sendInteractiveWithFallback(client, jid, replies);

// Copy-to-clipboard CTA
await client.sendInteractive(
  jid,
  buildCopyCode('Your discount code:', 'ARBUZ20', 'Copy Code').content,
);

// Phone call CTA
await client.sendInteractive(
  jid,
  buildCallButton('Need help?', '+15551234567', 'Call Support').content,
);

// Location share prompt
await client.sendInteractive(
  jid,
  buildLocationRequest('Please share your delivery pin:', 'Send Location').content,
);
```

## List Menus (`buildListMenu` vs `buildSingleSelect`)

- **`buildListMenu(...)`**: modern `nativeFlow` `single_select` button (up to 10 rows total).
- **`buildSingleSelect(...)`**: legacy `listMessage` (`SINGLE_SELECT`, sends hosted `<biz>` node).

```ts
const menu = buildListMenu('Catalog', 'Select a category:', 'Open Menu', [
  {
    title: 'Plans',
    rows: [
      { id: 'plan_pro', title: 'Pro Plan', description: '$29/mo' },
      { id: 'plan_team', title: 'Team Plan', description: '$79/mo' },
    ],
  },
]);
await client.sendInteractive(jid, menu.content);
```

## Carousels

Upload card media first with `prepareWAMessageMedia`, then pass the resulting `imageMessage` or `videoMessage` into `buildCarousel()` (up to 10 cards, up to 3 buttons per card):

```ts
import { buildCarousel, prepareWAMessageMedia } from 'arbuz-baileys';

const uploaded = await prepareWAMessageMedia(
  { image: { url: 'https://placehold.co/600x400.png' } },
  { upload: client.socket.waUploadToServer },
);

const carousel = buildCarousel(
  [
    {
      text: 'Card 1',
      header: { title: 'Featured', imageMessage: uploaded.imageMessage ?? undefined },
      buttons: [
        { id: 'select_1', text: 'Select' },
        { type: 'cta_copy', displayText: 'Copy Code', copyCode: 'SAVE10' },
      ],
    },
  ],
  'Browse items',
);
await client.sendInteractive(jid, carousel.content);
```

## Parsing User Clicks (`getInteractiveResponse`)

Users reply to interactive buttons, lists, templates, and carousels with different protobuf message types (`buttonsResponseMessage`, `listResponseMessage`, `templateButtonReplyMessage`, `interactiveResponseMessage`). `getInteractiveResponse()` normalizes all of them:

```ts
import { getInteractiveResponse } from 'arbuz-baileys';

client.on('messages.upsert', ({ messages, type }) => {
  if (type !== 'notify') return;
  for (const msg of messages) {
    const res = getInteractiveResponse(msg);
    if (res) {
      console.log(`Clicked ${res.type}: id=${res.id}, text=${res.text}`);
    }
  }
});
```

## Platform Compatibility Matrix

| Feature | Android | iOS | Web |
| --- | --- | --- | --- |
| `quick_reply` / `single_select` / `cta_*` | ✅ | ⚠️ inconsistent | ⚠️ inconsistent |
| `buildButtons()` (`buttonsMessage`) | ✅ (fixed in `7.2.2`) | ⚠️ | ⚠️ |
| `carousel` | ✅ | ⚠️ | ⚠️ |
| `buildRichMenu()` / `buildHtml()` | ✅ (experimental Meta AI UI) | — | — |

> [!TIP]
> For cross-platform bots, pair `buildQuickReplies()` / `buildListMenu()` with plain-text numbered triggers (`1`, `2`, `3`) or use `built.fallback` when targeting Web/iOS-heavy audiences.

## Experimental Rich Menu & HTML

`buildRichMenu()` and `buildHtml()` construct `botForwardedMessage` / `richResponseMessage` payloads rendered by WhatsApp's GenAI UI primitives on Android:

```ts
import { buildHtml, buildRichMenu } from 'arbuz-baileys';

await client.sendRaw(
  jid,
  buildRichMenu({
    header: { title: 'Dashboard', disclaimer: true, disclaimerText: 'Demo' },
    body: { title: 'Actions', buttons: ['Status', 'Help'], toast: 'Loading...' },
    footer: { text: 'Website', url: 'https://example.com' },
  }),
);

await client.sendRaw(jid, buildHtml('<h1>Hello</h1><p>Rendered HTML</p>'));
```
