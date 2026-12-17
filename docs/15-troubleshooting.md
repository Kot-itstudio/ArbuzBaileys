# Устранение неполадок

Сначала запустите встроенную диагностику окружения, чтобы проверить версию Node.js, необязательные peer-пакеты, `ffmpeg`, локальные каталоги и (с флагом `--online`) доступность актуальной версии WhatsApp Web:

```bash
npm run doctor
npm run doctor -- --online
```

## `405` Connection Rejected / устаревшая версия клиента

**Причина**: WhatsApp отклонил встроенный кортеж `version` как слишком старый.

**Решение**: получите последнюю ревизию WhatsApp Web динамически:

```ts
import { createClient, fetchLatestBaileysVersion } from 'arbuz-baileys';

const { version } = await fetchLatestBaileysVersion();
const client = await createClient({ sqlitePath: './data/bot.sqlite', socketConfig: { version } });
```

## `Connection Failure` во время Noise-рукопожатия

**Причины**:
- Временное ограничение частоты запросов по IP со стороны WhatsApp после быстрых повторных переподключений.
- Брандмауэр, корпоративный прокси или провайдер блокируют `wss://web.whatsapp.com/ws/chat`.
- Повреждённые учётные данные сессии.

**Решения**:
1. Подождите 15–60 минут перед повторной попыткой с того же IP или проверьте через другую сеть/прокси (`socketConfig.agent`).
2. Убедитесь, что второй процесс не использует тот же `sqlitePath` или `authDir`.

## `401 loggedOut` или `440 connectionReplaced`

- `401`: устройство было отвязано от WhatsApp на телефоне. Выполните повторное сопряжение, удалив сессию (или установите `resetOnLoggedOut: true`, если это намеренно).
- `440`: другой сокет открыт с теми же учётными данными. Остановите дублирующий процесс.

## `Bad MAC` / `Closing session` / ошибки расшифровки

**Причины**:
- Два процесса одновременно записывали в один и тот же `authDir`.
- В `shouldSyncHistoryMessage` были отключены все типы синхронизации, из-за чего не поступали начальные сопоставления LID.

**Решения**:
- Перейдите с `authDir` на `sqlitePath` (`useSqliteAuthState`).
- Оставьте `INITIAL_BOOTSTRAP` и `NON_BLOCKING_DATA` включёнными в `shouldSyncHistoryMessage`.
- Поднимите уровень логгера до `'warn'` (`createLogger({ level: 'warn' })`), чтобы заглушить безобидный отладочный шум ротации сессий Signal.

## Интерактивные кнопки или карусели не отображаются

- Отправляйте через `client.sendInteractive(jid, result.content)`, а не через `client.send()`.
- Помните, что iOS и WhatsApp Web ненадёжно отображают `nativeFlowMessage` от отправителей вне Business API. Используйте `sendInteractiveWithFallback(client, jid, built, { useFallback: true })` или поддерживайте ответы нумерованным текстом (`1`, `2`, `3`).
- Для каруселей медиа нужно предварительно загрузить с помощью `prepareWAMessageMedia()`.

## Ошибки `ffmpeg` или `sharp` в Sticker Studio

- Анимированные стикеры (GIF/MP4/WebM) требуют `ffmpeg` в `PATH` или `FFMPEG_PATH=/path/to/ffmpeg`.
- Статические изображения работают как с `sharp` (`npm install sharp`), так и с `ffmpeg`.
- Звуковые стикеры требуют аудио OGG Opus или MP4/M4A размером не более 1 МБ и длительностью до 30 секунд.

## Модуль `better-sqlite3` не найден или несовместимость нативного ABI

Установите `better-sqlite3`, соответствующий вашей текущей мажорной версии Node.js:

```bash
npm install better-sqlite3
# If upgrading Node.js major version:
npm rebuild better-sqlite3
```
