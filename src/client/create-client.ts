import { EventEmitter } from 'node:events';
import { rm } from 'node:fs/promises';
import {
  DisconnectReason,
  generateWAMessageFromContent,
  jidNormalizedUser,
  makeWASocket,
  useMultiFileAuthState,
  useSqliteAuthState,
} from '../baileys.js';
import type {
  AnyMessageContent,
  AuthenticationState,
  BaileysEventMap,
  MiscMessageGenerationOptions,
  proto,
  UserFacingSocketConfig,
  WACallEvent,
  WAMessage,
  WAMessageKey,
  WASocket,
} from '../baileys.js';
import { getSenderJid, isSameUser } from './jid.js';
import { resolveAntiBanOptions, typingDelayMs } from './anti-ban.js';
import type { AntiBanOptions } from './anti-ban.js';
import { classifyDisconnect, computeDelayMs } from './backoff.js';
import { interactiveNodes, wrapInteractive } from './envelope.js';
import { FORWARDED_EVENTS } from './events.js';
import { SendQueue } from './send-queue.js';
import type { SendQueueOptions, SendQueueStats } from './send-queue.js';

export type ClientStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface ClientStatusEvent {
  status: ClientStatus;
  reason?: number;
  attempt?: number;
  delayMs?: number;
}

export type ClientEventMap = BaileysEventMap & {
  'client.status': ClientStatusEvent;
  'client.auth-reset': { authDir: string };
};

export interface ReconnectOptions {
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxAttempts?: number;
  resetOnBadSession?: boolean;
  resetOnLoggedOut?: boolean;
}

export interface PairingOptions {
  phoneNumber: string;
  code?: string;
  onCode?: (code: string) => void;
  onError?: (error: unknown) => void;
}

export interface CallOptions {
  autoReject?: boolean;
}

export interface CustomAuthConfig {
  state: AuthenticationState;
  saveCreds: () => Promise<void> | void;
  reset?: () => Promise<void> | void;
  close?: () => Promise<void> | void;
  label?: string;
}

export interface CreateClientOptions {
  authDir?: string;
  sqlitePath?: string;
  auth?: CustomAuthConfig;
  onQr?: (qr: string) => void;
  pairing?: PairingOptions;
  reconnect?: ReconnectOptions;
  calls?: CallOptions;
  sendQueue?: SendQueueOptions;
  antiBan?: AntiBanOptions;
  socketConfig?: Omit<UserFacingSocketConfig, 'auth'>;
}

export interface WaitForMessageOptions {
  timeoutMs?: number;
  includeFromMe?: boolean;
  sender?: string;
  filter?: (message: WAMessage) => boolean;
}

export interface ClientStats {
  status: ClientStatus;
  startedAt: number;
  uptimeMs: number;
  reconnects: number;
  queue: SendQueueStats;
}

export interface BroadcastOptions {
  onProgress?: (done: number, total: number, result: BroadcastResult) => void;
  continueOnError?: boolean;
}

export interface BroadcastResult {
  jid: string;
  ok: boolean;
  message?: WAMessage;
  error?: unknown;
}

export interface ArbClient {
  readonly socket: WASocket;
  readonly status: ClientStatus;
  waitForOpen(timeoutMs?: number): Promise<void>;
  send(
    jid: string,
    content: AnyMessageContent,
    options?: MiscMessageGenerationOptions,
  ): Promise<WAMessage | undefined>;
  sendRaw(jid: string, message: proto.IMessage): Promise<WAMessage | undefined>;
  sendInteractive(jid: string, message: proto.IMessage): Promise<WAMessage | undefined>;
  reply(
    quoted: WAMessage,
    content: string | AnyMessageContent,
    options?: MiscMessageGenerationOptions,
  ): Promise<WAMessage | undefined>;
  react(target: WAMessage | WAMessageKey, emoji: string): Promise<WAMessage | undefined>;
  edit(key: WAMessageKey, text: string): Promise<WAMessage | undefined>;
  deleteMessage(key: WAMessageKey): Promise<WAMessage | undefined>;
  stats(): ClientStats;
  withTyping<T>(jid: string, fn: () => Promise<T>): Promise<T>;
  withRecording<T>(jid: string, fn: () => Promise<T>): Promise<T>;
  waitForMessage(jid: string, options?: WaitForMessageOptions): Promise<WAMessage>;
  broadcast(
    jids: readonly string[],
    content: AnyMessageContent | ((jid: string) => AnyMessageContent | Promise<AnyMessageContent>),
    options?: BroadcastOptions,
  ): Promise<BroadcastResult[]>;
  rejectCall(call: Pick<WACallEvent, 'id' | 'from'>): Promise<void>;
  on<K extends keyof ClientEventMap>(
    event: K,
    listener: (arg: ClientEventMap[K]) => void,
  ): () => void;
  close(): void;
}

export async function createClient(options: CreateClientOptions): Promise<ArbClient> {
  if (!options.authDir && !options.sqlitePath && !options.auth) {
    throw new Error('createClient requires one of authDir, sqlitePath, or auth');
  }

  const base = options.reconnect?.baseDelayMs ?? 1000;
  const max = options.reconnect?.maxDelayMs ?? 30_000;
  const maxAttempts = options.reconnect?.maxAttempts ?? Number.POSITIVE_INFINITY;
  const resetOnBadSession = options.reconnect?.resetOnBadSession ?? true;
  const resetOnLoggedOut = options.reconnect?.resetOnLoggedOut ?? false;
  const queue = new SendQueue(options.sendQueue);
  const antiBan = resolveAntiBanOptions(options.antiBan);

  const emitter = new EventEmitter();
  emitter.setMaxListeners(100);

  const startedAt = Date.now();
  let sock: WASocket | undefined;
  let currentStatus: ClientStatus = 'connecting';
  let attempt = 0;
  let reconnectCount = 0;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let pairingRequested = false;
  let pairingInFlight = false;
  let unbindSocket: (() => void) | undefined;
  let closeAuthHandle: (() => Promise<void> | void) | undefined;
  const rejectedCalls = new Set<string>();

  const authLabel = options.auth?.label ?? options.sqlitePath ?? options.authDir ?? 'custom';

  const emit = <K extends keyof ClientEventMap>(event: K, payload: ClientEventMap[K]): void => {
    if (event === 'client.status') {
      currentStatus = (payload as ClientStatusEvent).status;
    }
    emitter.emit(event, payload);
  };

  async function closeAuth(): Promise<void> {
    const fn = closeAuthHandle;
    closeAuthHandle = undefined;
    await fn?.();
  }

  async function loadAuth(): Promise<{
    state: AuthenticationState;
    saveCreds: () => Promise<void> | void;
  }> {
    if (options.auth) {
      closeAuthHandle = options.auth.close;
      return { state: options.auth.state, saveCreds: options.auth.saveCreds };
    }
    if (options.sqlitePath) {
      const sqlite = await useSqliteAuthState({ dbPath: options.sqlitePath });
      closeAuthHandle = sqlite.close;
      return { state: sqlite.state, saveCreds: sqlite.saveCreds };
    }
    const multi = await useMultiFileAuthState(options.authDir!);
    closeAuthHandle = undefined;
    return multi;
  }

  async function resetAuth(): Promise<void> {
    if (options.auth?.reset) {
      await options.auth.reset();
    } else if (options.sqlitePath) {
      await closeAuth();
      await rm(options.sqlitePath, { force: true });
      await rm(`${options.sqlitePath}-wal`, { force: true });
      await rm(`${options.sqlitePath}-shm`, { force: true });
    } else if (options.authDir) {
      await rm(options.authDir, { recursive: true, force: true });
    }
    emit('client.auth-reset', { authDir: authLabel });
  }

  async function requestPairing(target: WASocket): Promise<void> {
    const pairing = options.pairing;
    if (!pairing || pairingRequested || pairingInFlight || stopped) return;
    if (target.authState.creds.registered) return;

    const phoneNumber = pairing.phoneNumber.replace(/\D/g, '');
    if (!phoneNumber) {
      options.pairing?.onError?.(new Error('pairing.phoneNumber contains no digits'));
      return;
    }

    pairingInFlight = true;
    try {
      const code = await target.requestPairingCode(phoneNumber, pairing.code);
      pairingRequested = true;
      pairing.onCode?.(code);
    } catch (error) {
      pairing.onError?.(error);
    } finally {
      pairingInFlight = false;
    }
  }

  function cleanupCurrentSocket(): void {
    unbindSocket?.();
    unbindSocket = undefined;
    if (sock) {
      try {
        sock.end(undefined);
      } catch {
        // ignore cleanup error
      }
    }
  }

  async function connect(): Promise<void> {
    if (stopped) return;
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
    cleanupCurrentSocket();
    await closeAuth();

    emit('client.status', { status: attempt === 0 ? 'connecting' : 'reconnecting', attempt });
    let state: AuthenticationState;
    let saveCreds: () => Promise<void> | void;
    let createdSocket: WASocket;
    try {
      ({ state, saveCreds } = await loadAuth());
      if (stopped) {
        await closeAuth();
        return;
      }
      createdSocket = makeWASocket({ ...options.socketConfig, auth: state });
      sock = createdSocket;
    } catch (error) {
      void handleClose(
        (error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode,
      );
      return;
    }

    const cleanups: (() => void)[] = [];
    const bindEv = <K extends keyof BaileysEventMap>(
      event: K,
      fn: (payload: BaileysEventMap[K]) => void,
    ): void => {
      createdSocket.ev.on(event, fn);
      cleanups.push(() => createdSocket.ev.off(event, fn));
    };

    for (const event of FORWARDED_EVENTS) {
      bindEv(event, (payload) => {
        emitter.emit(event, payload);
      });
    }
    bindEv('creds.update', () => {
      void Promise.resolve(saveCreds()).catch(() => undefined);
    });
    if (options.calls?.autoReject) {
      bindEv('call', (calls) => {
        for (const call of calls) {
          if (call.status !== 'offer' || rejectedCalls.has(call.id)) continue;
          rejectedCalls.add(call.id);
          if (rejectedCalls.size > 1000) rejectedCalls.clear();
          void createdSocket.rejectCall(call.id, call.from).catch(() => undefined);
        }
      });
    }
    bindEv('connection.update', (update) => {
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        if (options.pairing) void requestPairing(createdSocket);
        else options.onQr?.(qr);
      }
      if (connection === 'open') {
        attempt = 0;
        pairingRequested = false;
        emit('client.status', { status: 'open' });
      }
      if (connection === 'close') {
        const error = lastDisconnect?.error as { output?: { statusCode?: number } } | undefined;
        void handleClose(error?.output?.statusCode);
      }
    });

    unbindSocket = () => {
      for (const fn of cleanups) fn();
    };
  }

  async function handleClose(code: number | undefined): Promise<void> {
    if (stopped) return;
    pairingRequested = false;
    const action = classifyDisconnect(code);

    if (action === 'stop') {
      if (resetOnLoggedOut && code === DisconnectReason.loggedOut) {
        await resetAuth();
        attempt = 0;
        emit('client.status', { status: 'reconnecting', reason: code, attempt: 0, delayMs: base });
        timer = setTimeout(() => {
          void connect();
        }, base);
        return;
      }
      stopped = true;
      emit('client.status', { status: 'closed', reason: code });
      return;
    }
    if (action === 'reset-auth' && resetOnBadSession) {
      await resetAuth();
      attempt = 0;
    }
    if (action === 'restart') attempt = 0;

    if (attempt >= maxAttempts) {
      stopped = true;
      emit('client.status', { status: 'closed', reason: code, attempt });
      return;
    }
    const delayMs =
      action === 'restart' ? base : computeDelayMs(attempt, { baseDelayMs: base, maxDelayMs: max });
    attempt += 1;
    reconnectCount += 1;
    emit('client.status', { status: 'reconnecting', reason: code, attempt, delayMs });
    timer = setTimeout(() => {
      void connect();
    }, delayMs);
  }

  function requireSocket(): WASocket {
    if (!sock) throw new Error('Client socket is not initialized yet');
    return sock;
  }

  async function runWithPresence<T>(
    jid: string,
    presence: 'composing' | 'recording',
    fn: () => Promise<T>,
  ): Promise<T> {
    const target = requireSocket();
    await target.sendPresenceUpdate(presence, jid).catch(() => undefined);
    const keepAlive = setInterval(() => {
      void target.sendPresenceUpdate(presence, jid).catch(() => undefined);
    }, 10_000);
    try {
      return await fn();
    } finally {
      clearInterval(keepAlive);
      await target.sendPresenceUpdate('paused', jid).catch(() => undefined);
    }
  }

  await connect();

  const client: ArbClient = {
    get socket() {
      return requireSocket();
    },
    get status() {
      return currentStatus;
    },
    waitForOpen(timeoutMs = 60_000) {
      if (currentStatus === 'open') return Promise.resolve();
      if (currentStatus === 'closed') {
        return Promise.reject(new Error('Client is already closed'));
      }
      return new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          off();
          reject(new Error(`Timed out waiting for connection open after ${timeoutMs}ms`));
        }, timeoutMs);
        const off = client.on('client.status', (event) => {
          if (event.status === 'open') {
            clearTimeout(timeout);
            off();
            resolve();
          } else if (event.status === 'closed') {
            clearTimeout(timeout);
            off();
            reject(new Error(`Client closed (${event.reason ?? 'unknown'})`));
          }
        });
      });
    },
    send(jid, content, opts) {
      return queue.enqueue(async () => {
        const target = requireSocket();
        const text = antiBan.typingSimulation ? extractText(content) : undefined;
        if (!text || !isPresenceTarget(jid) || typeof target.sendPresenceUpdate !== 'function') {
          return target.sendMessage(jid, content, opts);
        }
        await target.sendPresenceUpdate('composing', jid).catch(() => undefined);
        try {
          await new Promise<void>((resolve) =>
            setTimeout(resolve, typingDelayMs(text.length, antiBan)),
          );
          return await target.sendMessage(jid, content, opts);
        } finally {
          await target.sendPresenceUpdate('paused', jid).catch(() => undefined);
        }
      }, jid);
    },
    sendRaw(jid, message) {
      return queue.enqueue(async () => {
        const target = requireSocket();
        const userJid = jidNormalizedUser(target.user?.id ?? '');
        const generated = generateWAMessageFromContent(jid, message, { userJid });
        const content = generated.message ?? message;
        await target.relayMessage(jid, content, {
          messageId: generated.key.id ?? undefined,
          additionalNodes: interactiveNodes(content),
        });
        return generated;
      }, jid);
    },
    sendInteractive(jid, message) {
      return queue.enqueue(async () => {
        const target = requireSocket();
        const userJid = jidNormalizedUser(target.user?.id ?? '');
        const prepared = wrapInteractive(message);
        const generated = generateWAMessageFromContent(jid, prepared, { userJid });
        const content = generated.message ?? prepared;
        await target.relayMessage(jid, content, {
          messageId: generated.key.id ?? undefined,
          additionalNodes: interactiveNodes(content),
        });
        return generated;
      }, jid);
    },
    reply(quoted, content, replyOpts = {}) {
      const jid = quoted.key.remoteJid;
      if (!jid) return Promise.reject(new Error('Cannot reply to a message without remoteJid'));
      const payload: AnyMessageContent = typeof content === 'string' ? { text: content } : content;
      return client.send(jid, payload, { ...replyOpts, quoted });
    },
    react(target, emoji) {
      const key = 'key' in target ? target.key : target;
      const jid = key.remoteJid;
      if (!jid) return Promise.reject(new Error('Cannot react to a message without remoteJid'));
      return client.send(jid, { react: { text: emoji, key } });
    },
    edit(key, text) {
      const jid = key.remoteJid;
      if (!jid) return Promise.reject(new Error('Cannot edit a message without remoteJid'));
      return client.send(jid, { text, edit: key });
    },
    deleteMessage(key) {
      const jid = key.remoteJid;
      if (!jid) return Promise.reject(new Error('Cannot delete a message without remoteJid'));
      return client.send(jid, { delete: key });
    },
    stats() {
      return {
        status: currentStatus,
        startedAt,
        uptimeMs: Date.now() - startedAt,
        reconnects: reconnectCount,
        queue: queue.stats(),
      };
    },
    withTyping(jid, fn) {
      return runWithPresence(jid, 'composing', fn);
    },
    withRecording(jid, fn) {
      return runWithPresence(jid, 'recording', fn);
    },
    waitForMessage(jid, waitOpts = {}) {
      const timeoutMs = waitOpts.timeoutMs ?? 60_000;
      const includeFromMe = waitOpts.includeFromMe ?? false;
      return new Promise<WAMessage>((resolve, reject) => {
        const timeout = setTimeout(() => {
          offUpsert();
          offStatus();
          reject(new Error(`Timed out waiting for message from ${jid}`));
        }, timeoutMs);
        const cleanup = (): void => {
          clearTimeout(timeout);
          offUpsert();
          offStatus();
        };
        const offStatus = client.on('client.status', (event) => {
          if (event.status === 'closed') {
            cleanup();
            reject(new Error('Client closed while waiting for message'));
          }
        });
        const offUpsert = client.on('messages.upsert', ({ messages, type }) => {
          if (type !== 'notify') return;
          for (const msg of messages) {
            if (!includeFromMe && msg.key.fromMe) continue;
            if (!isSameUser(msg.key.remoteJid, jid) && msg.key.remoteJid !== jid) continue;
            if (waitOpts.sender && !isSameUser(getSenderJid(msg), waitOpts.sender)) continue;
            if (waitOpts.filter && !waitOpts.filter(msg)) continue;
            cleanup();
            resolve(msg);
            return;
          }
        });
      });
    },
    async broadcast(jids, content, broadcastOpts = {}) {
      const results: BroadcastResult[] = [];
      const continueOnError = broadcastOpts.continueOnError ?? true;
      for (let i = 0; i < jids.length; i += 1) {
        const jid = jids[i]!;
        if (stopped) {
          results.push({ jid, ok: false, error: new Error('Client closed') });
          break;
        }
        try {
          const payload = typeof content === 'function' ? await content(jid) : content;
          const message = await client.send(jid, payload);
          const result: BroadcastResult = { jid, ok: true, message };
          results.push(result);
          broadcastOpts.onProgress?.(i + 1, jids.length, result);
        } catch (error) {
          const result: BroadcastResult = { jid, ok: false, error };
          results.push(result);
          broadcastOpts.onProgress?.(i + 1, jids.length, result);
          if (!continueOnError) break;
        }
      }
      return results;
    },
    rejectCall(call) {
      return requireSocket().rejectCall(call.id, call.from);
    },
    on(event, listener) {
      const fn = listener as unknown as (...args: unknown[]) => void;
      emitter.on(event, fn);
      return () => {
        emitter.off(event, fn);
      };
    },
    close() {
      if (stopped && currentStatus === 'closed') return;
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      queue.clear(new Error('Client closed'));
      cleanupCurrentSocket();
      void closeAuth();
      emit('client.status', { status: 'closed' });
    },
  };

  return client;
}

function extractText(content: AnyMessageContent): string | undefined {
  if (!content || typeof content !== 'object') return undefined;
  const candidate = content as { text?: unknown; edit?: unknown; react?: unknown; delete?: unknown };
  if (candidate.edit !== undefined || candidate.react !== undefined || candidate.delete !== undefined) {
    return undefined;
  }
  return typeof candidate.text === 'string' && candidate.text.length > 0 ? candidate.text : undefined;
}

function isPresenceTarget(jid: string): boolean {
  return (
    jid !== 'status@broadcast' && !jid.endsWith('@newsletter') && !jid.endsWith('@broadcast')
  );
}
