import process from 'node:process';
import {
  createBot,
  createBusinessManager,
  createChannelManager,
  onlyOwner,
} from '../../../src/index.js';
import { attachGracefulShutdown, parseOwnersEnv, startBotClient } from '../shared.js';

const owners = parseOwnersEnv();
const ownerGuard = owners.length > 0 ? [onlyOwner(owners)] : [];

const client = await startBotClient({ authDir: process.env.WA_AUTH_DIR ?? './auth/channel-bot' });
const channels = createChannelManager(client);
const business = createBusinessManager(client);
const bot = createBot(client, { prefixes: ['/', '!'] });

// Listen for WhatsApp Business agent & chat assignment events (Baileys 7.2.2+)
client.on('agent.update', (agent) => {
  console.log('[business] agent.update:', agent);
});
client.on('chat-assignment.update', (assignment) => {
  console.log('[business] chat-assignment.update:', assignment);
});

bot.command(['help', 'start'], async (ctx) => {
  await ctx.reply(
    [
      '*Channel & Business Bot*',
      '',
      '/channel-info <jid|invite-code> - Inspect a WhatsApp Channel',
      '/channel-post <jid> | <text> - Post to a channel you own',
      '/agents - List Business agents',
      '/assign <agentId> - Assign current chat to a Business agent',
      '/unassign - Clear chat assignment',
      '/catalog - List first 10 catalog products',
    ].join('\n'),
  );
});

bot.command('channel-info', async (ctx) => {
  const target = ctx.args[0];
  if (!target) {
    await ctx.reply('Usage: /channel-info <channel-jid|invite-code>');
    return;
  }
  const type = target.endsWith('@newsletter') ? 'jid' : 'invite';
  const meta = await channels.metadata(type, target);
  await ctx.reply(meta ? JSON.stringify(meta, null, 2) : 'Channel not found.');
});

bot.command('channel-post', ...ownerGuard, async (ctx) => {
  const [jid, ...rest] = ctx.rawArgs.split('|');
  const text = rest.join('|').trim();
  if (!jid?.trim() || !text) {
    await ctx.reply('Usage: /channel-post 12345@newsletter | Hello subscribers!');
    return;
  }
  await channels.sendPost(jid.trim(), { text });
  await ctx.reply('Channel post sent.');
});

bot.command('agents', ...ownerGuard, async (ctx) => {
  const agents = await business.listAgents();
  if (agents.length === 0) {
    await ctx.reply('No Business agents found (requires WhatsApp Business multi-agent).');
    return;
  }
  await ctx.reply(agents.map((a) => `• ${a.name} (id=${a.id}, me=${a.isMe})`).join('\n'));
});

bot.command('assign', ...ownerGuard, async (ctx) => {
  const agentId = ctx.args[0];
  if (!agentId) {
    await ctx.reply('Usage: /assign <agentId>');
    return;
  }
  await business.assignChat(ctx.jid, agentId);
  await ctx.reply(`Assigned chat to agent ${agentId}.`);
});

bot.command('unassign', ...ownerGuard, async (ctx) => {
  await business.unassignChat(ctx.jid);
  await ctx.reply('Chat assignment cleared.');
});

bot.command('catalog', async (ctx) => {
  const catalog = await business.getCatalog({ limit: 10 });
  const products = catalog.products ?? [];
  if (products.length === 0) {
    await ctx.reply('Catalog is empty.');
    return;
  }
  await ctx.reply(products.map((p) => `• ${p.name} — ${p.price} ${p.currency}`).join('\n'));
});

attachGracefulShutdown(() => {
  bot.stop();
  client.close();
});
