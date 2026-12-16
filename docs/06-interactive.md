# Интерактивные сообщения

Интерактивный UI в WhatsApp нестабилен: один и тот же proto по-разному отображается на Android, iPhone и Web. В этом проекте используется схема, которая проверена на Android.

Все билдеры возвращают:

```ts
interface InteractiveBuildResult {
  content: proto.IMessage;
  fallback: AnyMessageContent;
}
```

`content` отправляется через `client.sendInteractive()`. `fallback` — обычный текст на случай, если клиент не поддерживает UI.

## Быстрые ответы

```ts
const result = buildQuickReplies('Выбери действие', [
  { id: 'yes', text: 'Да' },
  { id: 'no', text: 'Нет' },
]);
await client.sendInteractive(jid, result.content);
```

От 1 до 3 кнопок. Внутри — `nativeFlowMessage` с кнопками `quick_reply`.

## CTA-ссылка

```ts
const result = buildCtaUrl('Открыть сайт', 'https://example.com', 'Перейти');
await client.sendInteractive(jid, result.content);
```

Одна кнопка `cta_url`.

## Список: два варианта

### `buildSingleSelect(...)`

Классический `listMessage` с `listType: SINGLE_SELECT`. Надёжнее на старых клиентах.

```ts
const result = buildSingleSelect('Меню', 'Выбери пункт', 'Открыть', [
  { title: 'Аккаунт', rows: [{ id: 'profile', title: 'Профиль' }] },
]);
```

### `buildListMenu(...)`

`nativeFlow` с кнопкой `single_select`. Это форма, которую использует официальный клиент и mfsavana-baileys.

```ts
const result = buildListMenu('Меню', 'Выбери пункт', 'Открыть', [
  { title: 'Поддержка', rows: [{ id: 'help', title: 'Помощь', description: 'FAQ' }] },
]);
```

Ограничение: до 10 строк суммарно.

## Карусель

```ts
import { prepareWAMessageMedia } from 'baileys';

const media = await prepareWAMessageMedia(
  { image: { url: 'https://example.com/a.png' } },
  { upload: client.socket.waUploadToServer },
);

const result = buildCarousel(
  [
    {
      text: 'Первая карточка',
      header: { title: 'Заголовок', imageMessage: media.imageMessage ?? undefined },
      buttons: [{ id: 'one', text: 'Выбрать' }],
    },
    {
      text: 'Вторая карточка',
      ctaUrl: { url: 'https://example.com', displayText: 'Открыть' },
    },
  ],
  'Карусель',
);
await client.sendInteractive(jid, result.content);
```

- До 10 карточек.
- До 3 кнопок на карточку.
- Поддерживаются `quick_reply`, `cta_url`, `single_select`.
- Медиа нужно загрузить заранее: билдер синхронный.
- `layout: 'album'` включает `ALBUM_IMAGE`, иначе используется `HSCROLL_CARDS`.

## Что делает `sendInteractive`

1. Берёт `proto.IMessage`.
2. Если это кнопки/список/карусель, оборачивает в `viewOnceMessage`.
3. Добавляет `messageContextInfo` с `deviceListMetadata`, версией 2 и случайным `messageSecret`.
4. Добавляет бинарные узлы `biz`:
   - `actual_actors`, `host_storage`, `privacy_mode_ts`;
   - `engagement`;
   - `interactive type=native_flow`;
   - `native_flow v=9 name=mixed`.
5. Отправляет через `relayMessage`.

Без этого Android принимает сообщение, но не рисует кнопки.

## Ограничения

- На iPhone и WhatsApp Web рендер не гарантирован.
- `supportsInteractive()` пока всегда возвращает `false`: это консервативная заглушка, а не проверка аккаунта.
- Для заказов и платежей используются `native_flow_name` (`order_details`, `order_status`, ...), но это отдельный сценарий.
- `fallback` не отправляется автоматически. Если нужен, отправь его отдельным сообщением.

## Пример

`examples/04-interactive.ts`.
