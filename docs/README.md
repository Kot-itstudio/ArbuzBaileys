# Документация ArbuzBaileys

Добро пожаловать в техническую документацию `arbuz-baileys` (построен на **Baileys v7.2.3**).

## Руководства

| Руководство | Рассматриваемые темы |
| --- | --- |
| [01-getting-started.md](01-getting-started.md) | Установка, опциональные peer-зависимости, QR или код привязки (Pairing Code), авторизация Multi-file или SQLite и миграция |
| [02-client-and-lifecycle.md](02-client-and-lifecycle.md) | `createClient()`, классификация отключений, backoff, `SendQueue`, `withTyping()`, `waitForMessage()`, `broadcast()` |
| [03-messaging-and-builders.md](03-messaging-and-builders.md) | Текст, ответы, упоминания, превью ссылок, опросы и агрегация голосов, реакции, edit/delete/pin, геолокации, контакты, события |
| [04-media-and-albums.md](04-media-and-albums.md) | Изображения, видео, видеозаметки PTV, голосовые заметки PTT, документы, альбомы, view-once |
| [05-stickers-and-exif.md](05-stickers-and-exif.md) | Встроенная Sticker Studio (`arbuz-baileys/stickers`), режимы обрезки, метаданные EXIF на чистом TS, анимированные и звуковые стикеры, `stealSticker()` |
| [06-interactive-and-rich-ui.md](06-interactive-and-rich-ui.md) | Быстрые ответы, списки, карусели, CTA copy/call/URL, узлы `<biz>`, стратегия fallback, `getInteractiveResponse()`, Rich/HTML UI |
| [07-incoming-and-jid-resolution.md](07-incoming-and-jid-resolution.md) | `messages.upsert`, `unwrapMessage()`, потоковая загрузка медиа, адресация LID vs PN и `resolveJid()` |
| [08-groups-and-channels.md](08-groups-and-channels.md) | `GroupManager`, модерация, `mentionAll()`, статус и история группы, каналы / Newsletters |
| [09-business-features.md](09-business-features.md) | Бизнес-профили, каталоги, товары, метки, агенты и назначение чатов (`agent.update`, `chat-assignment.update`) |
| [10-stores-and-persistence.md](10-stores-and-persistence.md) | `MessageStore`, JSONL `FileMessageStore`, `SqliteMessageStore`, `DirectoryStore`, `SqliteDirectoryStore` |
| [11-building-bots.md](11-building-bots.md) | Роутер `createBot()`, конвейер middleware, гарды, cooldown-ы, FSM-сессии, `ctx.ask()` |
| [12-voip-and-calls.md](12-voip-and-calls.md) | Автоотклонение звонков, интеграция `baileys-voip` (`arbuz-baileys/calls`), звонки 1:1 и групповые, ссылки на звонок |
| [13-production-and-security.md](13-production-and-security.md) | Резервные копии авторизации, прокси (`agent`/`fetchAgent`), редактирование логов, антибан-паузы, остановка Docker/PM2 |
| [14-migration-from-baileys.md](14-migration-from-baileys.md) | Миграция с `@whiskeysockets/baileys` v6/v7 и `wa-sticker-formatter` |
| [15-troubleshooting.md](15-troubleshooting.md) | Коды ошибок (`401`, `403`, `405`, `411`, `428`, `500`, `515`), ошибки Noise, `Bad MAC`, проблемы с `ffmpeg`/SQLite |

## Справочник API

Запустите `npm run build:docs`, чтобы сгенерировать API-документацию в формате Markdown из исходников TypeScript в `docs/api/`.
