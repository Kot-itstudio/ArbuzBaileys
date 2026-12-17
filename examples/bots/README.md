# Примеры ботов

Запускаемые WhatsApp-боты, построенные по production-паттернам на `ArbuzBaileys`.

## Предварительные требования

1. Соберите проект или запускайте из корня репозитория через `tsx` (отдельный шаг сборки не требуется при использовании `npm run bot:*`).
2. Скопируйте `examples/.env.example` или при необходимости задайте переменные окружения:
   - `WA_PAIR_NUMBER` — для привязки с помощью 8-значного кода вместо QR.
   - `WA_OWNERS` — для команд, доступных только владельцу.
   - `WA_AUDIO` — для звуковых стикеров (`04-media-sticker-bot`) и воспроизведения аудио в звонках (`07-voip-responder-bot`).
3. Опциональные системные инструменты:
   - `ffmpeg` в `PATH` (или `FFMPEG_PATH`) — для анимированных/видеостикеров и транскодирования аудио в VoIP.
   - `node-datachannel` (`npm install node-datachannel`) — если вы запускаете `07-voip-responder-bot` в Node.js.

## Набор ботов

| Скрипт | Папка | Основные возможности |
| --- | --- | --- |
| `npm run bot:command` | `01-command-bot` | Авторизация по QR/коду привязки, роутер `createBot`, middleware, `cooldown`, `onlyOwner`, `ctx.ask()`, опросы |
| `npm run bot:menu` | `02-interactive-menu-bot` | Многошаговые FSM-сессии, быстрые ответы, меню-списки, карусели, кнопка копирования промокода, режим `--fallback` |
| `npm run bot:group` | `03-group-moderator-bot` | События приветствия/прощания, фильтр анти-инвайтов, `/kick`, `/promote`, `/demote`, `/tagall`, `/status`, разрешение LID/PN |
| `npm run bot:sticker` | `04-media-sticker-bot` | Встроенная студия `Sticker` (`full`/`crop`/`circle`/`rounded`), EXIF `/steal` и `/exif`, звуковые стикеры, альбомы, сохранение view-once |
| `npm run bot:sqlite` | `05-sqlite-persistent-bot` | `useSqliteAuthState`, `migrateAuthState`, `SqliteMessageStore`, `SqliteDirectoryStore`, `/history`, `/search` |
| `npm run bot:channel` | `06-channel-business-bot` | Каналы/Newsletters WhatsApp, бизнес-каталог, бизнес-агенты и назначение чатов (`agent.update`, `chat-assignment.update`) |
| `npm run bot:voip` | `07-voip-responder-bot` | Автоотклонение (`--mode=reject`) или автоответ (`--mode=answer`) через `baileys-voip`, `/call`, `/groupcall`, `/calllink` |
