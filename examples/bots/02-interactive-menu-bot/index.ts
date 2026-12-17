import process from 'node:process';
import {
  buildCarousel,
  buildCopyCode,
  buildListMenu,
  buildQuickReplies,
  createBot,
  prepareWAMessageMedia,
} from '../../../src/index.js';
import { attachGracefulShutdown, startBotClient } from '../shared.js';

interface OrderSession {
  step: 'browsing' | 'awaiting_note';
  selectedItem?: string;
}

const CATALOG = [
  { id: 'plan_starter', title: 'Starter Plan', price: '$9/mo', promo: 'START10' },
  { id: 'plan_pro', title: 'Pro Plan', price: '$29/mo', promo: 'PRO20' },
  { id: 'plan_team', title: 'Team Plan', price: '$79/mo', promo: 'TEAM30' },
] as const;

const useFallback = process.argv.includes('--fallback');

const client = await startBotClient({ authDir: process.env.WA_AUTH_DIR ?? './auth/menu-bot' });
const bot = createBot<OrderSession>(client, { prefixes: ['/', '!'] });

bot.command(['menu', 'start', 'help'], async (ctx) => {
  await ctx.setSession({ step: 'browsing' });
  const built = buildQuickReplies(
    'Welcome! Choose what you would like to explore:',
    [
      { id: 'browse_plans', text: 'Browse Plans' },
      { id: 'show_carousel', text: 'Featured Carousel' },
      { id: 'contact_support', text: 'Support' },
    ],
    useFallback ? 'Reply with 1, 2, or 3' : 'Tap a button below',
  );
  await ctx.sendInteractive(built, { useFallback });
});

async function sendPlansMenu(ctx: Parameters<Parameters<typeof bot.command>[1]>[0]) {
  const menu = buildListMenu(
    'Available Plans',
    'Select a plan to view details and get a promo code.',
    'Open Catalog',
    [
      {
        title: 'Subscriptions',
        rows: CATALOG.map((item) => ({
          id: item.id,
          title: item.title,
          description: item.price,
        })),
      },
    ],
    'ArbuzBaileys Store Demo',
  );
  await ctx.sendInteractive(menu, { useFallback });
}

bot.action('browse_plans', async (ctx) => {
  await sendPlansMenu(ctx);
});

bot.action('show_carousel', async (ctx) => {
  const uploaded = await prepareWAMessageMedia(
    { image: { url: 'https://placehold.co/600x400.png' } },
    { upload: client.socket.waUploadToServer },
  );
  const carousel = buildCarousel(
    CATALOG.map((item) => ({
      text: `${item.title} — ${item.price}`,
      footer: `Promo: ${item.promo}`,
      header: { title: item.title, imageMessage: uploaded.imageMessage ?? undefined },
      buttons: [
        { id: item.id, text: `Order ${item.title}` },
        { type: 'cta_copy', displayText: 'Copy Promo', copyCode: item.promo },
      ],
    })),
    'Featured Plans',
  );
  await ctx.sendInteractive(carousel, { useFallback });
});

bot.action('contact_support', async (ctx) => {
  await ctx.reply('Support hours: Mon–Fri 09:00–18:00 UTC. Send your question any time!');
});

bot.action(/^plan_/, async (ctx) => {
  const plan = CATALOG.find((p) => p.id === ctx.interactive?.id);
  if (!plan) return;

  await ctx.setSession({ step: 'awaiting_note', selectedItem: plan.title });
  const promo = buildCopyCode(
    `Selected *${plan.title}* (${plan.price}).\nPlease reply with your delivery email or order note.`,
    plan.promo,
    'Copy Promo Code',
  );
  await ctx.sendInteractive(promo, { useFallback });
});

bot.hears(/^[123]$/, async (ctx) => {
  if (ctx.session?.step !== 'browsing') return;
  if (ctx.text === '1') await sendPlansMenu(ctx);
  if (ctx.text === '2') await ctx.reply('Run without --fallback on Android to view the carousel.');
  if (ctx.text === '3') await ctx.reply('Support: support@example.com');
});

bot.onMessage(async (ctx) => {
  if (ctx.session?.step === 'awaiting_note' && ctx.text) {
    const item = ctx.session.selectedItem ?? 'Plan';
    await ctx.clearSession();
    await ctx.reply(`Order confirmed for *${item}*.\nNote saved: "${ctx.text}"`);
  }
});

attachGracefulShutdown(() => {
  bot.stop();
  client.close();
});
