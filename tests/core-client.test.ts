import { EventEmitter } from 'node:events';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getBizNodeForMessage } from '../src/Utils/interactive-messages.js';
import { areJidsSameUser, isLidUser, isPnUser, jidDecode } from '../src/WABinary/jid-utils.js';

type FakeSocket = {
  ev: EventEmitter;
  authState: { creds: { registered: boolean } };
  user: { id: string } | undefined;
  requestPairingCode: ReturnType<typeof vi.fn>;
  sendMessage: ReturnType<typeof vi.fn>;
  sendPresenceUpdate: ReturnType<typeof vi.fn>;
  relayMessage: ReturnType<typeof vi.fn>;
  rejectCall: ReturnType<typeof vi.fn>;
  end: ReturnType<typeof vi.fn>;
};

const h = vi.hoisted(() => ({
  sockets: [] as FakeSocket[],
  sqliteClose: vi.fn(),
  sqliteSaveCreds: vi.fn(async () => undefined),
}));

vi.mock('../src/baileys.js', () => ({
  DisconnectReason: {
    connectionClosed: 428,
    connectionLost: 408,
    connectionReplaced: 440,
    timedOut: 408,
    loggedOut: 401,
    badSession: 500,
    restartRequired: 515,
    multideviceMismatch: 411,
    forbidden: 403,
  },
  makeWASocket: vi.fn(() => {
    const sock: FakeSocket = {
      ev: new EventEmitter(),
      authState: { creds: { registered: false } },
      user: { id: '79991234567:1@s.whatsapp.net' },
      requestPairingCode: vi.fn(async () => 'abcd1234'),
      sendMessage: vi.fn(),
      sendPresenceUpdate: vi.fn(async () => undefined),
      relayMessage: vi.fn(async () => 'MSGID'),
      rejectCall: vi.fn(async () => undefined),
      end: vi.fn(),
    };
    h.sockets.push(sock);
    return sock;
  }),
  useMultiFileAuthState: vi.fn(async () => ({
    state: { creds: {} },
    saveCreds: vi.fn(),
  })),
  useSqliteAuthState: vi.fn(async () => ({
    state: { creds: {} },
    saveCreds: h.sqliteSaveCreds,
    close: h.sqliteClose,
  })),
  generateWAMessageFromContent: vi.fn((_jid: string, message: unknown) => ({
    message,
    key: { id: 'MSGID' },
  })),
  getBizNodeForMessage,
  areJidsSameUser,
  isLidUser,
  isPnUser,
  jidDecode,
  jidNormalizedUser: (jid: string) => {
    const [left, right] = jid.split('@');
    if (!left || !right) return jid;
    const user = left.split(':')[0];
    return `${user}@${right}`;
  },
}));

const { useMultiFileAuthState, useSqliteAuthState } = await import('../src/baileys.js');
const { createClient } = await import('../src/client/create-client.js');

beforeEach(() => {
  h.sockets.length = 0;
  vi.clearAllMocks();
});

function lastSocket(): FakeSocket {
  const sock = h.sockets.at(-1);
  if (!sock) throw new Error('no socket created');
  return sock;
}

describe('createClient pairing code', () => {
  it('requests a pairing code instead of showing a QR', async () => {
    const onQr = vi.fn();
    const onCode = vi.fn();
    const client = await createClient({
      authDir: './auth/test',
      pairing: { phoneNumber: '+7 (999) 123-45-67', onCode },
      onQr,
    });
    const sock = lastSocket();

    sock.ev.emit('connection.update', { qr: 'QR-DATA' });

    await vi.waitFor(() => expect(onCode).toHaveBeenCalledWith('abcd1234'));
    expect(sock.requestPairingCode).toHaveBeenCalledWith('79991234567', undefined);
    expect(onQr).not.toHaveBeenCalled();
    client.close();
  });

  it('passes a custom pairing code through', async () => {
    const client = await createClient({
      authDir: './auth/test',
      pairing: { phoneNumber: '79991234567', code: 'ABCD1234' },
    });
    const sock = lastSocket();

    sock.ev.emit('connection.update', { qr: 'QR-DATA' });

    await vi.waitFor(() =>
      expect(sock.requestPairingCode).toHaveBeenCalledWith('79991234567', 'ABCD1234'),
    );
    client.close();
  });

  it('falls back to QR when pairing is not configured', async () => {
    const onQr = vi.fn();
    const client = await createClient({ authDir: './auth/test', onQr });
    const sock = lastSocket();

    sock.ev.emit('connection.update', { qr: 'QR-DATA' });

    expect(onQr).toHaveBeenCalledWith('QR-DATA');
    expect(sock.requestPairingCode).not.toHaveBeenCalled();
    client.close();
  });

  it('reports an error for a phone number without digits', async () => {
    const onError = vi.fn();
    const client = await createClient({
      authDir: './auth/test',
      pairing: { phoneNumber: 'no-digits', onError },
    });
    const sock = lastSocket();

    sock.ev.emit('connection.update', { qr: 'QR-DATA' });

    expect(onError).toHaveBeenCalledOnce();
    expect(sock.requestPairingCode).not.toHaveBeenCalled();
    client.close();
  });
});

describe('createClient raw sends', () => {
  const interactiveBizNode = {
    tag: 'biz',
    attrs: {},
    content: [
      {
        tag: 'interactive',
        attrs: { type: 'native_flow', v: '1' },
        content: [{ tag: 'native_flow', attrs: { name: 'mixed' } }],
      },
    ],
  };

  const listBizNode = {
    tag: 'biz',
    attrs: {
      actual_actors: '2',
      host_storage: '2',
      privacy_mode_ts: expect.any(String),
    },
    content: [
      { tag: 'list', attrs: { type: 'product_list', v: '2' } },
      { tag: 'quality_control', attrs: { source_type: 'third_party' } },
    ],
  };

  it('attaches the native_flow biz node to interactive content', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();

    await client.sendRaw('79991234567@s.whatsapp.net', {
      interactiveMessage: { body: { text: 'pick one' } },
    });

    const [, message, options] = sock.relayMessage.mock.calls[0] as [
      string,
      { interactiveMessage?: unknown },
      { additionalNodes: unknown[] },
    ];
    expect(message.interactiveMessage).toBeDefined();
    expect(options.additionalNodes).toEqual([interactiveBizNode]);
    client.close();
  });

  it('attaches the nodes through a view-once wrapper', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();

    await client.sendRaw('79991234567@s.whatsapp.net', {
      viewOnceMessage: {
        message: { interactiveMessage: { body: { text: 'wrapped' } } },
      },
    });

    const [, , options] = sock.relayMessage.mock.calls[0] as [
      string,
      unknown,
      { additionalNodes: unknown[] },
    ];
    expect(options.additionalNodes).toEqual([interactiveBizNode]);
    client.close();
  });

  it('attaches a hosted list node to legacy list messages', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();

    await client.sendRaw('79991234567@s.whatsapp.net', {
      listMessage: { title: 'menu', buttonText: 'open', sections: [] },
    });

    const [, , options] = sock.relayMessage.mock.calls[0] as [
      string,
      unknown,
      { additionalNodes: unknown[] },
    ];
    expect(options.additionalNodes).toEqual([listBizNode]);
    client.close();
  });

  it('uses native_flow_name for order flows', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();

    await client.sendRaw('79991234567@s.whatsapp.net', {
      interactiveMessage: {
        nativeFlowMessage: {
          buttons: [{ name: 'review_and_pay', buttonParamsJson: '{}' }],
        },
      },
    });

    const [, , options] = sock.relayMessage.mock.calls[0] as [
      string,
      unknown,
      { additionalNodes: unknown[] },
    ];
    expect(options.additionalNodes).toEqual([
      { tag: 'biz', attrs: { native_flow_name: 'order_details' }, content: [] },
    ]);
    client.close();
  });

  it('does not attach biz nodes to plain text', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();

    await client.sendRaw('79991234567@s.whatsapp.net', { conversation: 'hello' });

    const [, , options] = sock.relayMessage.mock.calls[0] as [
      string,
      unknown,
      { additionalNodes: unknown[] },
    ];
    expect(options.additionalNodes).toEqual([]);
    client.close();
  });

  it('attaches a biz marker to bot-forwarded rich responses', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();

    await client.sendRaw('79991234567@s.whatsapp.net', {
      botForwardedMessage: { message: { richResponseMessage: {} } },
    });

    const [, , options] = sock.relayMessage.mock.calls[0] as [
      string,
      unknown,
      { additionalNodes: unknown[] },
    ];
    expect(options.additionalNodes).toEqual([{ tag: 'biz', attrs: {} }]);
    client.close();
  });

  it('sendInteractive wraps in view-once with messageContextInfo', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();

    await client.sendInteractive('79991234567@s.whatsapp.net', {
      interactiveMessage: { carouselMessage: { cards: [], messageVersion: 1 } },
    });

    const [, message, options] = sock.relayMessage.mock.calls[0] as [
      string,
      {
        viewOnceMessage?: {
          message?: {
            messageContextInfo?: { messageSecret?: Uint8Array; deviceListMetadataVersion?: number };
            interactiveMessage?: unknown;
          };
        };
      },
      { additionalNodes: unknown[] },
    ];
    const inner = message.viewOnceMessage?.message;
    expect(inner?.interactiveMessage).toBeDefined();
    expect(inner?.messageContextInfo?.deviceListMetadataVersion).toBe(2);
    expect(inner?.messageContextInfo?.messageSecret).toBeInstanceOf(Uint8Array);
    expect(inner?.messageContextInfo?.messageSecret).toHaveLength(32);
    expect(options.additionalNodes).toEqual([interactiveBizNode]);
    client.close();
  });

  it('sendInteractive keeps an existing wrapper untouched', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();

    await client.sendInteractive('79991234567@s.whatsapp.net', {
      viewOnceMessage: { message: { interactiveMessage: {} } },
    });

    const [, message] = sock.relayMessage.mock.calls[0] as [string, Record<string, unknown>];
    expect(message.documentWithCaptionMessage).toBeUndefined();
    expect(message.viewOnceMessage).toBeDefined();
    client.close();
  });
});

describe('createClient pairing failures', () => {
  it('reports a failed pairing request and retries on the next QR', async () => {
    const onError = vi.fn();
    const onCode = vi.fn();
    const client = await createClient({
      authDir: './auth/test',
      pairing: { phoneNumber: '79991234567', onError, onCode },
    });
    const sock = lastSocket();
    sock.requestPairingCode
      .mockRejectedValueOnce(new Error('rate limited'))
      .mockResolvedValueOnce('retry123');

    sock.ev.emit('connection.update', { qr: 'QR-1' });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());

    sock.ev.emit('connection.update', { qr: 'QR-2' });
    await vi.waitFor(() => expect(onCode).toHaveBeenCalledWith('retry123'));
    expect(sock.requestPairingCode).toHaveBeenCalledTimes(2);
    client.close();
  });

  it('skips pairing when the credentials are already registered', async () => {
    const client = await createClient({
      authDir: './auth/test',
      pairing: { phoneNumber: '79991234567' },
    });
    const sock = lastSocket();
    sock.authState.creds.registered = true;

    sock.ev.emit('connection.update', { qr: 'QR-DATA' });

    expect(sock.requestPairingCode).not.toHaveBeenCalled();
    client.close();
  });
});

describe('createClient lifecycle', () => {
  it('emits open, then reconnects with a fresh socket after connectionLost', async () => {
    const client = await createClient({
      authDir: './auth/test',
      reconnect: { baseDelayMs: 1, maxDelayMs: 1 },
    });
    const statuses: { status: string; attempt?: number }[] = [];
    client.on('client.status', (event) => {
      statuses.push({ status: event.status, attempt: event.attempt });
    });

    lastSocket().ev.emit('connection.update', { connection: 'open' });
    expect(statuses.at(-1)).toEqual({ status: 'open', attempt: undefined });

    lastSocket().ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 428 } } },
    });

    await vi.waitFor(() => expect(h.sockets.length).toBe(2), { timeout: 2000 });
    expect(statuses).toContainEqual({ status: 'reconnecting', attempt: 1 });
    client.close();
  });

  it('stops on loggedOut without scheduling a reconnect', async () => {
    const client = await createClient({
      authDir: './auth/test',
      reconnect: { baseDelayMs: 1, maxDelayMs: 1 },
    });
    const closed: { reason?: number }[] = [];
    client.on('client.status', (event) => {
      if (event.status === 'closed') closed.push({ reason: event.reason });
    });

    lastSocket().ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 401 } } },
    });

    expect(closed).toEqual([{ reason: 401 }]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(h.sockets).toHaveLength(1);
  });

  it('wipes auth and reconnects after loggedOut when resetOnLoggedOut is set', async () => {
    const authDir = await mkdtemp(join(tmpdir(), 'arb-auth-'));
    const client = await createClient({
      authDir,
      reconnect: { baseDelayMs: 1, maxDelayMs: 1, resetOnLoggedOut: true },
    });
    const resets: string[] = [];
    client.on('client.auth-reset', (event) => resets.push(event.authDir));

    lastSocket().ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 401 } } },
    });

    await vi.waitFor(() => expect(resets).toEqual([authDir]));
    await expect(stat(authDir)).rejects.toThrow();
    await vi.waitFor(() => expect(h.sockets.length).toBe(2), { timeout: 2000 });
    client.close();
    await rm(authDir, { recursive: true, force: true });
  });

  it('gives up after maxAttempts', async () => {
    const client = await createClient({
      authDir: './auth/test',
      reconnect: { baseDelayMs: 1, maxDelayMs: 1, maxAttempts: 1 },
    });
    const closed: { attempt?: number }[] = [];
    client.on('client.status', (event) => {
      if (event.status === 'closed') closed.push({ attempt: event.attempt });
    });
    const sock = lastSocket();
    const close = (): void => {
      sock.ev.emit('connection.update', {
        connection: 'close',
        lastDisconnect: { error: { output: { statusCode: 428 } } },
      });
    };

    close();
    close();

    expect(closed).toEqual([{ attempt: 1 }]);
  });

  it('wipes auth on badSession and emits auth-reset', async () => {
    const authDir = await mkdtemp(join(tmpdir(), 'arb-auth-'));
    const client = await createClient({
      authDir,
      reconnect: { baseDelayMs: 50, maxDelayMs: 50 },
    });
    const resets: string[] = [];
    client.on('client.auth-reset', (event) => resets.push(event.authDir));

    lastSocket().ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 500 } } },
    });

    await vi.waitFor(() => expect(resets).toEqual([authDir]));
    await expect(stat(authDir)).rejects.toThrow();
    client.close();
    await rm(authDir, { recursive: true, force: true });
  });

  it('keeps auth when resetOnBadSession is false', async () => {
    const authDir = await mkdtemp(join(tmpdir(), 'arb-auth-'));
    const client = await createClient({
      authDir,
      reconnect: { baseDelayMs: 50, maxDelayMs: 50, resetOnBadSession: false },
    });
    const resets = vi.fn();
    client.on('client.auth-reset', resets);
    const reconnecting = new Promise<void>((resolve) => {
      client.on('client.status', (event) => {
        if (event.status === 'reconnecting') resolve();
      });
    });

    lastSocket().ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 500 } } },
    });

    await reconnecting;
    expect(resets).not.toHaveBeenCalled();
    await expect(stat(authDir)).resolves.toBeDefined();
    client.close();
    await rm(authDir, { recursive: true, force: true });
  });

  it('reconnects without backoff after restartRequired', async () => {
    const client = await createClient({
      authDir: './auth/test',
      reconnect: { baseDelayMs: 5000, maxDelayMs: 5000 },
    });
    const delays: number[] = [];
    client.on('client.status', (event) => {
      if (event.status === 'reconnecting' && event.delayMs !== undefined) {
        delays.push(event.delayMs);
      }
    });

    lastSocket().ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 515 } } },
    });

    await vi.waitFor(() => expect(delays).toEqual([5000]));
    client.close();
  });

  it('applies backoff when the auth state cannot be read', async () => {
    vi.mocked(useMultiFileAuthState).mockRejectedValueOnce(new Error('EACCES'));
    const client = await createClient({
      authDir: './auth/test',
      reconnect: { baseDelayMs: 1, maxDelayMs: 1 },
    });
    const statuses: string[] = [];
    client.on('client.status', (event) => statuses.push(event.status));

    await vi.waitFor(() => expect(h.sockets.length).toBe(1), { timeout: 2000 });
    expect(statuses).toContain('reconnecting');
    client.close();
  });

  it('close() cancels a pending reconnect and emits closed', async () => {
    const client = await createClient({
      authDir: './auth/test',
      reconnect: { baseDelayMs: 20, maxDelayMs: 20 },
    });
    const statuses: string[] = [];
    client.on('client.status', (event) => statuses.push(event.status));

    lastSocket().ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 428 } } },
    });
    client.close();

    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(h.sockets).toHaveLength(1);
    expect(statuses).toEqual(['reconnecting', 'closed']);
    expect(lastSocket().end).toHaveBeenCalled();
  });

  it('send() relays through the current socket', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();
    const sent = { key: { id: 'SENT' } };
    sock.sendMessage.mockResolvedValueOnce(sent);

    await expect(client.send('79991234567@s.whatsapp.net', { text: 'hi' })).resolves.toBe(sent);
    expect(sock.sendMessage).toHaveBeenCalledWith(
      '79991234567@s.whatsapp.net',
      { text: 'hi' },
      undefined,
    );
    client.close();
  });

  it('forwards socket events and unsubscribes', async () => {
    const client = await createClient({ authDir: './auth/test' });
    const sock = lastSocket();
    const listener = vi.fn();

    const off = client.on('messages.upsert', listener);
    sock.ev.emit('messages.upsert', { messages: [], type: 'notify' });
    expect(listener).toHaveBeenCalledOnce();

    off();
    sock.ev.emit('messages.upsert', { messages: [], type: 'append' });
    expect(listener).toHaveBeenCalledOnce();
    client.close();
  });

  it('sendInteractive leaves non-interactive content unwrapped', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();

    await client.sendInteractive('79991234567@s.whatsapp.net', { conversation: 'plain' });

    const [, message] = sock.relayMessage.mock.calls[0] as [string, Record<string, unknown>];
    expect(message.viewOnceMessage).toBeUndefined();
    expect(message.conversation).toBe('plain');
    client.close();
  });

  it('sendInteractive keeps a documentWithCaption wrapper untouched', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();

    await client.sendInteractive('79991234567@s.whatsapp.net', {
      documentWithCaptionMessage: { message: { interactiveMessage: {} } },
    });

    const [, message] = sock.relayMessage.mock.calls[0] as [string, Record<string, unknown>];
    expect(message.viewOnceMessage).toBeUndefined();
    expect(message.documentWithCaptionMessage).toBeDefined();
    client.close();
  });
});

describe('createClient calls', () => {
  const offer = {
    id: 'CALL1',
    from: '79991234567@s.whatsapp.net',
    chatId: '79991234567@s.whatsapp.net',
    date: new Date(),
    status: 'offer',
    offline: false,
  };

  it('rejects a call on demand', async () => {
    const client = await createClient({ authDir: './auth/test' });
    const sock = lastSocket();

    await client.rejectCall({ id: 'CALL9', from: '79991234567@s.whatsapp.net' });

    expect(sock.rejectCall).toHaveBeenCalledWith('CALL9', '79991234567@s.whatsapp.net');
    client.close();
  });

  it('auto-rejects each incoming offer once', async () => {
    const client = await createClient({
      authDir: './auth/test',
      calls: { autoReject: true },
    });
    const sock = lastSocket();

    sock.ev.emit('call', [offer]);
    sock.ev.emit('call', [offer]);
    sock.ev.emit('call', [{ ...offer, id: 'CALL2', status: 'terminate' }]);

    expect(sock.rejectCall).toHaveBeenCalledTimes(1);
    expect(sock.rejectCall).toHaveBeenCalledWith('CALL1', '79991234567@s.whatsapp.net');
    client.close();
  });

  it('leaves calls alone when autoReject is off', async () => {
    const client = await createClient({ authDir: './auth/test' });
    const sock = lastSocket();

    sock.ev.emit('call', [offer]);

    expect(sock.rejectCall).not.toHaveBeenCalled();
    client.close();
  });
});

describe('createClient v0.2 features', () => {
  it('supports sqlitePath auth and closes sqlite handle on close()', async () => {
    const client = await createClient({ sqlitePath: './data/test.sqlite' });
    expect(useSqliteAuthState).toHaveBeenCalledWith({ dbPath: './data/test.sqlite' });
    client.close();
    expect(h.sqliteClose).toHaveBeenCalled();
  });

  it('tracks status and resolves waitForOpen()', async () => {
    const client = await createClient({ authDir: './auth/test' });
    expect(client.status).toBe('connecting');
    const waiter = client.waitForOpen(1000);
    lastSocket().ev.emit('connection.update', { connection: 'open' });
    await expect(waiter).resolves.toBeUndefined();
    expect(client.status).toBe('open');
    client.close();
    expect(client.status).toBe('closed');
  });

  it('withTyping sends composing then paused even on error', async () => {
    const client = await createClient({ authDir: './auth/test' });
    const sock = lastSocket();
    await expect(
      client.withTyping('79991234567@s.whatsapp.net', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(sock.sendPresenceUpdate).toHaveBeenNthCalledWith(
      1,
      'composing',
      '79991234567@s.whatsapp.net',
    );
    expect(sock.sendPresenceUpdate).toHaveBeenLastCalledWith(
      'paused',
      '79991234567@s.whatsapp.net',
    );
    client.close();
  });

  it('waitForMessage resolves on matching incoming notify message', async () => {
    const client = await createClient({ authDir: './auth/test' });
    const sock = lastSocket();
    const promise = client.waitForMessage('79991234567@s.whatsapp.net', { timeoutMs: 1000 });

    sock.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        {
          key: { remoteJid: '79991234567@s.whatsapp.net', id: 'm1', fromMe: false },
          message: { conversation: 'hello' },
        },
      ],
    });

    const msg = await promise;
    expect(msg.key.id).toBe('m1');
    client.close();
  });

  it('broadcast isolates per-recipient errors and invokes onProgress', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();
    sock.sendMessage
      .mockResolvedValueOnce({ key: { id: 'ok1' } })
      .mockRejectedValueOnce(new Error('failed'));

    const progress: number[] = [];
    const results = await client.broadcast(
      ['1@s.whatsapp.net', '2@s.whatsapp.net'],
      { text: 'hi' },
      { onProgress: (done) => progress.push(done) },
    );

    expect(progress).toEqual([1, 2]);
    expect(results[0]?.ok).toBe(true);
    expect(results[1]?.ok).toBe(false);
    client.close();
  });

  it('cleans up old socket listeners on reconnect so closed old sockets cannot re-trigger', async () => {
    const client = await createClient({
      authDir: './auth/test',
      reconnect: { baseDelayMs: 1, maxDelayMs: 1 },
    });
    const first = lastSocket();
    first.ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 428 } } },
    });
    await vi.waitFor(() => expect(h.sockets.length).toBe(2), { timeout: 2000 });

    first.ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 401 } } },
    });
    expect(client.status).not.toBe('closed');
    client.close();
  });

  it('filters waitForMessage by sender in groups, tracks stats(), and exposes reply/react/edit/delete shortcuts', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();
    const waitPromise = client.waitForMessage('120363999@g.us', {
      sender: '15550002222@s.whatsapp.net',
      timeoutMs: 1000,
    });

    sock.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        {
          key: { remoteJid: '120363999@g.us', participant: '15550001111@s.whatsapp.net', id: 'wrong', fromMe: false },
          message: { conversation: 'other user' },
        },
        {
          key: { remoteJid: '120363999@g.us', participant: '15550002222@s.whatsapp.net', id: 'right', fromMe: false },
          message: { conversation: 'expected user' },
        },
      ],
    });

    const received = await waitPromise;
    expect(received.key.id).toBe('right');

    await client.reply(received, 'got it');
    await client.react(received, '🔥');
    await client.edit(received.key, 'edited text');
    await client.deleteMessage(received.key);

    expect(sock.sendMessage).toHaveBeenCalledWith(
      '120363999@g.us',
      { text: 'got it' },
      expect.objectContaining({ quoted: received }),
    );
    expect(sock.sendMessage).toHaveBeenCalledWith(
      '120363999@g.us',
      { react: { text: '🔥', key: received.key } },
      undefined,
    );
    expect(sock.sendMessage).toHaveBeenCalledWith(
      '120363999@g.us',
      { text: 'edited text', edit: received.key },
      undefined,
    );
    expect(sock.sendMessage).toHaveBeenCalledWith(
      '120363999@g.us',
      { delete: received.key },
      undefined,
    );

    const stats = client.stats();
    expect(stats.status).toBe('connecting');
    expect(stats.queue.completed).toBe(4);
    expect(stats.queue.pending).toBe(0);

    client.close();
    client.close(); // idempotent second call
    expect(client.status).toBe('closed');
  });
});

describe('createClient anti-ban typing simulation', () => {
  const jid = '79991234567@s.whatsapp.net';

  it('does not send presence updates by default', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
    });
    const sock = lastSocket();

    await client.send(jid, { text: 'hello' });

    expect(sock.sendPresenceUpdate).not.toHaveBeenCalled();
    expect(sock.sendMessage).toHaveBeenCalledWith(jid, { text: 'hello' }, undefined);
    client.close();
  });

  it('shows composing before a text and paused after it', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
      antiBan: { typingSimulation: true, typingBaseMs: 1, typingPerCharMs: 0, typingMaxMs: 1 },
    });
    const sock = lastSocket();

    await client.send(jid, { text: 'hello' });

    expect(sock.sendPresenceUpdate.mock.calls).toEqual([
      ['composing', jid],
      ['paused', jid],
    ]);
    expect(sock.sendMessage).toHaveBeenCalledTimes(1);
    expect(sock.sendPresenceUpdate.mock.invocationCallOrder[0]).toBeLessThan(
      sock.sendMessage.mock.invocationCallOrder[0]!,
    );
    expect(sock.sendMessage.mock.invocationCallOrder[0]).toBeLessThan(
      sock.sendPresenceUpdate.mock.invocationCallOrder[1]!,
    );
    client.close();
  });

  it('skips presence for media, edits and broadcast targets', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
      antiBan: { typingSimulation: true, typingBaseMs: 1, typingPerCharMs: 0, typingMaxMs: 1 },
    });
    const sock = lastSocket();

    await client.send(jid, { image: { url: 'https://example.com/a.png' } });
    await client.send('status@broadcast', { text: 'status' });
    await client.edit({ remoteJid: jid, id: 'MSGID' }, 'edited');

    expect(sock.sendPresenceUpdate).not.toHaveBeenCalled();
    expect(sock.sendMessage).toHaveBeenCalledTimes(3);
    client.close();
  });

  it('clears the composing state when sending fails', async () => {
    const client = await createClient({
      authDir: './auth/test',
      sendQueue: { minGapMs: 0, jitterMs: 0 },
      antiBan: { typingSimulation: true, typingBaseMs: 1, typingPerCharMs: 0, typingMaxMs: 1 },
    });
    const sock = lastSocket();
    sock.sendMessage.mockRejectedValueOnce(new Error('send failed'));

    await expect(client.send(jid, { text: 'hello' })).rejects.toThrow('send failed');

    expect(sock.sendPresenceUpdate.mock.calls).toEqual([
      ['composing', jid],
      ['paused', jid],
    ]);
    client.close();
  });
});
