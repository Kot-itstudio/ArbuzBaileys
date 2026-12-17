# ArbuzBaileys

Независимый TypeScript-форк [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) (**v7.2.3**), готовый к использованию «из коробки» и созданный для построения надёжных WhatsApp-ботов и сервисов автоматизации на Node.js.

`arbuz-baileys` сохраняет 100% совместимость с API Baileys (`makeWASocket`, `useMultiFileAuthState`, `useSqliteAuthState`, `proto`, `DisconnectReason`, `WASocket`), добавляя при этом устойчивый жизненный цикл клиента, очереди с ограничением частоты запросов для каждого чата, хранилища SQLite и JSONL, встроенную Sticker Studio (EXIF + анимированные + звуковые стикеры), высокоуровневые менеджеры групп/каналов/бизнеса, опциональный Bot Router с FSM-сессиями и официальную интеграцию звонков `baileys-voip`.

## Зачем ArbuzBaileys вместо «чистого» Baileys

| Возможность | Чистый Baileys | ArbuzBaileys (`arbuz-baileys`) |
| --- | --- | --- |
| Базовый протокол и безопасность | `v7.2.3` (`baileys-core`, `protococktail`) | Синхронизировано с `v7.2.3` + реэкспортированный корневой API |
| Жизненный цикл соединения | Ручной цикл переподключения на `connection.update` | `createClient()` с экспоненциальной задержкой, джиттером, очисткой сокета, `waitForOpen()` |
| Бэкенды авторизации | Ручная настройка | Подключаемые `authDir`, `sqlitePath` или собственный `AuthenticationState` |
| Ограничение исходящей частоты | Отсутствует | `SendQueue` (темп `global` или `per-chat` + отмена при `close()`) и `antiBan` (имитация набора текста) |
| DX и маршрутизация ботов | Свой `switch` по `messages.upsert` | Роутер `createBot()`, middleware, гарды, дедупликация, `ctx.ask()`, FSM-сессии |
| Стикеры и EXIF | Только сырой WebP-буфер | Встроенная `Sticker` studio (`full`/`crop`/`circle`/`rounded`), чистый на TS EXIF, `stealSticker()`, звуковые стикеры |
| Интерактивный и расширенный UI | Ручной proto и узлы `<biz>` | Типизированные билдеры (`quick_reply`, `cta_copy`, `cta_call`, `single_select`, `carousel`) + помощник fallback + `getInteractiveResponse()` |
| Хранилища и LID/PN | Своими силами | `MessageStore`, `FileMessageStore` (JSONL), `SqliteMessageStore`, `DirectoryStore`, `resolveJid()` |
| Звонки (VoIP) | Отдельная настройка | Опциональный мост `createVoipManager()` на базе `baileys-voip` |

## Архитектура

```mermaid
flowchart TB
    App["Ваш бот / сервис"] --> Bot["arbuz-baileys/bot (роутер, middleware, гарды, FSM)"]
    App --> Managers["Менеджеры: groups / channels / business / stickers / calls"]
    App --> Builders["Билдеры сообщений и парсеры входящих"]
    Bot --> Client["createClient (жизненный цикл, backoff, SendQueue, presence, waitForMessage)"]
    Managers --> Client
    Builders --> Client
    Client --> Core["Ядро Baileys v7.2.3 (Socket, Signal, маппинг LID, SQLite/File Auth)"]
    Core --> Native["baileys-core (Rust/WASM) + protococktail + libsignal"]
```

## Модульные импорты возможностей

Импортируйте всё из `'arbuz-baileys'` или выбирайте только нужные модули возможностей:

- `arbuz-baileys` — полный пакет (Baileys `v7.2.3` + клиент + все модули возможностей)
- `arbuz-baileys/stickers` — `Sticker`, `StickerTypes`, `createSticker`, `stealSticker`, `injectStickerExif`, `readStickerExif`
- `arbuz-baileys/bot` — `createBot`, `onlyGroup`, `onlyPrivate`, `onlyAdmin`, `onlyBotAdmin`, `onlyOwner`, `cooldown`, хранилища сессий
- `arbuz-baileys/stores` — `createMessageStore`, `createFileMessageStore`, `createSqliteMessageStore`, `createDirectoryStore`, `createSqliteDirectoryStore`
- `arbuz-baileys/messages` — текст, медиа, альбомы, интерактивные сообщения, rich-сообщения, геолокация, контакты, события и парсеры входящих сообщений
- `arbuz-baileys/groups` — `createGroupManager` (кэшированные метаданные, модерация, `mentionAll`, статус группы, история группы)
- `arbuz-baileys/channels` — `createChannelManager` (создание Newsletter, посты, реакции, метаданные)
- `arbuz-baileys/business` — `createBusinessManager` (каталог, товары, метки, бизнес-агенты и назначение чатов)
- `arbuz-baileys/calls` — `createVoipManager` (опциональный мост `baileys-voip` для звонков 1:1, групповых звонков, ссылок на звонок)

## Требования

- **Node.js**: `^22.12.0`, `^24.0.0` или `>=26.0.0`
- **Опциональные peer-зависимости** (устанавливайте только то, что используете):
  - `better-sqlite3` — для авторизации через `sqlitePath` и хранилищ SQLite
  - `sharp` (и/или `ffmpeg` в `PATH`) — для конвертации изображений/видео/анимированных стикеров
  - `baileys-voip` + `node-datachannel` — для голосовых/видеозвонков

## Установка

```bash
npm install arbuz-baileys
```

С дополнительными возможностями:

```bash
# Production SQLite auth & stores + Sticker Studio
npm install arbuz-baileys better-sqlite3 sharp

# With VoIP calls
npm install arbuz-baileys baileys-voip node-datachannel
```

## Быстрый старт за 60 секунд

```ts
import { createClient, createBot, createLogger } from 'arbuz-baileys';

const client = await createClient({
  sqlitePath: './data/session.sqlite', // or authDir: './auth/bot'
  onQr: (qr) => console.log('Scan QR:', qr),
  socketConfig: { logger: createLogger({ level: 'warn' }) },
});

const bot = createBot(client);

bot.command('ping', async (ctx) => {
  await ctx.reply('pong!');
});

bot.command('ask', async (ctx) => {
  const answer = await ctx.ask('What is your name?');
  await ctx.reply(`Hello, ${answer.message?.conversation ?? 'friend'}!`);
});
```

## Матрица поддержки возможностей

| Возможность | Android | iPhone | Web | Примечания |
| --- | --- | --- | --- | --- |
| Текст, ответы, упоминания, превью ссылок | ✅ | ✅ | ✅ | Стандартные сообщения + `buildContextInfo` |
| Редактирование, удаление, закрепление, пересылка, реакции, опросы | ✅ | ✅ | ✅ | Включает агрегацию `getPollVotes()` |
| Изображения, видео, PTV, аудио/PTT, документы, альбомы | ✅ | ✅ | ✅ | Включает исправления групповых альбомов из `v7.2.2` |
| Стикеры, EXIF-паки, анимированные и звуковые стикеры | ✅ | ✅ | ✅ | Встроенный `arbuz-baileys/stickers` + звуковые стикеры из `v7.2.2` |
| Просмотр один раз (изображения, видео, голосовые заметки) | ✅ | ✅ | ✅ | Исходящие и `downloadIncomingMedia()` |
| Интерактивные (`quick_reply`, `single_select`, `carousel`, `cta_copy`) | ✅ | ⚠️ | ⚠️ | Используйте `sendInteractiveWithFallback()` для клиентов не на Android |
| Статус группы и публикация истории группы | ✅ | ✅ | ✅ | Синхронизировано из Baileys `v7.2.x` |
| Каналы (Newsletters) и назначение бизнес-чатов | ✅ | ✅ | ✅ | Синхронизировано из Baileys `v7.2.2` |
| VoIP-звонки 1:1 и групповые, ссылки на звонок | ✅ | ✅ | ✅ | Через `baileys-voip` (`arbuz-baileys/calls`) |

## Примеры ботов

Семь готовых к запуску ботов, построенных по production-паттернам, находятся в [`examples/bots/`](examples/bots/README.md):

- `npm run bot:command` — роутер команд, middleware, cooldown-ы, гард владельца, `ctx.ask()`, опросы
- `npm run bot:menu` — интерактивный FSM магазина/поддержки с кнопками, списками, каруселями и режимом `--fallback`
- `npm run bot:group` — модератор группы (приветствие/прощание, анти-инвайт, `/kick`, `/promote`, `/tagall`, `/status`, разрешение LID/PN)
- `npm run bot:sticker` — Sticker Studio (crop/circle/rounded, `/steal` EXIF, `/exif`, звуковые стикеры, альбомы, сохранение view-once)
- `npm run bot:sqlite` — SQLite-авторизация + автомиграция из `authDir` + `SqliteMessageStore` и `SqliteDirectoryStore`
- `npm run bot:channel` — каналы/Newsletters + бизнес-каталог, агенты и назначение чатов
- `npm run bot:voip` — VoIP-автоответчик / плеер / групповые звонки через `baileys-voip`

## Документация

Полная документация находится в [`docs/README.md`](docs/README.md).

## Безопасность

Никогда не коммитьте файлы `auth/`, `data/`, `*.sqlite` или `.env`. `.gitignore` уже исключает их, а `createLogger()` скрывает ключи Signal, `creds`, `noiseKey`, `advSecretKey` и `routingInfo`.

## Лицензия

MIT. См. [LICENSE](LICENSE), [LICENSE-BAILEYS](LICENSE-BAILEYS) и [NOTICE](NOTICE).
