import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { fetchLatestBaileysVersion } from '../src/index.js';
import { VoipClient } from '@paiavaliable/baileys-caller';
import type { ActiveCall } from '@paiavaliable/baileys-caller';
import { ensureFfmpegOnPath, ffprobePath } from './demo-media.js';

interface CallArgs {
  to?: string;
  audio: string;
  auth: string;
  pair?: string;
  durationMs?: number;
  help: boolean;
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

function parseArgs(argv: string[]): CallArgs {
  return {
    to: option(argv, 'to'),
    audio: option(argv, 'audio') ?? 'silence',
    auth: option(argv, 'auth') ?? './auth/caller',
    pair: option(argv, 'pair') ?? process.env.WA_PAIR_NUMBER,
    durationMs: parseDuration(option(argv, 'duration')),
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
  console.log(`Place a real 1:1 WhatsApp voice call and play an audio file.

Usage:
  npm run call -- --to=<phone number> [--audio=<file|silence>] [options]

Options:
  --to=<number>      target phone number, digits or +digits (required)
  --audio=<path>     MP3/WAV/OGG file to stream (default: silence)
  --duration=<sec>   auto-hangup after N seconds
                     (default: audio length + 2s, or 120s for silence)
  --auth=<dir>       session directory (default: ./auth/caller)
  --pair=<number>    request a pairing code instead of a QR (first link only);
                     WA_PAIR_NUMBER is used when the flag is absent

Notes:
  * Video and inbound calls are NOT supported. Group calls are experimental:
    use npm run groupcall (see README).
  * The SDK signs in with its own socket: link auth/caller as a separate
    device, or point --auth at the bot session while the bot is stopped.
  * The call ends when the file finishes (via ffprobe), the target hangs up,
    --duration expires, or you press Ctrl+C.`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  if (!args.to) throw new Error('--to=<phone number> is required (see --help)');
  if (args.to.includes('@g.us')) {
    throw new Error('group calls are experimental; use: npm run groupcall -- --group=<jid>');
  }
  const to = args.to.replace(/\D/g, '');
  if (to.length < 7) throw new Error(`"${args.to}" does not look like a phone number`);

  const audio = args.audio;
  let durationMs = args.durationMs;

  if (audio === 'silence' || audio.startsWith('lavfi:')) {
    if (durationMs === undefined) {
      console.warn('No duration given: the SDK will hang up after its default 120s.');
    }
  } else {
    const audioPath = resolve(audio);
    if (!existsSync(audioPath)) throw new Error(`audio file not found: ${audioPath}`);
    if (ensureFfmpegOnPath() === null) {
      throw new Error('ffmpeg is required to stream audio (install it or set FFMPEG_PATH)');
    }
    if (durationMs === undefined) {
      const probed = probeDurationMs(audioPath);
      if (probed === undefined) {
        console.warn('ffprobe could not read the audio length; using the 120s SDK default.');
        console.warn('Pass --duration=<sec> to control the hangup.');
      } else {
        durationMs = probed + 2000;
        console.log(
          `Audio length ${(probed / 1000).toFixed(1)}s -> call ends after ${(durationMs / 1000).toFixed(1)}s.`,
        );
      }
    }
  }

  await pinClientVersion();

  const pairNumber = args.pair?.replace(/\D/g, '');
  const client = new VoipClient({
    authDir: resolve(args.auth),
    usePairingCode: Boolean(pairNumber),
    phoneNumber: pairNumber,
  });
  let activeCall: ActiveCall | undefined;

  const hangup = () => {
    console.log('\nSIGINT: hanging up');
    activeCall?.end();
    setTimeout(() => process.exit(130), 3000).unref();
  };
  process.once('SIGINT', hangup);

  try {
    console.log(`Connecting with session ${resolve(args.auth)} ...`);
    await client.connect();
    console.log(`Placing a 1:1 voice call to +${to} ...`);
    activeCall = await client.call(to, {
      audioSource: audio === 'silence' ? 'silence' : resolve(audio),
      durationMs,
    });

    activeCall.on('ringing', () => console.log('[call] ringing'));
    activeCall.on('connected', () => console.log('[call] connected'));
    activeCall.on('ended', (reason: string) => console.log(`[call] ended: ${reason}`));
    activeCall.on('error', (error: Error) => console.error(`[call] error: ${error.message}`));

    const reason = await activeCall.waitForEnd();
    console.log(`Call finished (${reason}).`);
  } finally {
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
