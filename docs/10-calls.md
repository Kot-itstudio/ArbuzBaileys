# Звонки

## Входящие звонки

Baileys отдаёт событие `call`:

```ts
client.on('call', (calls) => {
  for (const call of calls) {
    console.log(call.id, call.from, call.status);
  }
});
```

`status`: `offer`, `ringing`, `accept`, `reject`, `terminate`, `timeout`.

### Ручное отклонение

```ts
client.on('call', (calls) => {
  for (const call of calls) {
    if (call.status === 'offer') void client.rejectCall(call);
  }
});
```

### Автоотклонение

```ts
const client = await createClient({
  authDir: './auth/example',
  calls: { autoReject: true },
});
```

Клиент сам отклоняет каждый `offer`, но событие `call` всё равно приходит. Повторные offer'ы с тем же `id` игнорируются.

## Исходящие 1:1 звонки

Baileys не умеет инициировать звонки. Для этого используется отдельный пакет `@paiavaliable/baileys-caller`, который поднимает VoIP WASM из WhatsApp Web и проигрывает аудио.

```powershell
npm run call -- --to=79991234567 --audio=./music.mp3
npm run call -- --to=79991234567 --audio=./music.mp3 --duration=30
npm run call -- --to=79991234567 --pair=79991234567
```

- `--audio` — MP3/WAV/OGG или `silence`.
- Без `--duration` скрипт завершает звонок через 2 секунды после конца трека.
- `--pair` запрашивает код, если `auth/caller` ещё не привязан.
- Один auth-каталог — один процесс.

Подробности и флаги — `npm run call -- --help`.

## Отдельное устройство

`auth/caller` — отдельная привязка. Это удобно: бот и звонки не мешают друг другу. Если хочешь использовать сессию бота, укажи `--auth=./auth/smoke`, но только когда бот остановлен.

## Ограничения

- Скрипт умеет только 1:1 голосовые звонки.
- Музыка не зацикливается.
- Видеозвонки не поддерживаются.
- Состояние звонка зависит от WASM-сборки пакета.

## Пример

`examples/09-calls.ts`.
