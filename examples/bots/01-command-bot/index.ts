import process from 'node:process';
import {
  buildPoll,
  cooldown,
  createBot,
  onlyOwner,
  rateLimit,
} from '../../../src/index.js';
import { attachGracefulShutdown, parseOwnersEnv, startBotClient } from '../shared.js';

const owners = parseOwnersEnv();

const client = await startBotClient({ authDir: process.env.WA_AUTH_DIR ?? './auth/command-bot' });
const bot = createBot(client, { prefixes: ['/', '!'] });

bot.use(async (ctx, next) => {
  if (ctx.command) {
    console.log(`[cmd] ${ctx.sender} -> /${ctx.command} ${ctx.rawArgs}`);
  }
  await next();
});

bot.catch((error, ctx) => {
  console.error('[bot] handler error:', error);
  if (ctx) void ctx.reply('Something went wrong while running that command.').catch(() => undefined);
});

bot.command(
  ['help', 'start'],
  { description: 'List available commands' },
  async (ctx) => {
    await ctx.reply(bot.formatHelp({ title: 'ArbuzBaileys Command Bot' }));
  },
);

bot.command(
  'ping',
  { description: 'Check latency' },
  cooldown(2000),
  async (ctx) => {
    const start = Date.now();
    await ctx.react('🏓');
    await ctx.reply(`Pong! (${Date.now() - start}ms)`);
  },
);

bot.command('whoami', { description: 'Show your JID, phone, and chat info' }, async (ctx) => {
  const phone = await ctx.resolvePhone();
  await ctx.reply(
    [
      `Chat JID: ${ctx.jid}`,
      `Sender JID: ${ctx.sender}`,
      `Resolved Phone JID: ${phone ?? 'n/a'}`,
      `Is Group: ${ctx.isGroup ? 'yes' : 'no'}`,
    ].join('\n'),
  );
});

bot.command(
  'echo',
  { description: 'Repeat text with typing indicator', usage: '/echo <text>' },
  rateLimit({ max: 5, windowMs: 10_000, message: 'Slow down, wait {seconds}s.' }),
  async (ctx) => {
    if (!ctx.rawArgs) {
      await ctx.reply('Usage: /echo <text>');
      return;
    }
    await ctx.withTyping(async () => {
      await new Promise((r) => setTimeout(r, 400));
      await ctx.reply(ctx.rawArgs);
    });
  },
);

bot.command('ask', { description: 'Interactive two-step question demo' }, async (ctx) => {
  const name = await ctx.askText('What is your name? (reply within 30s, or /cancel)', {
    timeoutMs: 30_000,
    validate: (text) => (text.length >= 2 ? true : 'Name must be at least 2 characters.'),
  });
  if (!name) {
    await ctx.reply('Cancelled.');
    return;
  }
  await ctx.reply(`Nice to meet you, ${name}!`);
});

bot.command(
  'poll',
  { description: 'Create a poll', usage: '/poll <question> | <opt1> | <opt2>' },
  async (ctx) => {
    const parts = ctx.rawArgs
      .split('|')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length < 3) {
      await ctx.reply('Usage: /poll Favorite color? | Red | Blue | Green');
      return;
    }
    const [question, ...options] = parts;
    await ctx.send(buildPoll(question!, options));
  },
);

const statsMiddleware = owners.length > 0 ? [onlyOwner(owners)] : [];
bot.command('stats', { description: 'Bot uptime and queue telemetry' }, ...statsMiddleware, async (ctx) => {
  const stats = client.stats();
  const memMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  await ctx.reply(
    [
      `Status: ${stats.status}`,
      `Uptime: ${Math.floor(stats.uptimeMs / 1000)}s`,
      `Reconnects: ${stats.reconnects}`,
      `Queue: sent=${stats.queue.completed}, failed=${stats.queue.failed}, pending=${stats.queue.pending}`,
      `Memory RSS: ${memMb} MB`,
    ].join('\n'),
  );
});

attachGracefulShutdown(() => {
  bot.stop();
  client.close();
});
