import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  cooldown,
  createBot,
  createFileSessionStore,
  createRouter,
  onlyGroup,
  onlyOwner,
  onlyPrivate,
  rateLimit,
} from '../src/bot/index.js';
import type { ArbClient, ClientEventMap, WAMessage } from '../src/index.js';
import { getSenderJid, isSameUser } from '../src/client/jid.js';

function createFakeClient(): {
  client: ArbClient;
  emitUpsert: (messages: WAMessage[]) => void;
  emitEvent: <K extends keyof ClientEventMap>(event: K, payload: ClientEventMap[K]) => void;
  send: ReturnType<typeof vi.fn>;
} {
  const emitter = new EventEmitter();
  const send = vi.fn(async () => undefined);
  const client = {
    socket: {
      user: { id: '1000:1@s.whatsapp.net' },
      signalRepository: {
        lidMapping: {
          getPNForLID: vi.fn(async () => undefined),
          getLIDForPN: vi.fn(async () => undefined),
        },
      },
    } as unknown as ArbClient['socket'],
    status: 'open' as const,
    waitForOpen: vi.fn(async () => undefined),
    send,
    sendRaw: vi.fn(async () => undefined),
    sendInteractive: vi.fn(async () => undefined),
    withTyping: vi.fn(async (_jid: string, fn: () => Promise<unknown>) => fn()),
    withRecording: vi.fn(async (_jid: string, fn: () => Promise<unknown>) => fn()),
    waitForMessage: vi.fn((jid: string, opts: { sender?: string; timeoutMs?: number } = {}) => {
      return new Promise<WAMessage>((resolve, reject) => {
        const timeout = setTimeout(() => {
          emitter.off('messages.upsert', handler);
          reject(new Error('timeout'));
        }, opts.timeoutMs ?? 1000);
        const handler = ({ messages }: { messages: WAMessage[] }) => {
          for (const m of messages) {
            if (m.key.remoteJid !== jid) continue;
            if (opts.sender && !isSameUser(getSenderJid(m), opts.sender)) continue;
            clearTimeout(timeout);
            emitter.off('messages.upsert', handler);
            resolve(m);
            return;
          }
        };
        emitter.on('messages.upsert', handler);
      });
    }),
    broadcast: vi.fn(),
    rejectCall: vi.fn(),
    on<K extends keyof ClientEventMap>(event: K, listener: (arg: ClientEventMap[K]) => void) {
      emitter.on(event, listener as (...args: unknown[]) => void);
      return () => emitter.off(event, listener as (...args: unknown[]) => void);
    },
    close: vi.fn(),
  } as unknown as ArbClient;

  return {
    client,
    send,
    emitUpsert(messages: WAMessage[]) {
      emitter.emit('messages.upsert', { type: 'notify', messages });
    },
    emitEvent(event, payload) {
      emitter.emit(event, payload);
    },
  };
}

function textMsg(id: string, jid: string, text: string, participant?: string): WAMessage {
  return {
    key: { id, remoteJid: jid, participant, fromMe: false },
    message: { conversation: text },
  } as unknown as WAMessage;
}

describe('createBot', () => {
  it('routes commands, parses args, and deduplicates message IDs', async () => {
    const { client, emitUpsert, send } = createFakeClient();
    const bot = createBot(client);
    const seen: string[] = [];

    bot.command('echo', async (ctx) => {
      seen.push(`${ctx.command}:${ctx.args.join(',')}:${ctx.rawArgs}`);
      await ctx.reply(ctx.rawArgs);
    });

    const msg = textMsg('dup-1', '1555@s.whatsapp.net', '/echo hello world');
    emitUpsert([msg, msg]);

    await vi.waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]).toBe('echo:hello,world:hello world');
    expect(send).toHaveBeenCalledTimes(1);
    bot.stop();
  });

  it('matches interactive button responses via bot.action()', async () => {
    const { client, emitUpsert } = createFakeClient();
    const bot = createBot(client);
    const clicked: string[] = [];

    bot.action(/^plan_/, async (ctx) => {
      clicked.push(ctx.interactive?.id ?? '');
    });

    emitUpsert([
      {
        key: { id: 'btn-1', remoteJid: '1555@s.whatsapp.net', fromMe: false },
        message: {
          interactiveResponseMessage: {
            body: { text: 'Pro Plan' },
            nativeFlowResponseMessage: {
              name: 'single_select',
              paramsJson: JSON.stringify({ id: 'plan_pro' }),
            },
          },
        },
      } as unknown as WAMessage,
    ]);

    await vi.waitFor(() => expect(clicked).toEqual(['plan_pro']));
    bot.stop();
  });

  it('enforces onlyGroup, onlyPrivate, onlyOwner, and cooldown guards', async () => {
    const { client, emitUpsert, send } = createFakeClient();
    const bot = createBot(client);
    const hits: string[] = [];

    bot.command('grp', onlyGroup('groups only'), () => {
      hits.push('grp');
    });
    bot.command('dm', onlyPrivate('dm only'), () => {
      hits.push('dm');
    });
    bot.command('admin', onlyOwner(['1555999'], 'nope'), () => {
      hits.push('admin');
    });
    bot.command('cd', cooldown(60_000, { message: 'slow down' }), () => {
      hits.push('cd');
    });

    emitUpsert([
      textMsg('1', '1555111@s.whatsapp.net', '/grp'),
      textMsg('2', '120363@g.us', '/dm', '1555111@s.whatsapp.net'),
      textMsg('3', '1555111@s.whatsapp.net', '/admin'),
      textMsg('4', '1555999@s.whatsapp.net', '/admin'),
      textMsg('5', '1555999@s.whatsapp.net', '/cd'),
      textMsg('6', '1555999@s.whatsapp.net', '/cd'),
    ]);

    await vi.waitFor(() => expect(hits).toEqual(['admin', 'cd']));
    expect(send).toHaveBeenCalledTimes(4); // 3 denied messages + 1 cooldown notice
    bot.stop();
  });

  it('persists sessions in createFileSessionStore and catches handler errors', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arb-sess-'));
    try {
      const store = await createFileSessionStore<{ count: number }>(join(dir, 'sess.json'));
      const { client, emitUpsert } = createFakeClient();
      const caught: unknown[] = [];
      const bot = createBot<{ count: number }>(client, { sessions: store });

      bot.catch((err) => {
        caught.push(err);
      });

      bot.command('inc', async (ctx) => {
        const next = (ctx.session?.count ?? 0) + 1;
        await ctx.setSession({ count: next });
        if (next === 2) throw new Error('second hit');
      });

      emitUpsert([textMsg('s1', '1555@s.whatsapp.net', '/inc')]);
      await vi.waitFor(() => expect(store.get('1555@s.whatsapp.net:1555@s.whatsapp.net')).toEqual({ count: 1 }));

      emitUpsert([textMsg('s2', '1555@s.whatsapp.net', '/inc')]);
      await vi.waitFor(() => expect(caught).toHaveLength(1));

      const reopened = await createFileSessionStore<{ count: number }>(join(dir, 'sess.json'));
      expect(reopened.get('1555@s.whatsapp.net:1555@s.whatsapp.net')).toEqual({ count: 2 });
      bot.stop();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('supports createRouter(), command metadata + formatHelp(), rateLimit, and lifecycle hooks', async () => {
    const { client, emitUpsert, emitEvent, send } = createFakeClient();
    const bot = createBot(client);
    const adminRouter = createRouter();
    const trace: string[] = [];

    adminRouter.use(async (ctx, next) => {
      trace.push(`router:${ctx.command}`);
      await next();
    });
    adminRouter.command(
      ['purge', 'clear'],
      { description: 'Purge recent messages', usage: '/purge <n>' },
      rateLimit({ max: 2, windowMs: 60_000, message: 'Rate limited ({seconds}s)' }),
      async (ctx) => {
        trace.push(`exec:${ctx.command}:${ctx.args[0] ?? 'all'}`);
        await ctx.reply('purged');
      },
    );
    adminRouter.command('secret', { hidden: true }, () => undefined);

    bot.command('ping', { description: 'Health check' }, async (ctx) => {
      await ctx.reply(bot.formatHelp({ title: 'Commands' }));
    });
    bot.useRouter(adminRouter);

    const events: string[] = [];
    bot.onGroupParticipants((ev) => {
      events.push(`grp:${ev.action}:${ev.participants.length}`);
    });
    bot.onCall((calls) => {
      events.push(`call:${calls[0]?.id}`);
    });
    bot.onPollUpdate((ev) => {
      events.push(`poll:${ev.key.id}:${ev.pollUpdates.length}`);
    });

    emitUpsert([
      textMsg('h1', '1555@s.whatsapp.net', '/ping'),
      textMsg('p1', '1555@s.whatsapp.net', '/purge 5'),
      textMsg('p2', '1555@s.whatsapp.net', '/clear 1'),
      textMsg('p3', '1555@s.whatsapp.net', '/purge 2'), // hits rateLimit(max: 2)
    ]);
    emitEvent('group-participants.update', {
      id: '120363@g.us',
      author: '1555@s.whatsapp.net',
      participants: [{ id: '1666@s.whatsapp.net', phoneNumber: '1666@s.whatsapp.net', admin: null }],
      action: 'add',
    });
    emitEvent('call', [{ id: 'c1', from: '1555@s.whatsapp.net', status: 'offer' }] as ClientEventMap['call']);
    emitEvent('messages.update', [
      { key: { id: 'poll1', remoteJid: '1555@s.whatsapp.net' }, update: { pollUpdates: [{ vote: {} }] } },
    ] as ClientEventMap['messages.update']);

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(4));
    const helpPayload = (send.mock.calls[0]?.[1] as { text: string }).text;
    expect(helpPayload).toContain('*Commands*');
    expect(helpPayload).toContain('/ping — Health check');
    expect(helpPayload).toContain('/purge <n> (aliases: /clear) — Purge recent messages');
    expect(helpPayload).not.toContain('secret');

    expect(trace).toEqual([
      'router:purge',
      'exec:purge:5',
      'router:clear',
      'exec:clear:1',
      'router:purge',
    ]);
    expect(events).toEqual(['grp:add:1', 'call:c1', 'poll:poll1:1']);
    bot.stop();
  });

  it('scopes ctx.ask / askText / askChoice to invoking sender in groups and exposes quoted targetMessage', async () => {
    const { client, emitUpsert, send } = createFakeClient();
    const bot = createBot(client);
    let captured: { name?: string; plan?: { index: number; value: string }; quotedId?: string } = {};

    bot.command('wizard', async (ctx) => {
      captured.quotedId = ctx.quoted?.key.id ?? ctx.targetMessage.key.id ?? undefined;
      const name = await ctx.askText('Enter name:', {
        timeoutMs: 1000,
        validate: (v) => (v.length >= 2 ? true : 'Too short'),
      });
      const plan = await ctx.askChoice('Pick plan:', ['Free', 'Pro'], { timeoutMs: 1000 });
      captured = { ...captured, name, plan };
    });

    emitUpsert([
      {
        key: { id: 'w1', remoteJid: '120363@g.us', participant: '1555111@s.whatsapp.net', fromMe: false },
        message: {
          extendedTextMessage: {
            text: '/wizard',
            contextInfo: {
              stanzaId: 'quoted-99',
              participant: '1555222@s.whatsapp.net',
              quotedMessage: { conversation: 'ref' },
            },
          },
        },
      } as unknown as WAMessage,
    ]);

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    // Message from DIFFERENT user in group must be ignored by group-scoped askText!
    emitUpsert([textMsg('wrong-user', '120363@g.us', 'Intruder', '1555999@s.whatsapp.net')]);
    // Too-short response triggers validation retry
    emitUpsert([textMsg('too-short', '120363@g.us', 'A', '1555111@s.whatsapp.net')]);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    emitUpsert([textMsg('valid-name', '120363@g.us', 'Alice', '1555111@s.whatsapp.net')]);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));
    emitUpsert([textMsg('pick-plan', '120363@g.us', '2', '1555111@s.whatsapp.net')]);

    await vi.waitFor(() => expect(captured.plan).toEqual({ index: 1, value: 'Pro' }));
    expect(captured.name).toBe('Alice');
    expect(captured.quotedId).toBe('quoted-99');
    bot.stop();
  });
});
