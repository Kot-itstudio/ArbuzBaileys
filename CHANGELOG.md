# Журнал изменений

## 0.2.0

### Ядро и протокол
- Синхронизировано ядро Baileys с `v7.0.0-rc14` до **`v7.2.3`** (включая исправления безопасности из `v7.0.2` и `v7.2.2`).
- Внедрены `baileys-core`, `protococktail` и `libsignal@^7`; удалены устаревшие встроенные `WAProto/` и `whatsapp-rust-bridge`.
- Добавлена поддержка `useSqliteAuthState` и `migrateAuthState`, звуковые стикеры, помощники статуса/истории групп, события бизнес-агентов и назначения чатов (`agent.update`, `chat-assignment.update`), а также `requestWaWebVersion`.

### Клиент, хранилища и билдеры
- `createClient`: добавлены поддержка `sqlitePath` и пользовательского `AuthenticationState`, безопасный идемпотентный `close()`, очистка слушателей при переподключении, `status`, `stats()`, `waitForOpen()`, `withTyping()`, `withRecording()`, `waitForMessage()` (с фильтром `sender`), `broadcast()` и сокращения `reply`/`react`/`edit`/`deleteMessage`.
- `SendQueue`: добавлены `scope: 'per-chat' | 'global'`, `pendingCount`, `stats()` и `clear()` при завершении работы.
- `FileMessageStore`: исправлена сериализация `Uint8Array` при круговом преобразовании (PR #1) и общий бинарный кодек.
- Добавлены `createSqliteMessageStore`, `createSqliteDirectoryStore`, `createSqliteSessionStore` (с TTL), `createSqliteStores` (единый набор с одним соединением) и автоматическое создание отсутствующих родительских каталогов для путей SQLite.
- Добавлен `src/client/jid.ts` (`extractPhone`, `isSameUser`, `toPhoneJid`, `toLidJid`, `resolveJid`, `getSenderJid`).
- Расширен `src/messages/`: поддержка `quoted` во всех билдерах медиа, `buildAlbum`/`buildAlbumImage`/`buildAlbumVideo`, `buildEdit`, `buildDelete`, `buildPin`/`buildUnpin`, `buildForward`, `buildLocation`, `buildContact`/`buildContacts`, `buildEvent`, `buildGroupStatus`, `buildCopyCode`, `buildCallButton`, `buildLocationRequest`, `buildButtons`, `getPollVotes`, `getPollCreationInfo`, `getQuotedMessage`, `saveIncomingMedia`, определение медиа `isPtv`, извлечение текста отредактированных сообщений и `getInteractiveResponse`.
- Удалены захардкоженные личные URL/номера из `src/messages/rich.ts`, `scripts/live-smoke.ts` и `scripts/live-group-commands.ts`.

### Модульные возможности и VoIP
- Добавлена встроенная **Sticker Studio** (`arbuz-baileys/stickers`): `Sticker`, `Sticker.fromMessage()`, `StickerTypes`, инжектор WebP RIFF/EXIF на чистом TS (`injectStickerExif`, `readStickerExif`), `stealSticker` (с опциональным `convert: true`), анимированные и звуковые стикеры, а также альфа-маски PGM на чистом JS для `circle`/`rounded`-стикеров `ffmpeg`.
- Добавлены `GroupManager` (`arbuz-baileys/groups`), `ChannelManager` (`arbuz-baileys/channels`), `BusinessManager` (`arbuz-baileys/business`) и модульные `createBot` / `createRouter` + middleware + гарды (`cooldown`, `rateLimit`, `onlyGroup`, `onlyPrivate`, `onlyOwner`, `onlyAdmin`, `onlyBotAdmin`) + `askText`/`askChoice` + автоматический `/help` + FSM-сессии (`arbuz-baileys/bot`).
- VoIP перенесён с пропатченного `@paiavaliable/baileys-caller` + шима `packages/baileys-compat` на официальный `baileys-voip` (`arbuz-baileys/calls`).

### Примеры, диагностика и документация
- Добавлены 7 запускаемых примеров ботов в `examples/bots/` и CLI для диагностики окружения `npm run doctor`.
- Документация в `docs/` переписана на английском языке и добавлена конфигурация TypeDoc (`npm run build:docs`).

## 0.1.0

- Первый выпуск на основе Baileys `7.0.0-rc14`.
