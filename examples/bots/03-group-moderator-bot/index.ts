import process from 'node:process';
import {
  bindDirectoryStore,
  createBot,
  createDirectoryStore,
  createGroupManager,
  extractPhone,
  onlyAdmin,
  onlyBotAdmin,
  onlyGroup,
  rateLimit,
  resolveJid,
} from '../../../src/index.js';
import { attachGracefulShutdown, startBotClient } from '../shared.js';

const INVITE_REGEX = /https?:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+/i;

const client = await startBotClient({ authDir: process.env.WA_AUTH_DIR ?? './auth/group-bot' });
const groups = createGroupManager(client);
const directory = createDirectoryStore();
bindDirectoryStore(client, directory);

const bot = createBot(client, { prefixes: ['/', '!'] });

// Welcome / goodbye messages
bot.onGroupParticipants(async (event) => {
  if (event.action === 'add') {
    const names = event.participants.map((p) => `@${p.id.split('@')[0]}`).join(', ');
    await client.send(event.id, {
      text: `Welcome to the group, ${names}!`,
      mentions: event.participants.map((p) => p.id),
    });
  } else if (event.action === 'remove') {
    const names = event.participants.map((p) => directory.title(p.id)).join(', ');
    await client.send(event.id, { text: `Goodbye, ${names}.` });
  }
});

bot.command('groupinfo', onlyGroup(), async (ctx) => {
  const meta = await groups.metadata(ctx.jid);
  const admins = meta.participants.filter((p) => p.admin).length;
  await ctx.reply(
    [
      `*${meta.subject}*`,
      `Members: ${meta.participants.length} (Admins: ${admins})`,
      `Addressing mode: ${meta.addressingMode ?? 'pn'}`,
      `Announcements only: ${meta.announce ? 'yes' : 'no'}`,
    ].join('\n'),
  );
});

bot.command(
  'tagall',
  onlyGroup(),
  onlyAdmin(groups),
  rateLimit({ max: 2, windowMs: 30_000, scope: 'chat', message: 'Wait {seconds}s before using /tagall again.' }),
  async (ctx) => {
    const text = ctx.rawArgs || 'Attention everyone!';
    await groups.mentionAll(ctx.jid, text, { excludeSelf: true, quoted: ctx.message });
  },
);

bot.command('mute', onlyGroup(), onlyAdmin(groups), onlyBotAdmin(groups), async (ctx) => {
  await groups.setAnnouncement(ctx.jid, true);
  await ctx.reply('Group is now muted (admins only).');
});

bot.command('unmute', onlyGroup(), onlyAdmin(groups), onlyBotAdmin(groups), async (ctx) => {
  await groups.setAnnouncement(ctx.jid, false);
  await ctx.reply('Group is now open for all members.');
});

bot.command('promote', onlyGroup(), onlyAdmin(groups), onlyBotAdmin(groups), async (ctx) => {
  const mentioned =
    ctx.message.message?.extendedTextMessage?.contextInfo?.mentionedJid ?? [];
  if (mentioned.length === 0) {
    await ctx.reply('Mention at least one user: /promote @user');
    return;
  }
  await groups.promote(ctx.jid, mentioned);
  await ctx.reply('Promoted mentioned user(s) to admin.');
});

bot.command('demote', onlyGroup(), onlyAdmin(groups), onlyBotAdmin(groups), async (ctx) => {
  const mentioned =
    ctx.message.message?.extendedTextMessage?.contextInfo?.mentionedJid ?? [];
  if (mentioned.length === 0) {
    await ctx.reply('Mention at least one user: /demote @user');
    return;
  }
  await groups.demote(ctx.jid, mentioned);
  await ctx.reply('Demoted mentioned user(s).');
});

bot.command('kick', onlyGroup(), onlyAdmin(groups), onlyBotAdmin(groups), async (ctx) => {
  const mentioned =
    ctx.message.message?.extendedTextMessage?.contextInfo?.mentionedJid ?? [];
  if (mentioned.length === 0) {
    await ctx.reply('Mention at least one user: /kick @user');
    return;
  }
  await groups.remove(ctx.jid, mentioned);
  await ctx.reply('Removed mentioned user(s).');
});

bot.command('status', onlyGroup(), onlyAdmin(groups), async (ctx) => {
  if (!ctx.rawArgs) {
    await ctx.reply('Usage: /status <text to post as group status>');
    return;
  }
  await groups.postStatus(ctx.jid, { text: ctx.rawArgs });
  await ctx.react('✅');
});

bot.command('resolve', async (ctx) => {
  const target = ctx.args[0] ?? ctx.sender;
  const pn = await resolveJid(client.socket, target, 'pn', directory);
  await ctx.reply(`Resolved: ${pn} (phone: ${extractPhone(pn) ?? 'unknown'})`);
});

// Simple anti-invite-link filter for non-admins
bot.hears(INVITE_REGEX, onlyGroup(''), async (ctx) => {
  const isAdmin = await groups.isAdmin(ctx.jid, ctx.sender);
  const botAdmin = await groups.isBotAdmin(ctx.jid);
  if (isAdmin || !botAdmin) return;
  await ctx.unsend(ctx.message);
  await ctx.reply('External WhatsApp group links are not allowed here.');
});

attachGracefulShutdown(() => {
  bot.stop();
  groups.dispose();
  client.close();
});
