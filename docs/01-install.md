# Установка и первый запуск

## Требования

- Node.js `^22.12.0`, `^24.0.0` или `>=26.0.0`.
- npm 10+.
- Для отправки аудио и видео в live-скриптах нужен `ffmpeg` в `PATH` (или стандартная установка WinGet на Windows).
- Отдельный каталог auth на каждое устройство. Один auth-каталог нельзя одновременно использовать двумя процессами.

## Установка

### Как npm-пакет

```powershell
npm install arbuz-baileys
```

### Разработка в репозитории

```powershell
npm install
npm run patch
```

`npm run patch` применяет патч из `patches/` к `@paiavaliable/baileys-caller`. Автоматического `postinstall` нет: патч нужен только для dev-скриптов звонков и не входит в публикуемый пакет.

## Форк в репозитории

`arbuz-baileys` не зависит от `@whiskeysockets/baileys` из npm: исходники Baileys v7.0.0-rc14 уже лежат в `src/` и `WAProto/`. `npm install` поднимает workspace `packages/baileys-compat` — локальный shim с именем `@whiskeysockets/baileys`, через который `@paiavaliable/baileys-caller` (только dev-скрипты звонков) обращается к нашему форку. `npm run call` и `npm run groupcall` применяют патч и собирают проект автоматически (`precall`/`pregroupcall`); для `examples/10-group-call.ts` или прямого `npx tsx` сначала выполни:

```powershell
npm run build
```

## Первая авторизация

```ts
import { createClient, createLogger } from 'arbuz-baileys';

const client = await createClient({
  authDir: './auth/example',
  onQr: (qr) => console.log(qr),
  socketConfig: { logger: createLogger({ level: 'warn' }) },
});
```

Запусти файл через `tsx`:

```powershell
npx tsx examples/01-client.ts
```

В WhatsApp открой **Связанные устройства → Связать устройство** и отсканируй QR.

## Вход по коду

Вместо QR можно запросить восьмизначный код:

```ts
const client = await createClient({
  authDir: './auth/example',
  pairing: {
    phoneNumber: '79991234567',
    onCode: (code) => console.log('Код:', code),
    onError: (error) => console.error(error),
  },
});
```

Номер передаётся в любом формате, все нецифровые символы удаляются. Код запрашивается после открытия сокета. Если запрос не удался, следующий QR попробует снова.

## Проверка

Успешный вход — событие:

```ts
client.on('client.status', (event) => {
  if (event.status === 'open') console.log('Готово:', client.socket.user?.id);
});
```

## Куда сохраняется сессия

`authDir` содержит `creds.json` и ключи Signal. Это секреты. Каталог `auth/` уже в `.gitignore`, как и `.env`, `data/`, `dist/`, `coverage/`.

## Следующий шаг

- [Клиент и reconnect](02-client.md)
- [Отправка текста](03-text.md)
- [Примеры](../examples/README.md)
