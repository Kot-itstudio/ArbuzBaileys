# Интерактивные сообщения и расширенный UI

Интерактивные сообщения WhatsApp (`nativeFlowMessage`, `listMessage`, `carouselMessage`, `buttonsMessage`) требуют определённых protobuf-обёрток и бинарных дочерних элементов stanza `<biz>`; в противном случае клиенты молча принимают сообщение, не отрисовывая элементы управления UI.

## Конструкторы интерактивных сообщений и шаблон с запасным вариантом

Каждый конструктор интерактивных сообщений возвращает:

```ts
interface InteractiveBuildResult {
  content: proto.IMessage;
  fallback: AnyMessageContent; // Plain-text equivalent for unsupported clients
}
```

Используйте `client.sendInteractive(jid, built.content)` или `sendInteractiveWithFallback(client, jid, built, { useFallback })`:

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

## Списки-меню (`buildListMenu` против `buildSingleSelect`)

- **`buildListMenu(...)`**: современная кнопка `nativeFlow` `single_select` (до 10 строк всего).
- **`buildSingleSelect(...)`**: устаревший `listMessage` (`SINGLE_SELECT`, отправляет hosted-узел `<biz>`).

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

## Карусели

Сначала загрузите медиа карточки через `prepareWAMessageMedia`, затем передайте полученный `imageMessage` или `videoMessage` в `buildCarousel()` (до 10 карточек, до 3 кнопок на карточку):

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

## Разбор нажатий пользователя (`getInteractiveResponse`)

Пользователи отвечают на интерактивные кнопки, списки, шаблоны и карусели разными типами protobuf-сообщений (`buttonsResponseMessage`, `listResponseMessage`, `templateButtonReplyMessage`, `interactiveResponseMessage`). `getInteractiveResponse()` нормализует их все:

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

## Матрица совместимости платформ

| Функция | Android | iOS | Web |
| --- | --- | --- | --- |
| `quick_reply` / `single_select` / `cta_*` | ✅ | ⚠️ нестабильно | ⚠️ нестабильно |
| `buildButtons()` (`buttonsMessage`) | ✅ (исправлено в `7.2.2`) | ⚠️ | ⚠️ |
| `carousel` | ✅ | ⚠️ | ⚠️ |
| `buildRichMenu()` / `buildHtml()` | ✅ (экспериментальный UI Meta AI) | — | — |

> [!TIP]
> Для кроссплатформенных ботов сочетайте `buildQuickReplies()` / `buildListMenu()` с триггерами в виде обычного текста с номерами (`1`, `2`, `3`) или используйте `built.fallback`, если основная аудитория — Web/iOS.

## Экспериментальное расширенное меню и HTML

`buildRichMenu()` и `buildHtml()` создают полезные нагрузки `botForwardedMessage` / `richResponseMessage`, отрисовываемые примитивами GenAI UI WhatsApp на Android:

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
