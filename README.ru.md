# ArbuzBaileys (RU)

Независимый форк [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) (**v7.2.3**) с типизированной обвязкой для разработки WhatsApp-ботов и сервисов автоматизации на Node.js.

Основная техническая документация ведётся на английском языке:
- [Главная страница README (EN)](README.md)
- [Полная документация `docs/` (EN)](docs/README.md)
- [7 полноценных example-ботов `examples/bots/`](examples/bots/README.md)

## Что входит в `arbuz-baileys`

- **Актуальное ядро `Baileys v7.2.3`**: `baileys-core` (Rust/WASM), `protococktail`, `libsignal@^7`, все патчи безопасности (`v7.0.2`, `v7.2.2`), SQLite auth state, звуковые стикеры, групповые статусы/история и Business chat assignments.
- **Модульные фичи** (можно импортировать из корня `'arbuz-baileys'` или точечно):
  - `arbuz-baileys/stickers` — встроенный движок стикеров (аналог `wa-sticker-formatter`: `full`/`crop`/`circle`/`rounded`, чистый TS WebP EXIF для `pack`/`author`/`emojis`, `stealSticker()`, анимированные и звуковые стикеры);
  - `arbuz-baileys/bot` — лёгкий роутер команд, middleware, гарды (`onlyGroup`, `onlyAdmin`, `onlyOwner`, `cooldown`), FSM-сессии и `ctx.ask()`;
  - `arbuz-baileys/stores` — in-memory, JSONL `FileMessageStore`, а также `SqliteMessageStore` и `SqliteDirectoryStore`;
  - `arbuz-baileys/groups`, `arbuz-baileys/channels`, `arbuz-baileys/business` — высокоуровневые менеджеры групп, каналов и WhatsApp Business;
  - `arbuz-baileys/calls` — опциональный мост к официальному `baileys-voip` (1:1 и групповые звонки, call links).

## Быстрый старт из репозитория

```bash
npm install
npm run bot:command
```

Для продакшна рекомендуется использовать `sqlitePath` (потребуется `npm install better-sqlite3`) вместо многофайлового `authDir`.
