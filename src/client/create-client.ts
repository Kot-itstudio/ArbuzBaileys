import { EventEmitter } from 'node:events';

import { rm } from 'node:fs/promises';
import {
  DisconnectReason,
  generateWAMessageFromContent,
  jidNormalizedUser,
  makeWASocket,
  useMultiFileAuthState,
} from '../baileys.js';
import type {
  AnyMessageContent,
  BaileysEventMap,
  MiscMessageGenerationOptions,
  proto,
  UserFacingSocketConfig,
  WACallEvent,
  WAMessage,
  WASocket,
} from '../baileys.js';
import { classifyDisconnect, computeDelayMs } from './backoff.js';
import { interactiveNodes, wrapInteractive } from './envelope.js';
import { FORWARDED_EVENTS } from './events.js';
import { SendQueue } from './send-queue.js';
import type { SendQueueOptions } from './send-queue.js';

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

export interface CreateClientOptions {
  authDir: string;
  onQr?: (qr: string) => void;
  pairing?: PairingOptions;
  reconnect?: ReconnectOptions;
  calls?: CallOptions;
  sendQueue?: SendQueueOptions;
  socketConfig?: Omit<UserFacingSocketConfig, 'auth'>;
}

export interface ArbClient {
  readonly socket: WASocket;
  send(
    jid: string,
    content: AnyMessageContent,
    options?: MiscMessageGenerationOptions,
  ): Promise<WAMessage | undefined>;
  sendRaw(jid: string, message: proto.IMessage): Promise<WAMessage | undefined>;
  sendInteractive(jid: string, message: proto.IMessage): Promise<WAMessage | undefined>;
  rejectCall(call: Pick<WACallEvent, 'id' | 'from'>): Promise<void>;
  on<K extends keyof ClientEventMap>(
    event: K,
    listener: (arg: ClientEventMap[K]) => void,
  ): () => void;
  close(): void;
}

export async function createClient(options: CreateClientOptions): Promise<ArbClient> {
  const base = options.reconnect?.baseDelayMs ?? 1000;
  const max = options.reconnect?.maxDelayMs ?? 30_000;
  const maxAttempts = options.reconnect?.maxAttempts ?? Number.POSITIVE_INFINITY;
  const resetOnBadSession = options.reconnect?.resetOnBadSession ?? true;
  const resetOnLoggedOut = options.reconnect?.resetOnLoggedOut ?? false;
  const queue = new SendQueue(options.sendQueue);

  const emitter = new EventEmitter();
  emitter.setMaxListeners(100);

  let sock: WASocket;
  let attempt = 0;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let pairingRequested = false;
  let pairingInFlight = false;
  const rejectedCalls = new Set<string>();

  const emit = <K extends keyof ClientEventMap>(event: K, payload: ClientEventMap[K]): void => {
    emitter.emit(event, payload);
  };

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

  async function connect(): Promise<void> {
    if (stopped) return;
    emit('client.status', { status: attempt === 0 ? 'connecting' : 'reconnecting', attempt });
    let state: Awaited<ReturnType<typeof useMultiFileAuthState>>['state'];
    let saveCreds: Awaited<ReturnType<typeof useMultiFileAuthState>>['saveCreds'];
    try {
      ({ state, saveCreds } = await useMultiFileAuthState(options.authDir));
      sock = makeWASocket({ ...options.socketConfig, auth: state });
    } catch (error) {
      void handleClose(
        (error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode,
      );
      return;
    }

    for (const event of FORWARDED_EVENTS) {
      sock.ev.on(event, (payload) => {
        emitter.emit(event, payload);
      });
    }
    sock.ev.on('creds.update', saveCreds);
    if (options.calls?.autoReject) {
      sock.ev.on('call', (calls) => {
        for (const call of calls) {
          if (call.status !== 'offer' || rejectedCalls.has(call.id)) continue;
          rejectedCalls.add(call.id);
          if (rejectedCalls.size > 1000) rejectedCalls.clear();
          void sock.rejectCall(call.id, call.from).catch(() => undefined);
        }
      });
    }
    sock.ev.on('connection.update', (update) => {
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        if (options.pairing) void requestPairing(sock);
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
  }

  async function handleClose(code: number | undefined): Promise<void> {
    if (stopped) return;
    pairingRequested = false;
    const action = classifyDisconnect(code);

    if (action === 'stop') {
      if (resetOnLoggedOut && code === DisconnectReason.loggedOut) {
        await rm(options.authDir, { recursive: true, force: true });
        emit('client.auth-reset', { authDir: options.authDir });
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
      await rm(options.authDir, { recursive: true, force: true });
      emit('client.auth-reset', { authDir: options.authDir });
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
    emit('client.status', { status: 'reconnecting', reason: code, attempt, delayMs });
    timer = setTimeout(() => {
      void connect();
    }, delayMs);
  }

  await connect();

  return {
    get socket() {
      return sock;
    },
    send(jid, content, opts) {
      return queue.enqueue(() => sock.sendMessage(jid, content, opts));
    },
    sendRaw(jid, message) {
      return queue.enqueue(async () => {
        const userJid = jidNormalizedUser(sock.user?.id ?? '');
        const generated = generateWAMessageFromContent(jid, message, { userJid });
        const content = generated.message ?? message;
        await sock.relayMessage(jid, content, {
          messageId: generated.key.id ?? undefined,
          additionalNodes: interactiveNodes(content),
        });
        return generated;
      });
    },
    sendInteractive(jid, message) {
      return queue.enqueue(async () => {
        const userJid = jidNormalizedUser(sock.user?.id ?? '');
        const prepared = wrapInteractive(message);
        const generated = generateWAMessageFromContent(jid, prepared, { userJid });
        const content = generated.message ?? prepared;
        await sock.relayMessage(jid, content, {
          messageId: generated.key.id ?? undefined,
          additionalNodes: interactiveNodes(content),
        });
        return generated;
      });
    },
    rejectCall(call) {
      return sock.rejectCall(call.id, call.from);
    },
    on(event, listener) {
      const fn = listener as unknown as (...args: unknown[]) => void;
      emitter.on(event, fn);
      return () => {
        emitter.off(event, fn);
      };
    },
    close() {
      stopped = true;
      if (timer) clearTimeout(timer);
      sock.end(undefined);
      emit('client.status', { status: 'closed' });
    },
  };
}
