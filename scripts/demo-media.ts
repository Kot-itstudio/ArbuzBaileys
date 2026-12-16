import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';

let cachedFfmpeg: string | undefined;

export function resolveFfmpeg(): string {
  if (cachedFfmpeg) return cachedFfmpeg;
  if (process.env.FFMPEG_PATH) return (cachedFfmpeg = process.env.FFMPEG_PATH);
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0) {
    return (cachedFfmpeg = 'ffmpeg');
  }

  const packages = join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Packages');
  try {
    for (const dir of readdirSync(packages)) {
      if (!dir.startsWith('Gyan.FFmpeg')) continue;
      for (const build of readdirSync(join(packages, dir))) {
        const bin = join(packages, dir, build, 'bin', 'ffmpeg.exe');
        if (existsSync(bin)) return (cachedFfmpeg = bin);
      }
    }
  } catch {
    cachedFfmpeg = 'ffmpeg';
  }
  return (cachedFfmpeg = 'ffmpeg');
}

export function ffmpegAvailable(): boolean {
  return spawnSync(resolveFfmpeg(), ['-version'], { stdio: 'ignore' }).status === 0;
}

export function ensureFfmpegOnPath(): string | null {
  if (!ffmpegAvailable()) return null;
  const bin = resolveFfmpeg();
  if (bin !== 'ffmpeg') {
    process.env.PATH = `${dirname(bin)}${delimiter}${process.env.PATH ?? ''}`;
  }
  return bin;
}

export function ffprobePath(): string {
  const bin = resolveFfmpeg();
  if (bin === 'ffmpeg') return 'ffprobe';
  return join(dirname(bin), basename(bin).replace(/^ffmpeg/i, 'ffprobe'));
}

export interface DemoMedia {
  voice?: Buffer;

  video?: Buffer;

  sticker?: Buffer;
}

let cached: DemoMedia | undefined;
let generated = false;

function run(args: string[]): void {
  const result = spawnSync(resolveFfmpeg(), ['-y', '-loglevel', 'error', ...args], {
    stdio: ['ignore', 'ignore', 'pipe'],
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(result.stderr?.trim() || `ffmpeg exited with ${String(result.status)}`);
  }
}

export async function generateDemoMedia(
  log: (line: string) => void = console.log,
): Promise<DemoMedia> {
  if (generated && cached) return cached;
  generated = true;

  const ffmpeg = ensureFfmpegOnPath();
  if (!ffmpeg) {
    log(`FFMPEG NOT FOUND (${resolveFfmpeg()}): audio/video/sticker live shots are skipped.`);
    cached = {};
    return cached;
  }

  const dir = await mkdtemp(join(tmpdir(), 'arb-media-'));
  const voicePath = join(dir, 'voice.ogg');
  const videoPath = join(dir, 'video.mp4');
  const stickerPath = join(dir, 'sticker.webp');
  const media: DemoMedia = {};

  try {
    run([
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=2',
      '-c:a',
      'libopus',
      '-b:a',
      '32k',
      '-f',
      'ogg',
      voicePath,
    ]);
    media.voice = await readFile(voicePath);
  } catch (error) {
    log(`ffmpeg voice generation failed: ${String(error)}`);
  }

  try {
    run([
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=320x240:rate=15:duration=2',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=2',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
      '-movflags',
      '+faststart',
      videoPath,
    ]);
    media.video = await readFile(videoPath);
  } catch (error) {
    log(`ffmpeg video generation failed: ${String(error)}`);
  }

  try {
    run([
      '-f',
      'lavfi',
      '-i',
      'color=c=blue:s=512x512:d=1',
      '-frames:v',
      '1',
      '-c:v',
      'libwebp',
      stickerPath,
    ]);
    media.sticker = await readFile(stickerPath);
  } catch (error) {
    log(`ffmpeg sticker generation failed: ${String(error)}`);
  }

  await rm(dir, { recursive: true, force: true });
  cached = media;
  return media;
}
