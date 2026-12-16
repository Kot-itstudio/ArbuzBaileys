# ArbuzBaileys

Независимый форк [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) (v7.0.0-rc14) с типизированным слоем для Node.js: устойчивый клиент, билдеры сообщений, хранилища, входящие медиа, звонки и экспериментальные групповые звонки.

Исходники Baileys лежат внутри проекта (`src/` и `WAProto/`), а не в `node_modules`. Пакет не зависит от `@whiskeysockets/baileys` из npm и при этом сохраняет API Baileys: `makeWASocket`, `useMultiFileAuthState`, `proto`, `DisconnectReason` и остальное реэкспортируются из корня `arbuz-baileys`. Всё, что не покрыто нашим слоем, доступно через `client.socket`, а старый код Baileys можно переносить постепенно.

## Возможности

| Возможность                               | Android | iPhone | Web | Комментарий                                  |
| ----------------------------------------- | ------- | ------ | --- | -------------------------------------------- |
| Текст, ответы, упоминания                 | ✅      | ✅     | ✅  | обычные сообщения Baileys                    |
| Медиа: image/video/audio/document/sticker | ✅      | ✅     | ✅  | билдеры + `send`                             |
| Опросы, реакции, disappearing             | ✅      | ✅     | ✅  | стандартные сообщения                        |
| View-once                                 | ✅      | ✅     | ✅  | медиа и произвольный proto                   |
| Кнопки `quick_reply`                      | ✅      | —      | —   | `sendInteractive`                            |
| Список `single_select`                    | ✅      | —      | —   | `buildListMenu` / `buildSingleSelect`        |
| Карусель                                  | ✅      | —      | —   | до 10 карточек, до 3 кнопок                  |
| Rich menu                                 | ✅      | —      | —   | `buildRichMenu`                              |
| HTML UI                                   | ✅      | —      | —   | `buildHtml`                                  |
| Входящие звонки + автоотклонение          | ✅      | ✅     | ✅  | событие `call`                               |
| Исходящий 1:1 звонок                      | ✅      | —      | —   | отдельный WASM-стек, `npm run call`          |
| Групповой звонок                          | ⚠️      | —      | —   | экспериментально, live-проверка не завершена |

## Требования

- Node.js `^22.12.0`, `^24.0.0` или `>=26.0.0`.
- npm 10+.
- `ffmpeg` для live-скриптов с аудио/видео.

## Установка

### Как npm-пакет

```powershell
npm install arbuz-baileys
```

Пакет уже содержит собранный `dist` и `WAProto`; сторонний `@whiskeysockets/baileys` не требуется.

### Разработка в репозитории

```powershell
npm install
npm run patch
```

`npm run patch` применяет патч из `patches/` к `@paiavaliable/baileys-caller` (нужен только для dev-скриптов звонков, в публикуемый пакет не входит). `npm run call` и `npm run groupcall` сами запускают `patch` и `build` перед работой.

## Быстрый старт

```ts
import { createClient, createLogger, buildText } from 'arbuz-baileys';

const client = await createClient({
  authDir: './auth/example',
  onQr: (qr) => console.log('QR:', qr),
  socketConfig: { logger: createLogger({ level: 'warn' }) },
});

client.on('client.status', async (event) => {
  if (event.status !== 'open') return;
  const me = client.socket.user?.id;
  if (me) await client.send(me, buildText('Привет из ArbuzBaileys'));
});
```

Запуск примера из репозитория:

```powershell
npm run example -- examples/01-client.ts
```

## Документация

Полный набор — в [docs/README.md](docs/README.md).

Основные разделы:

- [Установка и авторизация](docs/01-install.md)
- [Клиент и reconnect](docs/02-client.md)
- [Текст](docs/03-text.md)
- [Медиа](docs/04-media.md)
- [Опросы, реакции, view-once](docs/05-extras.md)
- [Кнопки, списки, карусели](docs/06-interactive.md)
- [Rich menu и HTML](docs/07-rich.md)
- [Входящие и медиа](docs/08-incoming.md)
- [Хранилища](docs/09-stores.md)
- [Звонки](docs/10-calls.md)
- [Групповые звонки](docs/11-group-calls.md)
- [Скрипты](docs/12-scripts.md)
- [Перенос с Baileys](docs/13-migration.md)
- [Ошибки](docs/14-troubleshooting.md)

## Примеры

В [examples/](examples/README.md) лежат запускаемые файлы:

| Файл                | Что показывает                          |
| ------------------- | --------------------------------------- |
| `01-client.ts`      | клиент, QR, статусы, reconnect          |
| `02-text.ts`        | текст, ответ, упоминания, ссылка        |
| `03-media.ts`       | image/video/audio/document/sticker      |
| `04-interactive.ts` | кнопки, список, CTA, карусель           |
| `05-rich.ts`        | rich menu и HTML                        |
| `06-extras.ts`      | опрос, реакция, view-once, disappearing |
| `07-incoming.ts`    | входящие и скачивание медиа             |
| `08-stores.ts`      | файловый store и directory              |
| `09-calls.ts`       | автоотклонение звонков                  |
| `10-group-call.ts`  | экспериментальный групповой звонок      |

Запуск:

```powershell
npm run example -- examples/02-text.ts
```

## Структура

```text
src/
  Defaults/, Signal/, Socket/, Types/, Utils/, WABinary/, WAM/, WAUSync/
               форк Baileys 7.0.0-rc14 (исходники из upstream)
  baileys.ts   публичный API самого Baileys (реэкспорт upstream)
  client/      createClient, reconnect, очередь, logger, envelope
  messages/    текст, медиа, extras, interactive, rich, incoming
  store/       message store, file store, directory
  index.ts     публичный API пакета: Baileys + наш слой
WAProto/       сгенерированный proto Baileys (реэкспортируется из src)
packages/
  baileys-compat/  локальный shim с именем @whiskeysockets/baileys для dev-скриптов
examples/      запускаемые примеры
docs/          документация на русском
scripts/       live-проверки на реальном аккаунте
tests/         vitest
patches/       патчи WASM-пакета звонков (только dev)
.github/       CI workflow
CHANGELOG.md   история версий
```

`packages/baileys-compat` — не отдельная зависимость из npm, а локальный workspace-пакет с именем `@whiskeysockets/baileys`, который переэкспортирует собранный форк (`dist/baileys.js`). Он нужен только для `@paiavaliable/baileys-caller`, который в рантайме ищет именно этот импорт. В `node_modules/@whiskeysockets/baileys` лежит ссылка на него, а не сторонний пакет. `npm run call` и `npm run groupcall` сами применяют патч и собирают проект; при прямом запуске `npx tsx` или `examples/10-group-call.ts` сначала нужны `npm run patch` и `npm run build`.

## Скрипты

```powershell
npm run smoke       # живая проверка UI и медиа
npm run group       # команды в группе
npm run call        # исходящий 1:1 звонок
npm run groupcall   # экспериментальный групповой звонок
npm run patch       # применить патч к @paiavaliable/baileys-caller
npm run typecheck
npm run lint
npm test
npm run build
npm run test:coverage
npm run check       # typecheck + lint + test + build
```

Подробности — [docs/12-scripts.md](docs/12-scripts.md).

## Групповые звонки: честный статус

Групповой звонок реализован через `startVoipGroupCall` из WhatsApp Web WASM. Старт доходит до формирования offer'а и отправки на `<callId>@call`, но полный сценарий «звонок → слышно звук → вход второго участника» на живых устройствах пока не подтверждён. Вход в чужой звонок (`joinGroupCall`) реализован, но требует реального входящего group-offer'а для проверки.

Не считай это production-функцией. Подробности, ограничения и диагностика — [docs/11-group-calls.md](docs/11-group-calls.md).

## Безопасность

Не логируй `auth/`, ключи и `.env`. В `.gitignore` уже включены:

```text
auth/
data/
.env
*.log
```

`createLogger()` редактирует поля creds, keys, noiseKey, advSecretKey и другие секреты.

## Лицензия

MIT. См. `LICENSE`, `LICENSE-BAILEYS` (лицензия upstream Baileys) и `NOTICE` (атрибуция форка и список локальных изменений upstream-файлов).
