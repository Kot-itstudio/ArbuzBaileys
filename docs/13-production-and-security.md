# Чек-лист продакшена и безопасности

Для надёжной работы автоматизации WhatsApp в продакшене необходимо защищать ключи сессий, избегать банов за всплески активности и корректно обрабатывать перезапуски.

## 1. Гигиена сессий и хранилища

- **Используйте `sqlitePath` (`useSqliteAuthState`) вместо `authDir`**: SQLite работает в режиме WAL с транзакциями `BEGIN IMMEDIATE`, что предотвращает повреждённые записи JSON и гонки `SQLITE_BUSY` при параллельных обновлениях Signal.
- **Один активный процесс на сессию**: запуск двух экземпляров с одними и теми же учётными данными приводит к `connectionReplaced` (`440`) или `badSession` (`500`).
- **Делайте резервные копии базы SQLite**: планируйте периодические копии через `.backup`, сохраняя целостность WAL.
- **Оставляйте `resetOnLoggedOut: false`** в продакшене, чтобы отозванное устройство (`401`) поднимало тревогу в мониторинге, а не молча удаляло ключи.

## 2. Темп против банов и синхронизация истории

- Оставляйте включённым `sendQueue` (`scope: 'per-chat'`, `minGapMs >= 800`, `perMinute <= 30`) при работе автоответчиков.
- Избегайте нежелательных массовых рассылок на «холодные» номера; используйте `client.broadcast()` только для получателей, давших согласие.
- **Не** отключайте полностью синхронизацию истории в `shouldSyncHistoryMessage`: WhatsApp передаёт начальные сопоставления LID через `INITIAL_BOOTSTRAP` / `NON_BLOCKING_DATA`. Вместо этого установите `syncFullHistory: false`, чтобы пропустить тяжёлую старую историю, но сохранить сопоставления LID.
- Включите `antiBan: { typingSimulation: true }`: клиент показывает «печатает…» перед текстом и выдерживает паузу, зависящую от длины сообщения, а также ставит `markOnlineOnConnect: false`, `emitOwnEvents: false` и игнорирует статусы через `shouldIgnoreJid: (jid) => jid === 'status@broadcast'`.
- Ни одна настройка не исключает бан полностью: соблюдайте правила WhatsApp и не отправляйте нежелательные сообщения.

## 3. Прокси (`agent` и `fetchAgent`)

Направляйте WebSocket-трафик и загрузку/скачивание медиа через прокси с помощью `socketConfig`:

```ts
import { HttpsProxyAgent } from 'https-proxy-agent';
import { createClient } from 'arbuz-baileys';

const proxy = new HttpsProxyAgent(process.env.HTTPS_PROXY!);

const client = await createClient({
  sqlitePath: './data/bot.sqlite',
  socketConfig: {
    agent: proxy,
    fetchAgent: proxy,
  },
});
```

## 4. Сокрытие секретов в логах

Всегда передавайте `createLogger()` в `socketConfig.logger`. Он автоматически скрывает `creds`, `keys`, `noiseKey`, `pairingEphemeralKeyPair`, `signedIdentityKey`, `signedPreKey`, `advSecretKey`, `routingInfo` и `backupToken`.

## 5. Корректное завершение (Docker / PM2 / systemd)

Перехватывайте `SIGINT` и `SIGTERM`, останавливайте роутер бота, сбрасывайте/закрывайте хранилища и вызывайте `client.close()` перед `process.exit(0)`:

```ts
process.on('SIGTERM', () => {
  bot.stop();
  messages.close();
  client.close();
  process.exit(0);
});
```
