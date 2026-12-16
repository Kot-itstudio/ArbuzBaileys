import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { fetchLatestBaileysVersion } from '../src/index.js';
import { VoipClient } from '@paiavaliable/baileys-caller';
import type { ActiveCall } from '@paiavaliable/baileys-caller';
import { ensureFfmpegOnPath, ffprobePath } from './demo-media.js';

interface GroupCallArgs {
  group?: string;
  audio: string;
  auth: string;
  pair?: string;
  durationMs?: number;
  probe: boolean;
  listen: boolean;
  autojoin: boolean;
  verbose: boolean;
  wasmLog: boolean;
  help: boolean;
}

interface RawNode {
  tag?: string;
  attrs?: Record<string, string>;
  content?: unknown;
}

function option(argv: string[], name: string): string | undefined {
  const prefix = `--${name}=`;
  return argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

function parseDuration(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const seconds = Number.parseFloat(value);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new Error(`--duration must be a positive number of seconds, got "${value}"`);
  }
  return Math.round(seconds * 1000);
}

function parseArgs(argv: string[]): GroupCallArgs {
  return {
    group: option(argv, 'group'),
    audio: option(argv, 'audio') ?? 'silence',
    auth: option(argv, 'auth') ?? './auth/caller',
    pair: option(argv, 'pair') ?? process.env.WA_PAIR_NUMBER,
    durationMs: parseDuration(option(argv, 'duration')),
    probe: argv.includes('--probe'),
    listen: argv.includes('--listen'),
    autojoin: argv.includes('--autojoin'),
    verbose: argv.includes('--verbose') || argv.includes('-v'),
    wasmLog: argv.includes('--wasm-log'),
    help: argv.includes('--help') || argv.includes('-h'),
  };
}

function probeDurationMs(file: string): number | undefined {
  const result = spawnSync(
    ffprobePath(),
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) return undefined;
  const seconds = Number.parseFloat(result.stdout.trim());
  return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : undefined;
}

const FALLBACK_VERSION: [number, number, number] = [2, 3000, 1058448691];

async function pinClientVersion(): Promise<void> {
  let version = FALLBACK_VERSION;
  try {
    const latest = await fetchLatestBaileysVersion();
    if (latest.isLatest) version = latest.version;
  } catch {
    version = FALLBACK_VERSION;
  }
  const { DEFAULT_CONNECTION_CONFIG } = await import('@whiskeysockets/baileys');
  (DEFAULT_CONNECTION_CONFIG as { version: [number, number, number] }).version = version;
  console.log(`Baileys client version: ${version.join('.')}`);
}

function printUsage(): void {
  console.log(`EXPERIMENTAL: start or join a WhatsApp group voice call.

Usage:
  npm run groupcall -- --group=<invite link|jid> [--audio=<file|silence>] [options]
  npm run groupcall -- --listen [--autojoin] [options]

Options:
  --group=<link|jid> group invite link (chat.whatsapp.com/...) or 123@g.us
  --probe            connect, check the WASM entry point, do not place a call
  --listen           wait for an incoming group-call offer (no outgoing call)
  --autojoin         with --listen, join the first group offer automatically
  --audio=<path>     MP3/WAV/OGG file to stream (default: silence)
  --duration=<sec>   auto-hangup after N seconds
  --auth=<dir>       session directory (default: ./auth/caller)
  --pair=<number>    request a pairing code instead of a QR (first link only)
  --verbose          log raw call signalling
  --wasm-log         log WASM call-control internals (diagnostics)

Notes:
  * --probe first: it checks the WASM entry point without ringing anyone.
  * The group must be one the linked account is a member of.
  * Same session rules as 1:1 calls: one socket per auth directory.`);
}

function nodeChildren(node: RawNode): RawNode[] {
  return Array.isArray(node?.content) ? (node.content as RawNode[]) : [];
}

function printNode(node: RawNode, depth = 0): void {
  if (!node || typeof node !== 'object') return;
  const attrs = Object.entries(node.attrs ?? {})
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join(' ');
  console.log(`${'  '.repeat(depth)}<${node.tag ?? '?'}${attrs ? ` ${attrs}` : ''}>`);
  for (const child of nodeChildren(node)) printNode(child, depth + 1);
}

interface GroupCallContext {
  callId: string;
  groupJid: string;
  callCreatorJid?: string;
  initialPeerJid?: string;
  initialGroupTransactionId?: number;
  isLightweight?: boolean;
  scheduledId?: string;
  chatName?: string;
  peers: string[];
}

function groupContextFromCallNode(node: RawNode): GroupCallContext | undefined {
  const offer = nodeChildren(node).find((child) => child.tag === 'offer');
  const groupJid = offer?.attrs?.['group-jid'] ?? offer?.attrs?.groupJid;
  if (!offer || !groupJid) return undefined;
  const groupInfo = nodeChildren(offer).find((child) => child.tag === 'group_info');
  const peers: string[] = [];
  for (const participant of groupInfo ? nodeChildren(groupInfo) : []) {
    const jid = participant.attrs?.jid;
    if (jid) peers.push(jid);
  }
  return {
    callId: offer.attrs?.['call-id'] ?? offer.attrs?.callId ?? '',
    groupJid,
    callCreatorJid: offer.attrs?.['call-creator'] ?? offer.attrs?.callCreator,
    initialPeerJid: node.attrs?.participant ?? node.attrs?.from,
    initialGroupTransactionId: Number(offer.attrs?.['transaction-id'] ?? 0) || 0,
    isLightweight: offer.attrs?.lightweight === 'true',
    scheduledId: offer.attrs?.['scheduled-id'],
    peers,
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }
  if (!args.listen && !args.group) {
    throw new Error('--group=<invite link|jid> or --listen is required (see --help)');
  }

  const audio = args.audio;
  let durationMs = args.durationMs;
  if (!args.listen && audio !== 'silence' && !audio.startsWith('lavfi:')) {
    const audioPath = resolve(audio);
    if (!existsSync(audioPath)) throw new Error(`audio file not found: ${audioPath}`);
    if (ensureFfmpegOnPath() === null) {
      throw new Error('ffmpeg is required to stream audio (install it or set FFMPEG_PATH)');
    }
    if (durationMs === undefined) {
      const probed = probeDurationMs(audioPath);
      if (probed !== undefined) {
        durationMs = probed + 2000;
        console.log(
          `Audio length ${(probed / 1000).toFixed(1)}s -> call ends after ${(durationMs / 1000).toFixed(1)}s.`,
        );
      }
    }
  }

  await pinClientVersion();

  const pairNumber = args.pair?.replace(/\D/g, '');
  let activeCall: ActiveCall | undefined;
  let pendingContext: GroupCallContext | undefined;
  const client = new VoipClient({
    authDir: resolve(args.auth),
    usePairingCode: Boolean(pairNumber),
    phoneNumber: pairNumber,
    onSignaling: args.verbose
      ? (info) =>
          console.log(
            `[sig:${info.direction}] ${info.tag} peer=${info.peerJid ?? '?'} call=${info.callId ?? '?'}` +
              `${info.hasDestination ? ' (multi-destination)' : ''} ${JSON.stringify(info.attrs ?? {})}`,
          )
      : undefined,
    onCallNode: (raw) => {
      const node = raw as RawNode;
      const update = nodeChildren(node).find((child) => child.tag === 'update');

      if (args.verbose || !update) {
        console.log('[call-node]');
        printNode(node, 1);
      }
      const context = groupContextFromCallNode(node);
      if (context) pendingContext = context;
    },
    onVoipLog: args.wasmLog
      ? (level, message) => console.log(`[wasm:${level}] ${message}`)
      : undefined,
  });

  const hangup = () => {
    console.log('\nSIGINT: hanging up');
    activeCall?.end();
    setTimeout(() => process.exit(130), 3000).unref();
  };
  process.once('SIGINT', hangup);

  const watchdog = setTimeout(() => {
    console.error('WATCHDOG: group call did not finish in 180s, aborting');
    activeCall?.end();
    setTimeout(() => process.exit(2), 1000).unref();
  }, 90_000);

  try {
    console.log(`Connecting with session ${resolve(args.auth)} ...`);
    await client.connect();
    console.log('Connected. VoIP stack is up.');

    const supported = client.groupCallSupported();
    console.log(`WASM group call entry point: ${supported ? 'present' : 'MISSING'}`);
    const callApis = client.callApis();
    console.log(`WASM call APIs (${callApis.length}): ${callApis.join(', ')}`);
    if (args.probe) {
      console.log(supported ? 'Probe OK (no call placed).' : 'Probe failed.');
      return;
    }
    if (!supported) throw new Error('this WASM build cannot start group calls');

    const joinOffer = async (context: GroupCallContext) => {
      console.log(
        `Joining group call ${context.callId} in ${context.groupJid} ` +
          `(${context.peers.length} peers, transaction ${context.initialGroupTransactionId ?? 0}) ...`,
      );
      activeCall = await client.joinGroupCall(context, {
        audioSource: audio === 'silence' ? 'silence' : resolve(audio),
        durationMs,
        joinAndAccept: true,
      });
    };

    if (args.listen) {
      console.log('Listening for a group-call offer. Start a group call from a phone now ...');
      const poll = setInterval(() => {
        if (!pendingContext || activeCall) return;
        const context = pendingContext;
        pendingContext = undefined;
        if (args.autojoin) void joinOffer(context);
        else
          console.log(
            'Captured a group offer (run again with --autojoin to join, or pass these values to joinGroupCall):',
            JSON.stringify(context),
          );
      }, 250);
      poll.unref();
    } else {
      console.log(`Starting an experimental group call in ${args.group} ...`);
      activeCall = await client.callGroup(args.group!, {
        audioSource: audio === 'silence' ? 'silence' : resolve(audio),
        durationMs,
      });
    }

    if (!activeCall) {
      process.once('SIGINT', () => process.exit(0));
      return;
    }
    const call = activeCall;
    call.on('ringing', () => console.log('[groupcall] ringing'));
    call.on('connected', () => console.log('[groupcall] connected'));
    call.on('ended', (reason: string) => console.log(`[groupcall] ended: ${reason}`));
    call.on('error', (error: Error) => console.error(`[groupcall] error: ${error.message}`));

    const reason = await call.waitForEnd();
    console.log(`Group call finished (${reason}).`);
  } finally {
    clearTimeout(watchdog);
    process.removeListener('SIGINT', hangup);
    client.disconnect();
  }
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);
