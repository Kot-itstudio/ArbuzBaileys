# Жизненный цикл клиента и переподключение

`createClient()` оборачивает `makeWASocket` из Baileys, добавляя управляемую аутентификацию, автоматическую классификацию отключений, экспоненциальную задержку, ограничение темпа отправки для чата или глобально и безопасное освобождение ресурсов.

## Жизненный цикл подключения

```mermaid
stateDiagram-v2
    [*] --> connecting: createClient()
    connecting --> open: connection === 'open'
    open --> reconnecting: transient disconnect / 515 restart
    reconnecting --> connecting: backoff timer fires
    open --> closed: 401 loggedOut / 403 / 411 / 440 / client.close()
    reconnecting --> closed: maxAttempts reached / client.close()
```

Дождитесь первоначального подключения, прежде чем выполнять запросы:

```ts
await client.waitForOpen(60_000);
console.log(client.status); // 'open'
```

## Классификация отключений и политика переподключения

`classifyDisconnect(statusCode)` сопоставляет коды `DisconnectReason` из Baileys с одним из четырёх действий:

| Код | Константа | Действие | Поведение |
| --- | --- | --- | --- |
| `401` | `loggedOut` | `stop` | По умолчанию останавливается. Если `reconnect.resetOnLoggedOut: true`, очищает аутентификацию и отправляет `client.auth-reset` + QR. |
| `403` | `forbidden` | `stop` | Аккаунт ограничен или заблокирован. Немедленно останавливается. |
| `411` | `multideviceMismatch` | `stop` | Несовпадение мультиустройства. Немедленно останавливается. |
| `440` | `connectionReplaced` | `stop` | Другой клиент перехватил ту же сессию. Останавливается, чтобы не бороться с ним в цикле. |
| `500` | `badSession` | `reset-auth` | Если `resetOnBadSession: true` (по умолчанию), сбрасывает аутентификацию и переподключается начисто. |
| `515` | `restartRequired` | `restart` | Обычная перезагрузка после привязки. Немедленно переподключается с `attempt = 0`. |
| `408` / `428` / другое | `timedOut` / `connectionClosed` | `reconnect` | Экспоненциальная задержка (`baseDelayMs * 2^attempt` с ограничением `maxDelayMs`, ±25% джиттера). |

> [!WARNING]
> В продакшене оставляйте `resetOnLoggedOut: false`, если вы только намеренно не хотите, чтобы вышедший из системы сервис стирал учётные данные и ждал нового сканирования QR-кода.

## Ограничение исходящего трафика (`SendQueue`)

Каждый вызов `client.send()`, `client.sendRaw()` и `client.sendInteractive()` проходит через `SendQueue`, чтобы снизить риск блокировок за всплески спама со стороны серверов WhatsApp:

```ts
const client = await createClient({
  sqlitePath: './data/bot.sqlite',
  sendQueue: {
    scope: 'per-chat', // 'global' (default) or 'per-chat'
    perMinute: 25,     // sliding window cap
    minGapMs: 800,     // minimum spacing between messages
    jitterMs: 400,     // random extra delay 0..jitterMs
    windowMs: 60_000,
  },
});
```

- **`scope: 'global'`**: последовательно соблюдает `minGapMs` для всех чатов.
- **`scope: 'per-chat'`**: запускает независимые очереди для каждого JID получателя, чтобы занятая группа не тормозила личные чаты, при этом по-прежнему учитывается глобальное окно `perMinute`.
- Вызов `client.close()` автоматически очищает ожидающие задачи в очереди, чтобы завершение работы не зависало.

## Антибан: имитация набора текста (`antiBan`)

| Поле | По умолчанию | Значение |
| --- | --- | --- |
| `typingSimulation` | `false` | показывать `composing` → пауза → сообщение → `paused` |
| `typingBaseMs` | `800` | базовая пауза перед отправкой текста |
| `typingPerCharMs` | `35` | добавка за каждый символ |
| `typingMaxMs` | `5000` | максимальная пауза |

При `typingSimulation: true` клиент перед отправкой текста (`client.send()`, `client.reply()`) показывает в чате «печатает…», выжидает задержку, зависящую от длины текста (с разбросом ±15%), и после отправки снимает статус. Для медиа без текста, правок, реакций, удалений, рассылок и статусов имитация не применяется. По умолчанию выключена, чтобы не менять задержки существующих интеграций.

```ts
const client = await createClient({
  authDir: './auth/example',
  antiBan: { typingSimulation: true },
  sendQueue: { scope: 'per-chat', perMinute: 12, minGapMs: 2000, jitterMs: 1200 },
  socketConfig: {
    markOnlineOnConnect: false,
    syncFullHistory: false,
    emitOwnEvents: false,
    shouldIgnoreJid: (jid) => jid === 'status@broadcast',
  },
});
```

Имитация набора не заменяет `withTyping()`: он нужен, когда ответ готовится долго (запрос к ИИ, синтез речи) и нужно удерживать статус «печатает…» всё это время.

## Вспомогательные методы: присутствие, ожидание и рассылка

### Индикаторы набора текста и записи

```ts
await client.withTyping(jid, async () => {
  const answer = await generateAiResponse();
  await client.send(jid, { text: answer });
});

await client.withRecording(jid, async () => {
  const voiceBuffer = await synthesizeSpeech();
  await client.send(jid, { audio: voiceBuffer, ptt: true });
});
```

`withTyping` / `withRecording` автоматически обновляют статус присутствия каждые 10 секунд, пока выполняется ваш колбэк, и всегда отправляют `paused` в блоке `finally`.

### Ожидание следующего ответа (`waitForMessage`)

```ts
await client.send(jid, { text: 'Reply with YES to confirm.' });
const reply = await client.waitForMessage(jid, {
  timeoutMs: 30_000,
  filter: (m) => Boolean(m.message?.conversation || m.message?.extendedTextMessage),
});
```

### Безопасная рассылка нескольким получателям

```ts
const results = await client.broadcast(
  ['15550001111@s.whatsapp.net', '15550002222@s.whatsapp.net'],
  (jid) => ({ text: `Hello ${jid.split('@')[0]}!` }),
  {
    onProgress: (done, total, res) => console.log(`${done}/${total} ${res.jid}: ${res.ok}`),
  },
);
```

## Доступ к базовому `WASocket`

`client.socket` всегда возвращает активный экземпляр `WASocket`. Поскольку при переподключении базовый сокет заменяется, **никогда не сохраняйте `client.socket` в долгоживущую переменную** — всегда обращайтесь к `client.socket` в момент вызова.

## Корректное завершение работы

Всегда закрывайте клиент по `SIGINT`/`SIGTERM`, чтобы ожидающие таймеры, сокеты и дескрипторы SQLite закрывались корректно:

```ts
process.on('SIGINT', () => {
  client.close();
  process.exit(0);
});
```
