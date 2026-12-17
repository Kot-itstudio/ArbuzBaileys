import { existsSync } from 'node:fs';
import process from 'node:process';
import {
  bindDirectoryStore,
  bindMessageStore,
  createBot,
  createSqliteStores,
  getMessageText,
  messageTimestampSeconds,
  migrateAuthState,
  useMultiFileAuthState,
  useSqliteAuthState,
} from '../../../src/index.js';
import { attachGracefulShutdown, startBotClient } from '../shared.js';

interface PersistentSession {
  notes: string[];
}

const dbPath = process.env.WA_DB_PATH ?? './data/bot.sqlite';
const legacyAuthDir = process.env.WA_LEGACY_AUTH_DIR;

if (legacyAuthDir && existsSync(legacyAuthDir) && !existsSync(dbPath)) {
  console.log(`[sqlite] migrating auth state from ${legacyAuthDir} -> ${dbPath}`);
  const from = await useMultiFileAuthState(legacyAuthDir);
  const to = await useSqliteAuthState({ dbPath });
  const result = await migrateAuthState({ from: from.state, to: to.state });
  await to.saveCreds();
  to.close();
  console.log('[sqlite] migration complete:', result);
}

const client = await startBotClient({ sqlitePath: dbPath });
const stores = await createSqliteStores<PersistentSession>({
  dbPath,
  sessionTtlMs: 30 * 24 * 60 * 60 * 1000, // 30 days
});

const unbindMsg = bindMessageStore(client, stores.messages);
const unbindDir = bindDirectoryStore(client, stores.directory);
const bot = createBot<PersistentSession>(client, {
  prefixes: ['/', '!'],
  sessions: stores.sessions,
});

bot.command(['help', 'start'], { description: 'List SQLite bot commands' }, async (ctx) => {
  await ctx.reply(bot.formatHelp({ title: 'ArbuzBaileys SQLite Persistent Bot' }));
});

bot.command('stats', { description: 'Show stored messages, contacts, and active sessions' }, async (ctx) => {
  const m = stores.messages.stats();
  const d = stores.directory.stats();
  const s = stores.sessions.count();
  await ctx.reply(
    `SQLite DB: ${dbPath}\nChats: ${m.chats} | Messages: ${m.messages}\nContacts: ${d.contacts} | Directory chats: ${d.chats}\nBot sessions: ${s}`,
  );
});

bot.command('note', { description: 'Save or list personal notes in SQLite', usage: '/note [text]' }, async (ctx) => {
  const existing = ctx.session?.notes ?? [];
  if (!ctx.rawArgs) {
    await ctx.reply(
      existing.length > 0
        ? existing.map((n, i) => `${i + 1}. ${n}`).join('\n')
        : 'No saved notes yet. Add one with /note <text>',
    );
    return;
  }
  const updated = [...existing, ctx.rawArgs].slice(-20);
  await ctx.setSession({ notes: updated });
  await ctx.reply(`Saved note #${updated.length} to SQLite.`);
});

bot.command('history', { description: 'Show recent stored messages for this chat', usage: '/history [limit]' }, async (ctx) => {
  const limit = Math.min(20, Math.max(1, Number(ctx.args[0] ?? 5) || 5));
  const items = stores.messages.list(ctx.jid, { limit });
  if (items.length === 0) {
    await ctx.reply('No stored messages for this chat yet.');
    return;
  }
  const lines = items.map((m) => {
    const ts = new Date(messageTimestampSeconds(m) * 1000).toISOString();
    const preview = (getMessageText(m) ?? '[non-text]').slice(0, 60);
    return `• [${ts}] ${preview}`;
  });
  await ctx.reply(lines.join('\n'));
});

bot.command('search', { description: 'Search contacts in SQLite directory', usage: '/search <query>' }, async (ctx) => {
  if (!ctx.rawArgs) {
    await ctx.reply('Usage: /search <name or phone>');
    return;
  }
  const hits = stores.directory.searchContacts(ctx.rawArgs, { limit: 10 });
  if (hits.length === 0) {
    await ctx.reply('No matching contacts found.');
    return;
  }
  await ctx.reply(hits.map((c) => `• ${c.name ?? c.notify ?? c.id} (${c.id})`).join('\n'));
});

attachGracefulShutdown(() => {
  bot.stop();
  unbindMsg();
  unbindDir();
  stores.close();
  client.close();
});
