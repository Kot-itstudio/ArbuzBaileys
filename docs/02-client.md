# Клиент

`createClient()` создаёт устойчивый слой над `makeWASocket`. Он отвечает за авторизацию, переподключение, очередь отправки и дополнительные события.

```ts
import { createClient, createLogger } from 'arbuz-baileys';

const client = await createClient({
  authDir: './auth/example',
  onQr: (qr) => console.log(qr),
  socketConfig: { logger: createLogger({ level: 'warn' }) },
});
```

## Опции

| Опция          | Тип                                    | По умолчанию | Назначение                       |
| -------------- | -------------------------------------- | ------------ | -------------------------------- |
| `authDir`      | `string`                               | —            | каталог auth-состояния           |
| `onQr`         | `(qr: string) => void`                 | —            | QR, если не используется pairing |
| `pairing`      | `PairingOptions`                       | —            | вход по коду                     |
| `reconnect`    | `ReconnectOptions`                     | —            | политика переподключения         |
| `calls`        | `CallOptions`                          | —            | автоотклонение звонков           |
| `sendQueue`    | `SendQueueOptions`                     | —            | ограничение скорости отправки    |
| `socketConfig` | `Omit<UserFacingSocketConfig, 'auth'>` | —            | проброс в `makeWASocket`         |

### ReconnectOptions

| Поле                | По умолчанию | Значение                                  |
| ------------------- | ------------ | ----------------------------------------- |
| `baseDelayMs`       | `1000`       | базовая задержка                          |
| `maxDelayMs`        | `30000`      | максимум backoff                          |
| `maxAttempts`       | бесконечно   | число попыток                             |
| `resetOnBadSession` | `true`       | удалить auth при `badSession`             |
| `resetOnLoggedOut`  | `false`      | удалить auth при `401`, показать новый QR |

`resetOnLoggedOut: true` удобен для ботов, которые должны пережить отвязку устройства. Для продакшена чаще оставляют `false`, чтобы не терять мёртвую сессию молча.

### sendQueue

| Поле        | По умолчанию |
| ----------- | ------------ |
| `perMinute` | `20`         |
| `minGapMs`  | `1500`       |
| `jitterMs`  | `750`        |
| `windowMs`  | `60000`      |

Очередь последовательная: задачи выполняются в порядке вызова. Она не заменяет серверные лимиты WhatsApp, а снижает риск бана.

## Методы

### `client.send(jid, content, options?)`

Отправляет обычный `AnyMessageContent` из Baileys. Возвращает `WAMessage | undefined`.

```ts
await client.send('79991234567@s.whatsapp.net', { text: 'Привет' });
```

### `client.sendRaw(jid, message)`

Отправляет сырой `proto.IMessage` через `relayMessage`, добавляя служебные `biz`-узлы. Нужен для rich menu и HTML.

```ts
await client.sendRaw(jid, buildRichMenu({ body: { buttons: ['A'] } }));
```

### `client.sendInteractive(jid, message)`

Отправляет интерактивный `proto.IMessage`: кнопки, списки, карусели. Оборачивает контент в `viewOnceMessage` с `messageContextInfo`, иначе Android может не отрисовать UI.

```ts
await client.sendInteractive(jid, buildQuickReplies('Выбери', [{ id: 'a', text: 'A' }]).content);
```

### `client.rejectCall(call)`

Отклоняет входящий звонок по `{ id, from }`.

```ts
client.on('call', (calls) => {
  for (const call of calls) {
    if (call.status === 'offer') void client.rejectCall(call);
  }
});
```

### `client.on(event, listener)`

Подписка на события Baileys и два собственных:

| Событие             | Payload                                   |
| ------------------- | ----------------------------------------- |
| `client.status`     | `{ status, reason?, attempt?, delayMs? }` |
| `client.auth-reset` | `{ authDir }`                             |

Возвращает функцию отписки.

### `client.close()`

Останавливает переподключение, закрывает сокет и отправляет статус `closed`.

### `client.socket`

Текущий `WASocket`. Меняется после reconnect, поэтому не сохраняй его в переменную надолго.

## Статусы

| Статус         | Когда              |
| -------------- | ------------------ |
| `connecting`   | первое подключение |
| `open`         | сокет открыт       |
| `reconnecting` | идёт backoff       |
| `closed`       | клиент остановлен  |

## События Baileys

Пробрасываются почти все события `BaileysEventMap`: сообщения, чаты, контакты, группы, звонки, рассылки, метки, настройки. Полный список — в `src/client/events.ts`.

## Пример

См. `examples/01-client.ts`, `examples/09-calls.ts`.
