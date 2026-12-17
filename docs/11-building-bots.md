# Создание ботов с помощью `arbuz-baileys/bot`

`createBot()` предоставляет лёгкий типобезопасный маршрутизатор команд, цепочку middleware, проверки прав, дедупликацию сообщений и хранилище FSM-сессий, не лишая вас доступа к `client` и `client.socket`.

## Настройка маршрутизатора

```ts
import { createClient } from 'arbuz-baileys';
import {
  cooldown,
  createBot,
  createRouter,
  createSqliteSessionStore,
  onlyAdmin,
  onlyGroup,
  onlyOwner,
  rateLimit,
} from 'arbuz-baileys/bot';
import { createGroupManager } from 'arbuz-baileys/groups';

interface MySession {
  step: 'idle' | 'awaiting_email';
}

const client = await createClient({ sqlitePath: './data/bot.sqlite' });
const groups = createGroupManager(client);

const bot = createBot<MySession>(client, {
  prefixes: ['/', '!'],
  ignoreFromMe: true,
  ignoreStatusBroadcast: true,
  sessions: await createSqliteSessionStore<MySession>({ dbPath: './data/bot.sqlite' }),
});
```

## Middleware и обработка ошибок

```ts
bot.use(async (ctx, next) => {
  const start = Date.now();
  await next();
  if (ctx.command) {
    console.log(`/${ctx.command} handled in ${Date.now() - start}ms`);
  }
});

bot.catch((error, ctx) => {
  console.error('Bot error:', error);
  if (ctx) void ctx.reply('Internal error while processing your request.');
});
```

## Примитивы маршрутизации

- **`bot.command(names, [meta], ...guards, handler)`**: сопоставляет `/ping` или `!ping`, заполняет `ctx.command`, `ctx.args`, `ctx.rawArgs`. Необязательный `meta` (`{ description, usage, category, hidden }`) используется в `bot.commands()` и `bot.formatHelp()`.
- **`createRouter()` + `bot.useRouter(router)`**: позволяет разделить крупных ботов на модульные роутеры возможностей с собственной областью действия middleware.
- **`bot.hears(pattern, ...guards, handler)`**: сопоставляет точные строки или `RegExp` с `ctx.text`.
- **`bot.action(idOrPattern, ...guards, handler)`**: сопоставляет нажатия интерактивных кнопок/списков/native-flow через `ctx.interactive?.id`.
- **`bot.onMedia(kind | 'any', ...guards, handler)`**: сопоставляет входящие `image`, `video`, `audio`, `document`, `sticker` или `'any'`.
- **`bot.onReaction(handler)` / `bot.onGroupParticipants(handler)` / `bot.onCall(handler)` / `bot.onPollUpdate(handler)`**: хуки событий, автоматически очищаемые при `bot.stop()`.
- **`bot.onMessage(handler)`**: маршрут по умолчанию, если ни один из предыдущих маршрутов не сработал.

## Проверки (guards)

```ts
bot.command('ban', onlyGroup(), onlyAdmin(groups), async (ctx) => {
  // Guaranteed to run inside a group and only for group admins
});

bot.command('shutdown', onlyOwner(['15551234567']), async (ctx) => {
  await ctx.reply('Shutting down...');
  bot.stop();
  client.close();
});

bot.command('roll', cooldown(5000, { message: 'Wait {seconds}s before rolling again.' }), async (ctx) => {
  await ctx.reply(`Rolled: ${Math.ceil(Math.random() * 6)}`);
});

bot.command('chat', rateLimit({ max: 5, windowMs: 10_000, scope: 'sender' }), async (ctx) => {
  await ctx.react('👍');
});
```

## Встроенные диалоги (`ctx.ask`, `ctx.askText`, `ctx.askChoice`) и сессии

В групповых чатах `ctx.ask()` автоматически фильтрует ответы так, чтобы они приходили от вызвавшего `ctx.sender` (передайте `{ anySender: true }`, чтобы принимать ответы любого участника):

```ts
bot.command('register', async (ctx) => {
  const email = await ctx.askText('Please send your email address (or /cancel):', {
    timeoutMs: 30_000,
    validate: (text) => (text.includes('@') ? true : 'That does not look like an email.'),
  });
  if (!email) return;

  const plan = await ctx.askChoice('Select your plan:', ['Starter', 'Pro']);
  await ctx.setSession({ step: 'idle' });
  await ctx.reply(`Registered ${email} (${plan?.value ?? 'none'})`);
});
```

Вспомогательные сокращения, доступные в каждом `ctx`: `ctx.quoted`, `ctx.targetMessage`, `ctx.downloadMedia()`, `ctx.resolvePhone()`, `ctx.edit()` и `ctx.unsend()`.

Полные реализации с несколькими ботами смотрите в [`examples/bots/`](../examples/bots/README.md).
