# Ошибки и диагностика

## `Connection Failure` на этапе Noise handshake

Симптом: клиент не доходит до `open`, в логе `Error: Connection Failure`, иногда `closed: Connection Failure`.

Причины:

- временный лимит WhatsApp по IP после серии подключений;
- сеть/прокси блокирует WebSocket;
- повреждённая сессия.

Что делать:

1. Подождать 30–60 минут.
2. Сменить сеть (мобильный хотспот).
3. Проверить другой auth-каталог.
4. Включить `resetOnLoggedOut` только если готов потерять сессию.

## `405` при подключении

Обычно неверная версия клиента. В live-скриптах версия закреплена:

```ts
version: [2, 3000, 1049558099];
```

Для нового клиента используй `fetchLatestBaileysVersion()` и fallback.

## Кнопки не отображаются

- Отправляй через `client.sendInteractive()`, не `send`.
- Проверь Android: iPhone/Web могут не поддерживать.
- Убедись, что `content` — `interactiveMessage` или `listMessage`, а не обычный текст.
- `supportsInteractive()` всегда `false`; это не индикатор.

## Карусель без картинок

Медиа нужно загрузить заранее:

```ts
const media = await prepareWAMessageMedia(
  { image: { url } },
  { upload: client.socket.waUploadToServer },
);
```

И передать `media.imageMessage` в `header`.

## Медиа не скачивается

- Добавь `{ client }` в `downloadIncomingMedia`, чтобы перезапросить URL.
- Проверь `mimetype` и размер.
- Для view-once сначала разверни сообщение через `getIncomingMediaInfo`.

## Аудио/видео в smoke не отправляется

Нужен `ffmpeg`. Проверь:

```powershell
ffmpeg -version
```

На Windows скрипт ищет WinGet-пакет `Gyan.FFmpeg`. Если не нашёл — добавь `ffmpeg.exe` в `PATH`.

## `EADDRINUSE` / сессия занята

Один auth-каталог — один процесс. Останови бота перед запуском `--auth=./auth/smoke`.

## Групповой звонок зависает

- Запусти `--probe`.
- Проверь `startVoipGroupCall -> 0`.
- Если `-1` — не совпали длины PN/LID/device-массивов.
- Если `Call end ... 7/8` — проблема маршрутизации offer'а или устройств.
- Включи `--verbose --wasm-log`.
- Убедись, что используется `auth/caller`, а не занятая сессия бота.

## Утечка `Closing session: SessionEntry`

Это шум rc14 при закрытии Signal-сессий. На работу не влияет. Уровень логов можно поднять:

```ts
createLogger({ level: 'warn' });
```

## Проверка типов и тестов

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:coverage
```
