import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { createBot, createGroupManager, createVoipManager, onlyOwner } from '../../../src/index.js';
import { attachGracefulShutdown, parseOwnersEnv, startBotClient } from '../shared.js';

const mode = process.argv.includes('--mode=answer') ? 'answer' : 'reject';
const audioFile = process.env.WA_AUDIO;
const owners = parseOwnersEnv();
const ownerGuard = owners.length > 0 ? [onlyOwner(owners)] : [];

const client = await startBotClient({ authDir: process.env.WA_AUTH_DIR ?? './auth/voip-bot' });
const groups = createGroupManager(client);
const { manager: calls, voip } = await createVoipManager(client);
const player = voip.createAudioPlayer();

calls.on('incoming', async (offer) => {
  console.log(`[voip] incoming ${offer.isVideo ? 'video' : 'voice'} call from ${offer.from}`);
  if (mode === 'reject') {
    await offer.reject();
    await client.send(offer.from, {
      text: 'I cannot take calls right now. Please send a text message instead.',
    });
    return;
  }

  let call: Awaited<ReturnType<typeof offer.accept>> | undefined;
  try {
    call = await offer.accept();
    await voip.entersState(call, voip.CallStatus.Active, 30_000);
    if (audioFile && existsSync(resolve(audioFile))) {
      call.subscribe(player);
      player.play(voip.createAudioResource(resolve(audioFile)));
    }
  } catch (error) {
    console.error('[voip] failed to accept call:', error);
    await call?.hangup();
  }
});

calls.on('missed', (callId, reason, info) => {
  console.log(`[voip] missed call ${callId} (${reason}) from ${info.from}`);
});

const bot = createBot(client, { prefixes: ['/', '!'] });

bot.command('call', ...ownerGuard, async (ctx) => {
  const target = ctx.args[0];
  if (!target) {
    await ctx.reply('Usage: /call <phone|jid>');
    return;
  }
  const jid = target.includes('@') ? target : `${target.replace(/\D/g, '')}@s.whatsapp.net`;
  const call = await calls.place(jid);
  await ctx.reply(`Calling ${jid} (id=${call.id})...`);
  if (audioFile && existsSync(resolve(audioFile))) {
    await voip.entersState(call, voip.CallStatus.Active, 45_000);
    call.subscribe(player);
    player.play(voip.createAudioResource(resolve(audioFile)));
  }
});

bot.command('groupcall', ...ownerGuard, async (ctx) => {
  const target = ctx.args[0] ?? (ctx.isGroup ? ctx.jid : undefined);
  if (!target) {
    await ctx.reply('Run inside a group or pass: /groupcall <groupJid|inviteLink>');
    return;
  }
  const groupJid = target.endsWith('@g.us') ? target : (await groups.getInviteInfo(target)).id;
  const call = await calls.placeGroupCall(groupJid);
  await ctx.reply(`Started group call in ${groupJid} (id=${call.id})`);
});

bot.command('calllink', ...ownerGuard, async (ctx) => {
  const link = await calls.createCallLink('audio');
  await ctx.reply(`Call link: ${link.url}`);
});

attachGracefulShutdown(() => {
  bot.stop();
  groups.dispose();
  client.close();
});
