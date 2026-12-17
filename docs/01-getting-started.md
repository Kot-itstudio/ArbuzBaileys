# Начало работы

Это руководство описывает установку `arbuz-baileys`, выбор бэкенда для хранения данных аутентификации и привязку первого аккаунта WhatsApp с помощью QR-кода или 8-значного кода привязки.

## Системные требования

- **Node.js** `^22.12.0`, `^24.0.0` или `>=26.0.0` (нативный ESM).
- **Дополнительные инструменты среды выполнения**:
  - `ffmpeg` в `PATH` (или через `FFMPEG_PATH`) для конвертации анимированных/видеостикеров и транскодирования аудио в VoIP.
  - `better-sqlite3` для хранения сессий и сообщений в SQLite.
  - `sharp` для быстрой конвертации статических стикеров и генерации миниатюр прямо в процессе.
  - `baileys-voip` + `node-datachannel` для голосовых и видеозвонков.

## Установка

```bash
npm install arbuz-baileys
```

Устанавливайте необязательные peer-зависимости только для тех возможностей, которые вы включаете:

```bash
# Recommended for production bots (SQLite auth + fast image stickers)
npm install arbuz-baileys better-sqlite3 sharp

# Optional VoIP calls
npm install arbuz-baileys baileys-voip node-datachannel
```

## Выбор бэкенда аутентификации

Каждое подключённое устройство WhatsApp хранит ключи протокола Signal и учётные данные сессии. **Никогда не используйте одно хранилище аутентификации в двух одновременно работающих процессах** — параллельные изменения ключей Noise/Signal приведут к рассинхронизации сессии и ошибкам `badSession` или `Bad MAC`.

| Бэкенд | Опция | Для чего лучше всего подходит |
| --- | --- | --- |
| Мультифайловый JSON | `authDir: './auth/bot'` | Быстрые локальные эксперименты, отсутствие нативных зависимостей |
| SQLite (WAL + `BEGIN IMMEDIATE`) | `sqlitePath: './data/bot.sqlite'` | Продакшен-боты, атомарные обновления ключей, быстрый запуск |
| Пользовательский адаптер | `auth: { state, saveCreds, reset?, close? }` | Redis, PostgreSQL или зашифрованные внешние хранилища |

### Пример: аутентификация в SQLite (рекомендуется)

```ts
import { createClient, createLogger } from 'arbuz-baileys';

const client = await createClient({
  sqlitePath: './data/bot.sqlite',
  onQr: (qr) => console.log('Scan QR:', qr),
  socketConfig: {
    logger: createLogger({ level: 'warn' }),
    markOnlineOnConnect: false,
  },
});

await client.waitForOpen();
console.log('Connected as', client.socket.user?.id);
```

### Пример: 8-значный код привязки

Вместо сканирования QR-кода можно запросить код привязки по номеру телефона:

```ts
import { createClient, createLogger } from 'arbuz-baileys';

const client = await createClient({
  sqlitePath: './data/bot.sqlite',
  pairing: {
    phoneNumber: '+1 (555) 123-4567', // non-digits are stripped automatically
    onCode: (code) => console.log(`Enter code in WhatsApp: ${code.slice(0, 4)}-${code.slice(4)}`),
    onError: (err) => console.error('Pairing error:', err),
  },
  socketConfig: { logger: createLogger({ level: 'warn' }) },
});
```

На телефоне откройте **WhatsApp → Связанные устройства → Привязать устройство → Привязать по номеру телефона** и введите 8-символьный код.

## Перенос существующего `authDir` в SQLite

Если у вас уже есть привязанная мультифайловая сессия в `./auth/bot`, используйте `migrateAuthState` из Baileys (реэкспортируется в `arbuz-baileys`), чтобы скопировать учётные данные и ключи Signal в SQLite без повторного сканирования:

```ts
import { migrateAuthState, useMultiFileAuthState, useSqliteAuthState } from 'arbuz-baileys';

const legacy = await useMultiFileAuthState('./auth/bot');
const sqlite = await useSqliteAuthState({ dbPath: './data/bot.sqlite' });

const result = await migrateAuthState({ from: legacy.state, to: sqlite.state });
await sqlite.saveCreds();
sqlite.close();

console.log('Migrated:', result.counts, 'Verified:', result.verified);
```

## Фиксация или получение версии WhatsApp Web

WhatsApp периодически отклоняет устаревшие ревизии клиента с ошибкой HTTP/потока `405`. Если вы столкнулись с `405`, получайте актуальную ревизию при запуске:

```ts
import { createClient, fetchLatestBaileysVersion } from 'arbuz-baileys';

const { version } = await fetchLatestBaileysVersion();
const client = await createClient({
  sqlitePath: './data/bot.sqlite',
  socketConfig: { version },
});
```

## Что дальше

- [02-client-and-lifecycle.md](02-client-and-lifecycle.md) — Политики переподключения, `SendQueue` и вспомогательные методы клиента
- [11-building-bots.md](11-building-bots.md) — Создание структурированных ботов с помощью `createBot()`
