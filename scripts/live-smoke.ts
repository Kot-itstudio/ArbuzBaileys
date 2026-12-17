import process from 'node:process';
import { createRequire } from 'node:module';
import { jidNormalizedUser, prepareWAMessageMedia, proto } from '../src/index.js';
import {
  buildAudio,
  buildCarousel,
  buildDocument,
  buildHtml,
  buildImage,
  buildListMenu,
  buildQuickReplies,
  buildReply,
  buildRichMenu,
  buildSticker,
  buildVideo,
  createClient,
  createLogger,
} from '../src/index.js';
import type { ArbClient, CarouselCard, ClientEventMap } from '../src/index.js';
import { generateDemoMedia } from './demo-media.js';

const require = createRequire(import.meta.url);
const qrcodeTerminal = require('qrcode-terminal') as {
  generate(qr: string, opts?: { small?: boolean }): void;
};

const IMAGE_URL = 'https://placehold.co/600x400.png';
const WA_LINK = process.env.WA_DEMO_LINK ?? 'https://example.com';

const PAIR_NUMBER =
  process.argv
    .slice(2)
    .find((arg) => arg.startsWith('--pair='))
    ?.slice('--pair='.length) ?? process.env.WA_PAIR_NUMBER;

function formatPairCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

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

function protoGuard(content: proto.IMessage, label: string): void {
  const message = proto.Message.fromObject(content);
  const back = proto.Message.decode(proto.Message.encode(message).finish()).toJSON() as {
    interactiveMessage?: {
      nativeFlowMessage?: { buttons?: unknown[] };
      carouselMessage?: { cards?: unknown[] };
    };
    listMessage?: { sections?: { rows?: unknown[] }[] };
  };
  const interactive = back.interactiveMessage;
  const buttons = interactive?.nativeFlowMessage?.buttons?.length ?? 0;
  const cards = interactive?.carouselMessage?.cards?.length ?? 0;
  const rows =
    back.listMessage?.sections?.reduce(
      (total, section) => total + (section.rows?.length ?? 0),
      0,
    ) ?? 0;
  if (buttons + cards + rows === 0) {
    throw new Error(`proto guard failed for ${label}: buttons/cards/rows did not survive`);
  }
  console.log(`PROTO OK: ${label}`);
}

function makeCard(image: proto.Message.IImageMessage): CarouselCard {
  return {
    text: 'test',
    footer: 'test',
    header: { title: 'test', imageMessage: image },
    buttons: [
      {
        type: 'single_select',
        title: 'test',
        sections: [{ title: 'test', rows: [{ id: 'test1', title: 'test' }] }],
      },
      { id: 'test', text: 'test' },
      { type: 'cta_url', url: WA_LINK, displayText: 'test' },
    ],
  };
}

async function main(): Promise<void> {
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

    reconnect: { resetOnLoggedOut: true },
    socketConfig: {
      logger: createLogger({ level: 'silent' }),
      syncFullHistory: false,
      shouldSyncHistoryMessage: (msg) => msg.syncType === 0 || msg.syncType === 1,
      markOnlineOnConnect: false,
      shouldIgnoreJid: (jid) => jid.endsWith('@g.us'),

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
  const selfJid = jidNormalizedUser(me);
  console.log(`LOGIN OK: ${selfJid}`);

  console.log('Загружаю картинку на сервер WA...');
  const media = await prepareWAMessageMedia(
    { image: { url: IMAGE_URL } },
    { upload: client.socket.waUploadToServer },
  );
  if (!media.imageMessage) throw new Error('media upload returned no imageMessage');
  console.log('MEDIA OK');

  const carousel = buildCarousel(
    [makeCard(media.imageMessage), makeCard(media.imageMessage)],
    'test',
  ).content;

  const quick = buildQuickReplies('test', [{ id: 'test', text: 'test' }]).content;
  const list = buildListMenu('test', 'test', 'test', [
    { title: 'test', rows: [{ id: 'test1', title: 'test' }] },
  ]).content;

  const shots: { label: string; content: proto.IMessage }[] = [
    { label: 'quick_reply (buttons)', content: quick },
    { label: 'single_select (list menu)', content: list },
    {
      label: 'carousel 2 cards (image + list + reply + link)',
      content: carousel,
    },
  ];

  for (const shot of shots) {
    protoGuard(shot.content, shot.label);
    try {
      await client.sendInteractive(selfJid, shot.content);
      console.log(`SENT: ${shot.label}`);
    } catch (err) {
      console.log(`SEND FAILED: ${shot.label} -> ${String(err)}`);
    }
  }

  const richShots: { label: string; content: proto.IMessage }[] = [
    {
      label: 'rich menu (buttons + footer)',
      content: buildRichMenu({
        header: { title: 'Main Menu', image: { url: IMAGE_URL, width: 640, height: 320 } },
        body: { title: 'Pick one', buttons: ['Profile', 'Settings', 'Help'], toast: 'opening...' },
        footer: { text: 'Join us', url: WA_LINK },
      }),
    },
    {
      label: 'rich carousel (2 cards)',
      content: buildRichMenu({
        body: {
          carousel: true,
          cards: [
            { title: 'Card 1', buttons: ['A', 'B'], toast: 'one' },
            { title: 'Card 2', buttons: ['C', 'D'], toast: 'two' },
          ],
        },
        footer: { text: 'Open', url: WA_LINK },
      }),
    },
    {
      label: 'html ui',
      content: buildHtml('<h1>ArbBaileys</h1><p>HTML UI test</p><ul><li>one</li><li>two</li></ul>'),
    },
  ];

  for (const shot of richShots) {
    try {
      await client.sendRaw(selfJid, shot.content);
      console.log(`SENT: ${shot.label}`);
    } catch (err) {
      console.log(`SEND FAILED: ${shot.label} -> ${String(err)}`);
    }
  }

  const mediaShots: { label: string; send: () => Promise<unknown> }[] = [
    {
      label: 'image (caption + dimensions)',
      send: () =>
        client.send(
          selfJid,
          buildImage({ url: IMAGE_URL }, { caption: 'image (test)', width: 600, height: 400 }),
        ),
    },
    {
      label: 'document (text/plain)',
      send: () =>
        client.send(
          selfJid,
          buildDocument(Buffer.from('ArbBaileys media test\n'), {
            mimetype: 'text/plain',
            fileName: 'arb-media-test.txt',
            caption: 'document (test)',
          }),
        ),
    },
  ];

  for (const shot of mediaShots) {
    try {
      await shot.send();
      console.log(`SENT: ${shot.label}`);
    } catch (err) {
      console.log(`SEND FAILED: ${shot.label} -> ${String(err)}`);
    }
  }

  const demo = await generateDemoMedia(console.log);
  if (demo.voice) {
    try {
      await client.send(
        selfJid,
        buildAudio(demo.voice, { ptt: true, seconds: 2, mimetype: 'audio/ogg; codecs=opus' }),
      );
      console.log('SENT: audio (voice note, ogg/opus)');
    } catch (err) {
      console.log(`SEND FAILED: audio -> ${String(err)}`);
    }
  }
  if (demo.video) {
    try {
      await client.send(
        selfJid,
        buildVideo(demo.video, { caption: 'video (test)', gifPlayback: false }),
      );
      console.log('SENT: video (mp4/h264)');
    } catch (err) {
      console.log(`SEND FAILED: video -> ${String(err)}`);
    }
  }
  if (demo.sticker) {
    try {
      await client.send(selfJid, buildSticker(demo.sticker, { width: 512, height: 512 }));
      console.log('SENT: sticker (webp)');
    } catch (err) {
      console.log(`SEND FAILED: sticker -> ${String(err)}`);
    }
  }

  try {
    const target = await client.send(selfJid, { text: 'reply target (test)' });
    if (target) {
      await client.send(
        selfJid,
        buildReply('reply (test)', target, { userJid: selfJid, chatJid: selfJid }),
      );
      console.log('SENT: reply to own message (test)');
    }
  } catch (err) {
    console.log(`SEND FAILED: reply to own message -> ${String(err)}`);
  }

  console.log('\nEXPERIMENT DONE. Открой на телефоне и в WhatsApp Web чат "Вы" (self):');
  console.log(' 1) quick_reply: видны 3 кнопки test?');
  console.log(' 2) single_select: видна кнопка-меню и список test?');
  console.log(' 3) carousel: 2 карточки с картинкой? кнопки/список/ссылка?');
  console.log(' 4) reply: ответ "reply (test)" показывает цитату своего сообщения?');
  console.log(' 5) rich menu: кнопки Profile/Settings/Help и футер Join us?');
  console.log(' 6) rich carousel: 2 карточки с кнопками A/B и C/D?');
  console.log(' 7) html ui: отрендеренный заголовок и список?');
  console.log(' 8) image: картинка 600x400 с подписью image (test)?');
  console.log(' 9) document: файл arb-media-test.txt с подписью document (test)?');
  console.log('10) audio: голосовое сообщение 2 сек (если ffmpeg найден)?');
  console.log('11) video: видео 320x240 2 сек с подписью video (test)?');
  console.log('12) sticker: синий квадратный стикер 512x512?');
  client.close();
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error('\nEXPERIMENT FAIL', err);
    process.exit(1);
  },
);
