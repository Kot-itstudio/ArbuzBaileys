# Групповые звонки (экспериментально)

Групповые звонки — самая нестабильная часть. Baileys их не поддерживает. В проекте есть обходной путь через VoIP WASM из `@paiavaliable/baileys-caller`, но end-to-end live-проверка пока не завершена.

Статус: ⚠️ **не подтверждено полностью на живых устройствах**.

## Что уже работает

- Поиск group-call entry point в WASM (`startVoipGroupCall`).
- Сбор участников группы: PN, LID и устройства.
- Старт звонка через `callGroup()`.
- Формирование `<offer>` с `call-id`, `call-creator`, `group-jid`.
- Отправка offer'а на `<callId>@call` (сервер сам раздаёт его группе).
- Заготовка входа в звонок `joinGroupCall()`.

## Что не подтверждено

- Реальный звук в группе.
- Вход в чужой групповой звонок.
- Видео.
- Waiting room.
- iPhone/Web.

## Команды

```powershell
npm run groupcall -- --group=https://chat.whatsapp.com/<code> --probe
npm run groupcall -- --group=120363428922174921@g.us --audio=./music.mp3 --duration=30
npm run groupcall -- --listen --autojoin
```

| Флаг                      | Назначение                                 |
| ------------------------- | ------------------------------------------ |
| `--group=<jid\|url>`      | группа                                     |
| `--probe`                 | только подключиться и проверить WASM API   |
| `--audio=<path\|silence>` | аудио                                      |
| `--duration=<sec>`        | длительность                               |
| `--auth=<dir>`            | auth-каталог, по умолчанию `./auth/caller` |
| `--listen`                | слушать входящие call-узлы                 |
| `--autojoin`              | попробовать войти в следующий group-offer  |
| `--verbose`               | сырой сигналинг                            |
| `--wasm-log`              | внутренние логи VoIP WASM                  |

`--probe` никого не звонит. Начни с него.

## Как это устроено

### Старт

```ts
const call = await caller.callGroup(groupJid, {
  audioSource: './music.mp3',
  durationMs: 30_000,
});
```

Внутри:

1. `groupMetadata(groupJid)`.
2. Исключение себя из списка.
3. `getUSyncDevices(..., false, false)` для устройств.
4. Три выровненных массива:
   - `pnUserJids[i]` — `...@s.whatsapp.net`;
   - `lidUserJids[i]` — `...@lid`;
   - `deviceJidsCsv[i]` — устройства участника через запятую.
5. `startVoipGroupCall(...)`.

Массивы должны быть одинаковой длины. Иначе WASM возвращает `-1` (`Mismatch in participant arrays sizes`).

Успешный старт возвращает `0` и логирует:

```text
ACTION start_precall with N peers
send Offer to <callId>@call
EVENT: Call offer sent
```

### Offer

Group-offer содержит:

- `call-id`;
- `call-creator`;
- `group-jid`;
- `joinable`;
- `scheduled-id`;
- `lightweight`;
- `waiting_room`;
- узел `group_info` с участниками.

Адресат — `<callId>@call`, не группа и не устройство. Старый bridge превращал `@call` в `@s.whatsapp.net` и терял offer. Это исправлено.

### Вход

`joinGroupCall(context)` передаёт в `joinVoipOngoingCall`:

- `callId`;
- `callCreatorJid`;
- `initialPeerJid`;
- список PN/LID/устройств;
- `groupJid`;
- `initialGroupTransactionId`;
- `isLightweight`;
- `scheduledId`.

Контекст берётся из входящего `<offer>` и `<group_info>`. Без реального входящего offer'а проверить вход нельзя.

## Прямое использование SDK

```ts
import { VoipClient } from '@paiavaliable/baileys-caller';

const caller = new VoipClient({ authDir: './auth/caller' });
await caller.connect();

const call = await caller.callGroup('120363428922174921@g.us', {
  audioSource: 'silence',
  durationMs: 30_000,
});

call.on('ended', (reason) => console.log(reason));
await call.waitForEnd();
caller.disconnect();
```

`callApis()` возвращает список доступных WASM-методов. `groupCallSupported()` проверяет наличие `startVoipGroupCall`.

## Диагностика

- `onSignaling` — направление, тег, peer, call-id.
- `onCallNode` — сырой входящий `<call>`.
- `onVoipLog` — строки VoIP WASM.
- `WA_VOIP_DEBUG=1` — подробный вывод устройств.
- `WA_DUMP_OFFER=path` — сохранить offer в бинарном виде.

## Ограничения

- Один auth-каталог — один процесс.
- Для группы с `addressingMode: lid` нужны LID-списки и LID-устройства.
- Пакет SDK патчится через `patch-package`; патч применяется командой `npm run patch` (или `npx patch-package`). `npm run call`/`npm run groupcall` делают это сами. Сам SDK импортирует Baileys из `@whiskeysockets/baileys` — этот путь в репозитории ведёт на локальный shim `packages/baileys-compat`, переэкспортирующий форк из `dist/baileys.js`, поэтому shim работает только после сборки: `npm run call`/`npm run groupcall` собирают проект сами, для прямого `npx tsx` нужен `npm run build`.
- Если WhatsApp отвечает `Connection Failure` на этапе Noise handshake, это не код: подожди или смени сеть/IP.
- Групповой звонок может завершиться кодом `7/8` при неверной маршрутизации или пустом списке устройств.

## Пример

`examples/10-group-call.ts`, `scripts/live-group-call.ts`.
