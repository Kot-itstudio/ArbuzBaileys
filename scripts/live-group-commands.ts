import process from 'node:process';
import { createRequire } from 'node:module';
import { jidNormalizedUser, prepareWAMessageMedia } from '../src/index.js';
import type { proto } from '../src/index.js';
import {
  buildAudio,
  buildCarousel,
  buildCtaUrl,
  buildDocument,
  buildHtml,
  buildImage,
  buildListMenu,
  buildPoll,
  buildQuickReplies,
  buildReply,
  buildRichMenu,
  buildSticker,
  buildVideo,
  bindMessageStore,
  bindDirectoryStore,
  createClient,
  createDirectoryStore,
  createFileMessageStore,
  createLogger,
  downloadIncomingMedia,
  getIncomingMediaInfo,
  getMessageText,
} from '../src/index.js';
import type { ArbClient, CarouselCard, ClientEventMap, WAMessage } from '../src/index.js';
import { generateDemoMedia } from './demo-media.js';

const require = createRequire(import.meta.url);
const qrcodeTerminal = require('qrcode-terminal') as {
  generate(qr: string, opts?: { small?: boolean }): void;
};

const IMAGE_URL = 'https://placehold.co/600x400.png';
const WA_LINK = process.env.WA_DEMO_LINK ?? 'https://example.com';

const STORE_DIR = process.env.WA_STORE_DIR ?? './data/messages';

const REJECT_CALLS = process.argv.includes('--reject-calls');

const PAIR_NUMBER =
  process.argv
    .slice(2)
    .find((arg) => arg.startsWith('--pair='))
    ?.slice('--pair='.length) ?? process.env.WA_PAIR_NUMBER;

function formatPairCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

const COMMANDS = [
  'ping',
  'msg',
  'buttons',
  'list',
  'cta',
  'carousel',
  'rich',
  'richcarousel',
  'html',
  'image',
  'doc',
  'audio',
  'video',
  'sticker',
  'poll',
  'reply',
  'help',
  'dm',
] as const;
type Command = (typeof COMMANDS)[number];

function waitFor<K extends keyof ClientEventMap>(
  client: ArbClient,
  event: K,
  predicate: (payload: ClientEventMap[K]) => boolean,
  timeoutMs: number,
  label: string,
): Promise<ClientEventMap[K]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(new Error(`timeout waiting for: ${label}`));
    }, timeoutMs);
    const off = client.on(event, (payload) => {
      if (predicate(payload)) {
        clearTimeout(timer);
        off();
        resolve(payload);
      }
    });
  });
}

function extractInviteCode(arg: string): string | null {
  const m = arg.match(/chat\.whatsapp\.com\/([A-Za-z0-9]+)/);
  return m ? (m[1] ?? null) : null;
}

function parseCommand(m: WAMessage): Command | null {
  const raw = (m.message?.conversation ?? m.message?.extendedTextMessage?.text ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[!/]/, '');
  return (COMMANDS as readonly string[]).includes(raw) ? (raw as Command) : null;
}

async function main(): Promise<void> {
  const groupArg = process.argv.find((a) => a.startsWith('--group='))?.slice('--group='.length);
  if (!groupArg) {
    throw new Error('usage: npm run group -- --group=<invite-link|code|jid>');
  }

  const client = await createClient({
    authDir: './auth/smoke',
    pairing: PAIR_NUMBER
      ? {
          phoneNumber: PAIR_NUMBER,
          onCode: (code) => {
            console.log('PAIRING CODE:', formatPairCode(code));
            console.log('WhatsApp → Linked devices → Link with phone number → введи код выше.');
          },
          onError: (error) => {
            console.error('PAIRING ERROR:', error);
          },
        }
      : undefined,
    onQr: (qr) => {
      console.log('Сканируй QR в WhatsApp:');
      qrcodeTerminal.generate(qr, { small: true });
    },
    calls: { autoReject: REJECT_CALLS },

    reconnect: { resetOnLoggedOut: true },
    socketConfig: {
      logger: createLogger({ level: 'silent' }),
      syncFullHistory: false,
      shouldSyncHistoryMessage: (msg) => msg.syncType === 0 || msg.syncType === 1,
      markOnlineOnConnect: false,

      version: [2, 3000, 1049558099],
    },
  });

  console.log('Жду логина...');
  client.on('client.status', (p) => {
    if (p.status === 'open') return;
    console.log(
      `[status] ${p.status}${p.reason !== undefined ? ` code=${p.reason}` : ''}${
        p.attempt !== undefined ? ` attempt=${p.attempt}` : ''
      }`,
    );
  });
  client.on('connection.update', (u) => {
    if (u.connection === 'open') return;
    const err = u.lastDisconnect?.error as
      { message?: string; output?: { statusCode?: number } } | undefined;
    console.log(
      `[connection] ${u.connection ?? 'update'}${
        err?.output?.statusCode ? ` code=${err.output.statusCode}` : ''
      }${err?.message ? ` ${err.message}` : ''}`,
    );
  });
  const opened = waitFor(client, 'client.status', (p) => p.status === 'open', 120_000, 'login');
  const closed = new Promise<never>((_, reject) => {
    const off = client.on('client.status', (p) => {
      if (p.status === 'closed') {
        off();
        reject(
          new Error(
            `client closed before login${p.reason !== undefined ? ` (code ${p.reason})` : ''}`,
          ),
        );
      }
    });
  });
  await Promise.race([opened, closed]);
  const me = client.socket.user?.id;
  if (!me) throw new Error('no user id after login');
  console.log(`LOGIN OK: ${jidNormalizedUser(me)}`);

  let groupJid: string;
  if (groupArg.endsWith('@g.us')) {
    groupJid = jidNormalizedUser(groupArg);
  } else {
    const code = extractInviteCode(groupArg) ?? groupArg;
    const info = await client.socket.groupGetInviteInfo(code);
    groupJid = jidNormalizedUser(info.id);
  }
  console.log(`TARGET GROUP: ${groupJid}`);

  console.log('Загружаю картинку для карусели...');
  const media = await prepareWAMessageMedia(
    { image: { url: IMAGE_URL } },
    { upload: client.socket.waUploadToServer },
  );
  const image = media.imageMessage;
  if (!image) throw new Error('media upload returned no imageMessage');

  const makeCard = (): CarouselCard => ({
    text: 'test',
    footer: 'test',
    header: { title: 'test', imageMessage: image },
    buttons: [
      {
        type: 'single_select',
        title: 'test',
        sections: [{ title: 'test', rows: [{ id: 't1', title: 'test' }] }],
      },
      { id: 'test', text: 'test' },
      { type: 'cta_url', url: WA_LINK, displayText: 'test' },
    ],
  });
  const carousel = buildCarousel([makeCard(), makeCard()], 'test').content;

  const seen = new Set<string>();

  async function handle(cmd: Command, m: WAMessage): Promise<void> {
    try {
      switch (cmd) {
        case 'ping':
          await client.send(groupJid, { text: 'pong (test)' });
          break;
        case 'msg':
          await client.send(groupJid, { text: 'test message' });
          break;
        case 'buttons':
          await client.sendInteractive(
            groupJid,
            buildQuickReplies('test', [{ id: 'test', text: 'test' }]).content as proto.IMessage,
          );
          break;
        case 'list':
          await client.sendInteractive(
            groupJid,
            buildListMenu('test', 'test', 'test', [
              { title: 'test', rows: [{ id: 't1', title: 'test' }] },
            ]).content as proto.IMessage,
          );
          break;
        case 'cta':
          await client.sendInteractive(
            groupJid,
            buildCtaUrl('test', WA_LINK, 'test').content as proto.IMessage,
          );
          break;
        case 'carousel':
          await client.sendInteractive(groupJid, carousel);
          break;
        case 'rich':
          await client.sendRaw(
            groupJid,
            buildRichMenu({
              header: {
                title: 'Main Menu',
                image: { url: IMAGE_URL, width: 640, height: 320 },
              },
              body: {
                title: 'Pick one',
                buttons: ['Profile', 'Settings', 'Help'],
                toast: 'opening...',
              },
              footer: { text: 'Join us', url: WA_LINK },
            }),
          );
          break;
        case 'richcarousel':
          await client.sendRaw(
            groupJid,
            buildRichMenu({
              body: {
                carousel: true,
                cards: [
                  { title: 'Card 1', buttons: ['A', 'B'], toast: 'one' },
                  { title: 'Card 2', buttons: ['C', 'D'], toast: 'two' },
                ],
              },
              footer: { text: 'Open', url: WA_LINK },
            }),
          );
          break;
        case 'html':
          await client.sendRaw(
            groupJid,
            buildHtml('<h1>ArbBaileys</h1><p>HTML UI test</p><ul><li>one</li><li>two</li></ul>'),
          );
          break;
        case 'image':
          await client.send(
            groupJid,
            buildImage({ url: IMAGE_URL }, { caption: 'image (test)', width: 600, height: 400 }),
          );
          break;
        case 'doc':
          await client.send(
            groupJid,
            buildDocument(Buffer.from('ArbBaileys media test\n'), {
              mimetype: 'text/plain',
              fileName: 'arb-media-test.txt',
              caption: 'document (test)',
            }),
          );
          break;
        case 'audio': {
          const demo = await generateDemoMedia(console.log);
          if (!demo.voice) {
            await client.send(groupJid, { text: 'audio: ffmpeg не найден' });
            break;
          }
          await client.send(
            groupJid,
            buildAudio(demo.voice, { ptt: true, seconds: 2, mimetype: 'audio/ogg; codecs=opus' }),
          );
          break;
        }
        case 'video': {
          const demo = await generateDemoMedia(console.log);
          if (!demo.video) {
            await client.send(groupJid, { text: 'video: ffmpeg не найден' });
            break;
          }
          await client.send(groupJid, buildVideo(demo.video, { caption: 'video (test)' }));
          break;
        }
        case 'sticker': {
          const demo = await generateDemoMedia(console.log);
          if (!demo.sticker) {
            await client.send(groupJid, { text: 'sticker: ffmpeg не найден' });
            break;
          }
          await client.send(groupJid, buildSticker(demo.sticker, { width: 512, height: 512 }));
          break;
        }
        case 'poll':
          await client.send(groupJid, buildPoll('test', ['test', 'test2']));
          break;
        case 'reply':
          await client.send(
            groupJid,
            buildReply('test reply', m, {
              userJid: client.socket.user?.id,
              chatJid: groupJid,
            }),
          );
          break;
        case 'help':
          await client.send(groupJid, {
            text: 'commands: ping, msg, buttons, list, cta, carousel, rich, richcarousel, html, image, doc, audio, video, sticker, poll, reply, help, dm',
          });
          break;
        case 'dm': {
          const target = m.key?.participant ?? m.key?.remoteJid;
          if (target) await client.send(target, { text: 'test dm (phone check)' });
          break;
        }
      }
      console.log(`[send] ${cmd}`);
    } catch (err) {
      console.log(`[send FAILED] ${cmd} -> ${String(err)}`);
    }
  }

  client.on('call', (calls) => {
    for (const call of calls) {
      console.log(
        `[call] id=${call.id} from=${call.from} status=${call.status} video=${String(call.isVideo)}${REJECT_CALLS ? ' -> auto-reject' : ''}`,
      );
    }
  });

  const store = await createFileMessageStore({ dir: STORE_DIR, maxMessagesPerChat: 300 });
  bindMessageStore(client, store);
  console.log(
    `[store] ${store.path} chats=${store.stats().chats} messages=${store.stats().messages}`,
  );

  const directory = createDirectoryStore();
  bindDirectoryStore(client, directory);
  client.on('messaging-history.set', () => {
    const { contacts, chats } = directory.stats();
    console.log(`[dir] history: contacts=${contacts} chats=${chats}`);
  });

  client.on('messages.upsert', async (p) => {
    if (p.type !== 'notify') return;
    for (const m of p.messages) {
      if (m.key.remoteJid !== groupJid) continue;
      const mediaInfo = getIncomingMediaInfo(m);
      const text = getMessageText(m);
      if (!text && !mediaInfo) continue;
      const from = m.key.participant ?? m.key.remoteJid ?? '?';
      console.log(
        `[recv] ${directory.title(from)} (${from}): ${text ?? ''}${mediaInfo ? ` [media ${mediaInfo.kind}${mediaInfo.mimetype ? ` ${mediaInfo.mimetype}` : ''}]` : ''}`,
      );
      if (!mediaInfo) continue;
      try {
        const buffer = await downloadIncomingMedia(m, { client });
        console.log(`[recv] downloaded ${mediaInfo.kind}: ${buffer.length} bytes`);
      } catch (error) {
        console.log(`[recv FAILED] ${mediaInfo.kind} -> ${String(error)}`);
      }
    }
  });

  client.on('messages.upsert', (p) => {
    if (p.type !== 'notify') return;
    for (const m of p.messages) {
      if (m.key?.remoteJid !== groupJid) continue;
      const text = m.message?.conversation ?? m.message?.extendedTextMessage?.text ?? '(none)';
      console.log(
        `[dbg] jid=${m.key?.remoteJid ?? '?'} fromMe=${String(m.key?.fromMe)} hasMsg=${String(!!m.message)} text=${text}`,
      );
      const id = m.key?.id;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      if (seen.size > 1000) seen.clear();
      const cmd = parseCommand(m);
      console.log(`[dbg] parsed=${cmd ?? 'null'}`);
      if (cmd) void handle(cmd, m);
    }
  });

  console.log(
    '\nСлушаю группу. Команды: ping, msg, buttons, list, cta, carousel, rich, richcarousel, html, image, doc, audio, video, sticker, poll, reply, help, dm',
  );
  console.log('Каждая команда = ОДНО сообщение. Ctrl+C для выхода.');

  process.on('SIGINT', () => {
    client.close();
    void store
      .flush()
      .catch((error: unknown) => console.log(`[store] flush failed: ${String(error)}`))
      .finally(() => process.exit(0));
  });
}

main().catch((err: unknown) => {
  console.error('\nGROUP FAIL', err);
  process.exit(1);
});
