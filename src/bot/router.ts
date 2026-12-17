import { isJidStatusBroadcast, jidNormalizedUser } from '../baileys.js';
import type { AnyMessageContent, BaileysEventMap, proto, WAMessage } from '../baileys.js';
import type { ArbClient } from '../client/create-client.js';
import { getSenderJid, toPhoneJid } from '../client/jid.js';
import { buildReaction } from '../messages/extras.js';
import {
  downloadIncomingMedia,
  getIncomingMediaInfo,
  getInteractiveResponse,
  getMessageText,
  getQuotedMessage,
  type IncomingMediaKind,
} from '../messages/incoming.js';
import {
  sendInteractiveWithFallback,
  type InteractiveBuildResult,
} from '../messages/interactive.js';
import { buildContextInfo, buildDelete, buildEdit, buildReply } from '../messages/text.js';
import { isGroupJid } from '../store/directory.js';
import { createMemorySessionStore, type SessionStore } from './session.js';
import type {
  BotAskChoiceOptions,
  BotAskOptions,
  BotAskTextOptions,
  BotCommandInfo,
  BotCommandMeta,
  BotContext,
  BotErrorHandler,
  BotHandler,
  BotMiddleware,
  BotOptions,
} from './types.js';

type RouteMatcher<TSession> = (ctx: BotContext<TSession>) => boolean;

interface RouteEntry<TSession> {
  match: RouteMatcher<TSession>;
  routerMiddlewares: readonly BotMiddleware<TSession>[];
  chain: BotMiddleware<TSession>[];
}

export interface HelpFormatOptions {
  title?: string;
  prefix?: string;
  includeHidden?: boolean;
}

export interface BotPollUpdateEvent {
  key: proto.IMessageKey;
  pollUpdates: proto.IPollUpdate[];
}

export interface BotRouter<TSession = Record<string, unknown>> {
  use(middleware: BotMiddleware<TSession>): this;
  command(
    name: string | readonly string[],
    meta: BotCommandMeta,
    ...handlers: [...BotMiddleware<TSession>[], BotHandler<TSession>]
  ): this;
  command(
    name: string | readonly string[],
    ...handlers: [...BotMiddleware<TSession>[], BotHandler<TSession>]
  ): this;
  hears(
    pattern: string | RegExp,
    ...handlers: [...BotMiddleware<TSession>[], BotHandler<TSession>]
  ): this;
  action(
    idOrPattern: string | RegExp,
    ...handlers: [...BotMiddleware<TSession>[], BotHandler<TSession>]
  ): this;
  onMedia(
    kind: IncomingMediaKind | 'any',
    ...handlers: [...BotMiddleware<TSession>[], BotHandler<TSession>]
  ): this;
  onMessage(...handlers: [...BotMiddleware<TSession>[], BotHandler<TSession>]): this;
  commands(includeHidden?: boolean): BotCommandInfo[];
}

export interface Bot<TSession = Record<string, unknown>> extends BotRouter<TSession> {
  useRouter(router: BotRouter<TSession>): this;
  formatHelp(opts?: HelpFormatOptions): string;
  onReaction(
    handler: (
      event: { key: proto.IMessageKey; reaction: proto.IReaction },
    ) => Promise<void> | void,
  ): this;
  onGroupParticipants(
    handler: (event: BaileysEventMap['group-participants.update']) => Promise<void> | void,
  ): this;
  onCall(handler: (calls: BaileysEventMap['call']) => Promise<void> | void): this;
  onPollUpdate(handler: (event: BotPollUpdateEvent) => Promise<void> | void): this;
  catch(handler: BotErrorHandler<TSession>): this;
  readonly sessions: SessionStore<TSession>;
  stop(): void;
}

const ROUTER_INTERNALS = Symbol('arbuz.bot.router');

interface RouterInternal<TSession> {
  readonly middlewares: BotMiddleware<TSession>[];
  readonly routes: RouteEntry<TSession>[];
  readonly commandInfos: BotCommandInfo[];
}

function getRouterInternal<TSession>(router: BotRouter<TSession>): RouterInternal<TSession> {
  const internal = (router as unknown as Record<symbol, RouterInternal<TSession> | undefined>)[
    ROUTER_INTERNALS
  ];
  if (!internal) {
    throw new Error('Expected a router created with createRouter()');
  }
  return internal;
}

function toChain<TSession>(
  handlers: readonly (BotMiddleware<TSession> | BotHandler<TSession>)[],
): BotMiddleware<TSession>[] {
  if (handlers.length === 0) {
    throw new Error('Route requires at least one handler');
  }
  const last = handlers[handlers.length - 1] as BotHandler<TSession>;
  const middlewares = handlers.slice(0, -1) as BotMiddleware<TSession>[];
  return [
    ...middlewares,
    async (ctx) => {
      await last(ctx);
    },
  ];
}

function splitCommandArgs<TSession>(
  rest: readonly unknown[],
): {
  meta: BotCommandMeta;
  chain: BotMiddleware<TSession>[];
} {
  if (rest.length === 0) {
    throw new Error('Command requires at least one handler');
  }
  const first = rest[0];
  if (typeof first === 'object' && first !== null && !Array.isArray(first)) {
    return {
      meta: first as BotCommandMeta,
      chain: toChain(rest.slice(1) as (BotMiddleware<TSession> | BotHandler<TSession>)[]),
    };
  }
  return {
    meta: {},
    chain: toChain(rest as (BotMiddleware<TSession> | BotHandler<TSession>)[]),
  };
}

async function runPipeline<TSession>(
  ctx: BotContext<TSession>,
  pipeline: readonly BotMiddleware<TSession>[],
): Promise<void> {
  let index = -1;
  const dispatch = async (pos: number): Promise<void> => {
    if (pos <= index) throw new Error('next() called multiple times');
    index = pos;
    const fn = pipeline[pos];
    if (!fn) return;
    await fn(ctx, () => dispatch(pos + 1));
  };
  await dispatch(0);
}

function parseCommand(
  text: string | undefined,
  prefixes: readonly string[],
): { command?: string; args: string[]; rawArgs: string } {
  if (!text) return { args: [], rawArgs: '' };
  const trimmed = text.trim();
  const prefix = prefixes.find((p) => trimmed.startsWith(p));
  if (!prefix) return { args: [], rawArgs: '' };

  const withoutPrefix = trimmed.slice(prefix.length).trimStart();
  if (!withoutPrefix) return { args: [], rawArgs: '' };
  const spaceIndex = withoutPrefix.search(/\s/);
  if (spaceIndex === -1) {
    return { command: withoutPrefix.toLowerCase(), args: [], rawArgs: '' };
  }
  const command = withoutPrefix.slice(0, spaceIndex).toLowerCase();
  const rawArgs = withoutPrefix.slice(spaceIndex).trim();
  const args = rawArgs ? rawArgs.split(/\s+/) : [];
  return { command, args, rawArgs };
}

function isInteractiveBuildResult(
  value: InteractiveBuildResult | proto.IMessage,
): value is InteractiveBuildResult {
  return 'content' in value && 'fallback' in value;
}

/**
 * Creates a standalone modular {@link BotRouter} that can be mounted onto a bot
 * with {@link Bot.useRouter}.
 */
export function createRouter<TSession = Record<string, unknown>>(): BotRouter<TSession> {
  const internal: RouterInternal<TSession> = {
    middlewares: [],
    routes: [],
    commandInfos: [],
  };

  const router: BotRouter<TSession> = {
    use(middleware) {
      internal.middlewares.push(middleware);
      return router;
    },
    command(nameOrNames: string | readonly string[], ...rest: unknown[]) {
      const names = (Array.isArray(nameOrNames) ? nameOrNames : [nameOrNames]).map((n) =>
        n.toLowerCase(),
      );
      if (names.length === 0) {
        throw new Error('Command requires at least one name');
      }
      const { meta, chain } = splitCommandArgs<TSession>(rest);
      internal.commandInfos.push({
        name: names[0]!,
        aliases: names.slice(1),
        ...meta,
      });
      internal.routes.push({
        match: (ctx) => Boolean(ctx.command && names.includes(ctx.command)),
        routerMiddlewares: internal.middlewares,
        chain,
      });
      return router;
    },
    hears(pattern, ...handlers) {
      internal.routes.push({
        match: (ctx) => {
          if (!ctx.text) return false;
          if (typeof pattern === 'string') return ctx.text === pattern;
          pattern.lastIndex = 0;
          return pattern.test(ctx.text);
        },
        routerMiddlewares: internal.middlewares,
        chain: toChain(handlers),
      });
      return router;
    },
    action(idOrPattern, ...handlers) {
      internal.routes.push({
        match: (ctx) => {
          const id = ctx.interactive?.id;
          if (!id) return false;
          if (typeof idOrPattern === 'string') return id === idOrPattern;
          idOrPattern.lastIndex = 0;
          return idOrPattern.test(id);
        },
        routerMiddlewares: internal.middlewares,
        chain: toChain(handlers),
      });
      return router;
    },
    onMedia(kind, ...handlers) {
      internal.routes.push({
        match: (ctx) => {
          if (!ctx.media) return false;
          return kind === 'any' || ctx.media.kind === kind;
        },
        routerMiddlewares: internal.middlewares,
        chain: toChain(handlers),
      });
      return router;
    },
    onMessage(...handlers) {
      internal.routes.push({
        match: () => true,
        routerMiddlewares: internal.middlewares,
        chain: toChain(handlers),
      });
      return router;
    },
    commands(includeHidden = false) {
      return includeHidden
        ? [...internal.commandInfos]
        : internal.commandInfos.filter((c) => !c.hidden);
    },
  };

  Object.defineProperty(router, ROUTER_INTERNALS, { value: internal });
  return router;
}

/**
 * Creates a WhatsApp bot router with middleware, session persistence,
 * group-safe interactive prompts, and Baileys event hooks.
 */
export function createBot<TSession = Record<string, unknown>>(
  client: ArbClient,
  options: BotOptions<TSession> = {},
): Bot<TSession> {
  const prefixes = options.prefixes ?? ['/', '!'];
  const ignoreFromMe = options.ignoreFromMe ?? true;
  const ignoreStatusBroadcast = options.ignoreStatusBroadcast ?? true;
  const dedupeMax = options.dedupeMaxIds ?? 2000;
  const sessionKeyMode = options.sessionKey ?? 'chat-sender';
  const sessions = options.sessions ?? createMemorySessionStore<TSession>();

  const rootRouter = createRouter<TSession>();
  const rootInternal = getRouterInternal(rootRouter);
  const mountedRouters: RouterInternal<TSession>[] = [rootInternal];

  const reactionHandlers: ((event: {
    key: proto.IMessageKey;
    reaction: proto.IReaction;
  }) => Promise<void> | void)[] = [];
  const groupParticipantHandlers: ((
    event: BaileysEventMap['group-participants.update'],
  ) => Promise<void> | void)[] = [];
  const callHandlers: ((calls: BaileysEventMap['call']) => Promise<void> | void)[] = [];
  const pollUpdateHandlers: ((event: BotPollUpdateEvent) => Promise<void> | void)[] = [];

  const seenIds = new Set<string>();
  let errorHandler: BotErrorHandler<TSession> = (error) => {
    console.error('[bot] unhandled error:', error);
  };

  function trackId(id: string | null | undefined): boolean {
    if (!id) return true;
    if (seenIds.has(id)) return false;
    seenIds.add(id);
    if (seenIds.size > dedupeMax) {
      const oldest = seenIds.values().next().value;
      if (oldest !== undefined) seenIds.delete(oldest);
    }
    return true;
  }

  function computeSessionKey(jid: string, sender: string): string {
    if (sessionKeyMode === 'chat') return jid;
    if (sessionKeyMode === 'sender') return sender;
    return `${jid}:${sender}`;
  }

  async function buildContext(message: WAMessage): Promise<BotContext<TSession> | undefined> {
    const rawJid = message.key.remoteJid;
    if (!rawJid) return undefined;
    const jid = jidNormalizedUser(rawJid);
    const sender = getSenderJid(message) ?? jid;
    const text = getMessageText(message);
    const media = getIncomingMediaInfo(message);
    const interactive = getInteractiveResponse(message);
    const parsed = parseCommand(text, prefixes);
    const sessionKey = computeSessionKey(jid, sender);
    const inGroup = isGroupJid(jid);
    let currentSession: TSession | undefined = (await Promise.resolve(
      sessions.get(sessionKey),
    )) as TSession | undefined;
    let quotedLoaded = false;
    let quotedCache: WAMessage | undefined;

    const resolveKey = (target?: WAMessage | proto.IMessageKey): proto.IMessageKey => {
      if (!target) return message.key;
      return 'key' in target ? target.key : target;
    };

    const askScoped = async (
      prompt: string | AnyMessageContent,
      askOpts: BotAskOptions = {},
    ): Promise<WAMessage> => {
      if (typeof prompt === 'string') {
        await ctx.reply(prompt);
      } else {
        await client.send(jid, prompt);
      }
      const { anySender, ...waitOpts } = askOpts;
      const scopedSender = waitOpts.sender ?? (inGroup && !anySender ? sender : undefined);
      return client.waitForMessage(jid, { ...waitOpts, sender: scopedSender });
    };

    const ctx: BotContext<TSession> = {
      client,
      message,
      get quoted() {
        if (!quotedLoaded) {
          quotedLoaded = true;
          quotedCache = getQuotedMessage(message);
        }
        return quotedCache;
      },
      get targetMessage() {
        return ctx.quoted ?? message;
      },
      jid,
      sender,
      isGroup: inGroup,
      text,
      media,
      interactive,
      command: parsed.command,
      args: parsed.args,
      rawArgs: parsed.rawArgs,
      sessionKey,
      get session() {
        return currentSession;
      },
      set session(val: TSession | undefined) {
        currentSession = val;
      },
      async setSession(value) {
        currentSession = value;
        await sessions.set(sessionKey, value);
      },
      async clearSession() {
        currentSession = undefined;
        await sessions.delete(sessionKey);
      },
      reply(replyText, opts = {}) {
        return client.send(
          jid,
          buildReply(replyText, message, {
            userJid: client.socket.user?.id,
            chatJid: jid,
            mentions: opts.mentions,
          }),
        );
      },
      replyContent(content) {
        const ctxInfo = buildContextInfo({
          quoted: message,
          userJid: client.socket.user?.id,
          chatJid: jid,
        });
        if (!ctxInfo) return client.send(jid, content);
        const obj = content as Record<string, unknown>;
        return client.send(jid, {
          ...obj,
          contextInfo: { ...(obj.contextInfo as object | undefined), ...ctxInfo },
        } as AnyMessageContent);
      },
      send(content) {
        return client.send(jid, content);
      },
      sendInteractive(built, opts) {
        if (isInteractiveBuildResult(built)) {
          return sendInteractiveWithFallback(client, jid, built, opts);
        }
        return client.sendInteractive(jid, built);
      },
      react(emoji, target) {
        return client.send(jid, buildReaction(emoji, resolveKey(target)));
      },
      edit(target, newText) {
        return client.send(jid, buildEdit(resolveKey(target), newText));
      },
      unsend(target) {
        return client.send(jid, buildDelete(resolveKey(target)));
      },
      downloadMedia(target, opts = {}) {
        return downloadIncomingMedia(target ?? ctx.targetMessage, { ...opts, client });
      },
      resolvePhone(targetJid = sender) {
        return toPhoneJid(client.socket, targetJid);
      },
      withTyping(fn) {
        return client.withTyping(jid, fn);
      },
      ask: askScoped,
      async askText(prompt, opts: BotAskTextOptions = {}) {
        const cancelWords = new Set(
          (opts.cancelWords ?? ['/cancel', 'cancel']).map((w) => w.trim().toLowerCase()),
        );
        const maxAttempts = Math.max(1, opts.maxAttempts ?? 3);
        let nextPrompt: string | AnyMessageContent = prompt;

        for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
          const replyMsg = await askScoped(nextPrompt, opts);
          const raw = getMessageText(replyMsg)?.trim() ?? '';
          if (cancelWords.has(raw.toLowerCase())) {
            return undefined;
          }
          if (!raw) {
            nextPrompt = opts.retryPrompt ?? 'Please reply with text (or /cancel).';
            continue;
          }
          if (opts.validate) {
            const verdict = await opts.validate(raw);
            if (verdict !== true) {
              nextPrompt =
                typeof verdict === 'string'
                  ? verdict
                  : (opts.retryPrompt ?? 'Invalid input, please try again.');
              continue;
            }
          }
          return raw;
        }
        return undefined;
      },
      async askChoice<TChoice extends string>(
        prompt: string,
        choices: readonly TChoice[],
        opts: BotAskChoiceOptions = {},
      ) {
        if (choices.length === 0) {
          throw new Error('askChoice requires at least one choice');
        }
        const cancelWords = new Set(
          (opts.cancelWords ?? ['/cancel', 'cancel']).map((w) => w.trim().toLowerCase()),
        );
        const numbered = choices.map((c, idx) => `${idx + 1}. ${c}`).join('\n');
        let nextPrompt = `${prompt}\n\n${numbered}`;

        for (let attempt = 0; attempt < 3; attempt += 1) {
          const replyMsg = await askScoped(nextPrompt, opts);
          const raw = getMessageText(replyMsg)?.trim() ?? '';
          if (cancelWords.has(raw.toLowerCase())) {
            return undefined;
          }
          const num = Number(raw);
          if (Number.isInteger(num) && num >= 1 && num <= choices.length) {
            return { index: num - 1, value: choices[num - 1]! };
          }
          const byLabel = choices.findIndex((c) => c.toLowerCase() === raw.toLowerCase());
          if (byLabel !== -1) {
            return { index: byLabel, value: choices[byLabel]! };
          }
          nextPrompt =
            opts.invalidMessage ?? `Reply with a number between 1 and ${choices.length} (or /cancel).`;
        }
        return undefined;
      },
    };
    return ctx;
  }

  function findMatchedRoute(ctx: BotContext<TSession>): RouteEntry<TSession> | undefined {
    for (const router of mountedRouters) {
      const hit = router.routes.find((entry) => entry.match(ctx));
      if (hit) return hit;
    }
    return undefined;
  }

  async function processMessage(message: WAMessage): Promise<void> {
    if (!message.message) return;
    if (ignoreFromMe && message.key.fromMe) return;
    if (ignoreStatusBroadcast && message.key.remoteJid && isJidStatusBroadcast(message.key.remoteJid)) {
      return;
    }
    if (!trackId(message.key.id)) return;

    const ctx = await buildContext(message);
    if (!ctx) return;

    try {
      const matched = findMatchedRoute(ctx);
      const localMiddlewares =
        matched && matched.routerMiddlewares !== rootInternal.middlewares
          ? matched.routerMiddlewares
          : [];
      const pipeline: BotMiddleware<TSession>[] = matched
        ? [...rootInternal.middlewares, ...localMiddlewares, ...matched.chain]
        : [...rootInternal.middlewares];
      if (pipeline.length === 0) return;
      await runPipeline(ctx, pipeline);
    } catch (error) {
      await errorHandler(error, ctx);
    }
  }

  function dispatchAsync<T>(handlers: readonly ((arg: T) => Promise<void> | void)[], arg: T): void {
    for (const handler of handlers) {
      void Promise.resolve(handler(arg)).catch((err) => errorHandler(err));
    }
  }

  const unsubs = [
    client.on('messages.upsert', ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        void processMessage(msg).catch((err) => errorHandler(err));
      }
    }),
    client.on('messages.reaction', (items) => {
      if (reactionHandlers.length === 0) return;
      for (const item of items) dispatchAsync(reactionHandlers, item);
    }),
    client.on('group-participants.update', (event) => {
      if (groupParticipantHandlers.length > 0) dispatchAsync(groupParticipantHandlers, event);
    }),
    client.on('call', (calls) => {
      if (callHandlers.length > 0) dispatchAsync(callHandlers, calls);
    }),
    client.on('messages.update', (updates) => {
      if (pollUpdateHandlers.length === 0) return;
      for (const item of updates) {
        if (item.update.pollUpdates && item.update.pollUpdates.length > 0) {
          dispatchAsync(pollUpdateHandlers, {
            key: item.key,
            pollUpdates: item.update.pollUpdates,
          });
        }
      }
    }),
  ];

  const bot: Bot<TSession> = {
    use(middleware) {
      rootRouter.use(middleware);
      return bot;
    },
    command(nameOrNames: string | readonly string[], ...rest: unknown[]) {
      (rootRouter.command as (n: string | readonly string[], ...args: unknown[]) => unknown)(
        nameOrNames,
        ...rest,
      );
      return bot;
    },
    hears(pattern, ...handlers) {
      rootRouter.hears(pattern, ...handlers);
      return bot;
    },
    action(idOrPattern, ...handlers) {
      rootRouter.action(idOrPattern, ...handlers);
      return bot;
    },
    onMedia(kind, ...handlers) {
      rootRouter.onMedia(kind, ...handlers);
      return bot;
    },
    onMessage(...handlers) {
      rootRouter.onMessage(...handlers);
      return bot;
    },
    useRouter(router) {
      mountedRouters.push(getRouterInternal(router));
      return bot;
    },
    commands(includeHidden = false) {
      const all: BotCommandInfo[] = [];
      for (const r of mountedRouters) {
        for (const info of r.commandInfos) {
          if (includeHidden || !info.hidden) all.push(info);
        }
      }
      return all;
    },
    formatHelp(helpOpts: HelpFormatOptions = {}) {
      const prefix = helpOpts.prefix ?? prefixes[0] ?? '/';
      const items = bot.commands(helpOpts.includeHidden);
      const lines: string[] = [];
      if (helpOpts.title) {
        lines.push(`*${helpOpts.title}*`, '');
      }
      for (const item of items) {
        const label = item.usage ?? `${prefix}${item.name}`;
        const aliasSuffix =
          item.aliases.length > 0
            ? ` (aliases: ${item.aliases.map((a) => `${prefix}${a}`).join(', ')})`
            : '';
        lines.push(
          item.description
            ? `${label}${aliasSuffix} — ${item.description}`
            : `${label}${aliasSuffix}`,
        );
      }
      return lines.join('\n');
    },
    onReaction(handler) {
      reactionHandlers.push(handler);
      return bot;
    },
    onGroupParticipants(handler) {
      groupParticipantHandlers.push(handler);
      return bot;
    },
    onCall(handler) {
      callHandlers.push(handler);
      return bot;
    },
    onPollUpdate(handler) {
      pollUpdateHandlers.push(handler);
      return bot;
    },
    catch(handler) {
      errorHandler = handler;
      return bot;
    },
    sessions,
    stop() {
      for (const off of unsubs) off();
    },
  };

  return bot;
}
