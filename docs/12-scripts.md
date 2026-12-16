# Скрипты

Все live-скрипты запускаются через `tsx` и используют реальный WhatsApp. `npm run call` и `npm run groupcall` автоматически применяют патч и собирают проект (`precall`/`pregroupcall` → `npm run patch && npm run build`), потому что `@paiavaliable/baileys-caller` загружает форк через локальный shim `packages/baileys-compat`, который смотрит на `dist/baileys.js`. При прямом запуске через `npx tsx` (и для `examples/10-group-call.ts`) `npm run patch` и сборку нужно выполнить вручную.

## `npm run smoke`

```powershell
npm run smoke -- --pair=79991234567
```

Отправляет самому себе:

- кнопки `quick_reply`;
- список `single_select`;
- карусель из двух карточек;
- rich menu;
- rich carousel;
- HTML UI;
- изображение;
- документ;
- голосовое, видео и стикер (если найден `ffmpeg`);
- ответ на собственное сообщение.

Проверяет proto до отправки. После запуска открой чат «Ты» на телефоне.

Без `--pair` показывает QR. Номер также можно передать через `WA_PAIR_NUMBER`.

## `npm run group`

```powershell
npm run group -- --pair=79991234567
```

Демонстрация групповых команд: текст, медиа, интерактив, store, directory. Нужен JID группы или invite-ссылка.

## `npm run call`

```powershell
npm run call -- --to=79991234567 --audio=./music.mp3
npm run call -- --to=79991234567 --pair=79991234567
```

Исходящий 1:1 звонок. Подробности — [10-calls.md](10-calls.md).

## `npm run groupcall`

```powershell
npm run groupcall -- --group=https://chat.whatsapp.com/<code> --probe
npm run groupcall -- --group=<jid> --audio=./music.mp3 --duration=30
npm run groupcall -- --listen --autojoin
```

Экспериментальный групповой звонок. Подробности — [11-group-calls.md](11-group-calls.md).

## Переменные окружения

| Переменная       | Где используется         |
| ---------------- | ------------------------ |
| `WA_PAIR_NUMBER` | `smoke`, `group`         |
| `WA_AUTH_DIR`    | примеры                  |
| `WA_TO`          | примеры                  |
| `WA_GROUP`       | пример группового звонка |
| `WA_CALLER_AUTH` | пример группового звонка |
| `WA_VOIP_DEBUG`  | отладка WASM             |
| `WA_DUMP_OFFER`  | сохранить offer          |

## Требования

- `ffmpeg` в `PATH` для аудио/видео в `smoke`.
- `auth/caller` для звонков.
- `npm run patch` и `npm run build` для прямого запуска `call`/`groupcall`/`examples/10-group-call.ts` через `tsx` (через npm-скрипты они выполняются автоматически).
- Один сокет на auth-каталог.
