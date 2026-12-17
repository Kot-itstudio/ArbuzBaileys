# Building Bots with `arbuz-baileys/bot`

`createBot()` provides a lightweight, type-safe command router, middleware chain, permission guards, message deduplication, and FSM session storage without locking you out of `client` or `client.socket`.

## Router Setup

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

## Middleware & Error Handling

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

## Routing Primitives

- **`bot.command(names, [meta], ...guards, handler)`**: matches `/ping` or `!ping`, populates `ctx.command`, `ctx.args`, `ctx.rawArgs`. Optional `meta` (`{ description, usage, category, hidden }`) feeds `bot.commands()` and `bot.formatHelp()`.
- **`createRouter()` + `bot.useRouter(router)`**: split large bots into modular feature routers with scoped middleware.
- **`bot.hears(pattern, ...guards, handler)`**: matches exact strings or `RegExp` against `ctx.text`.
- **`bot.action(idOrPattern, ...guards, handler)`**: matches interactive button/list/native-flow clicks via `ctx.interactive?.id`.
- **`bot.onMedia(kind | 'any', ...guards, handler)`**: matches incoming `image`, `video`, `audio`, `document`, `sticker`, or `'any'`.
- **`bot.onReaction(handler)` / `bot.onGroupParticipants(handler)` / `bot.onCall(handler)` / `bot.onPollUpdate(handler)`**: event hooks automatically cleaned up on `bot.stop()`.
- **`bot.onMessage(handler)`**: catch-all route when no previous route matched.

## Guards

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

## Inline Conversations (`ctx.ask`, `ctx.askText`, `ctx.askChoice`) & Sessions

In group chats, `ctx.ask()` automatically filters replies to the invoking `ctx.sender` (pass `{ anySender: true }` to accept any participant):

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

Helper shortcuts on every `ctx`: `ctx.quoted`, `ctx.targetMessage`, `ctx.downloadMedia()`, `ctx.resolvePhone()`, `ctx.edit()`, and `ctx.unsend()`.

For full multi-bot implementations, inspect [`examples/bots/`](../examples/bots/README.md).
