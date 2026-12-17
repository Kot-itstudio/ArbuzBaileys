import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';
import { fetchLatestWaWebVersion } from '../src/index.js';

const execFileAsync = promisify(execFile);

interface CheckResult {
  name: string;
  status: 'ok' | 'warn' | 'skip';
  detail: string;
}

async function checkPeer(pkg: string, feature: string): Promise<CheckResult> {
  try {
    await import(pkg);
    return { name: pkg, status: 'ok', detail: `installed (${feature})` };
  } catch {
    return { name: pkg, status: 'warn', detail: `not installed (optional for ${feature})` };
  }
}

async function checkFfmpeg(): Promise<CheckResult> {
  const bin = process.env.FFMPEG_PATH || 'ffmpeg';
  try {
    const { stdout } = await execFileAsync(bin, ['-version'], {
      timeout: 5000,
      windowsHide: true,
    });
    const firstLine = stdout.split(/\r?\n/)[0]?.trim() ?? 'available';
    return { name: 'ffmpeg', status: 'ok', detail: `${bin} -> ${firstLine}` };
  } catch {
    return {
      name: 'ffmpeg',
      status: 'warn',
      detail: `${bin} not found in PATH (needed for animated/video stickers)`,
    };
  }
}

function checkLocalDir(dir: string): CheckResult {
  if (!existsSync(dir)) {
    return { name: dir, status: 'skip', detail: 'not initialized yet' };
  }
  const entries = readdirSync(dir);
  return { name: dir, status: 'ok', detail: `${entries.length} entries present` };
}

async function main(): Promise<void> {
  const online = process.argv.includes('--online');
  const strict = process.argv.includes('--strict');
  const results: CheckResult[] = [];

  const [majorStr, minorStr] = process.versions.node.split('.');
  const major = Number(majorStr ?? 0);
  const minor = Number(minorStr ?? 0);
  const nodeOk = (major === 22 && minor >= 12) || major >= 24;
  results.push({
    name: 'node',
    status: nodeOk ? 'ok' : 'warn',
    detail: `v${process.versions.node} (${process.platform}/${process.arch})`,
  });

  const peers: [string, string][] = [
    ['better-sqlite3', 'SQLite auth & bot stores'],
    ['sharp', 'fast static sticker WebP encoding'],
    ['baileys-voip', '1:1 and group VoIP calls'],
    ['node-datachannel', 'WebRTC transport for baileys-voip'],
    ['audio-decode', 'PCM audio streaming for VoIP'],
    ['link-preview-js', 'automatic rich URL previews'],
  ];

  for (const [pkg, feature] of peers) {
    results.push(await checkPeer(pkg, feature));
  }

  results.push(await checkFfmpeg());
  results.push(checkLocalDir(join(process.cwd(), 'auth')));
  results.push(checkLocalDir(join(process.cwd(), 'data')));

  if (online) {
    try {
      const info = await fetchLatestWaWebVersion({});
      results.push({
        name: 'wa-web-version',
        status: info.isLatest ? 'ok' : 'warn',
        detail: `version=${info.version.join('.')} isLatest=${info.isLatest}`,
      });
    } catch (error) {
      results.push({
        name: 'wa-web-version',
        status: 'warn',
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  } else {
    results.push({
      name: 'wa-web-version',
      status: 'skip',
      detail: 'run with --online to probe WhatsApp Web version',
    });
  }

  console.log('ArbuzBaileys Environment Doctor\n');
  for (const item of results) {
    console.log(`[${item.status.toUpperCase().padEnd(4)}] ${item.name.padEnd(18)} ${item.detail}`);
  }

  if (strict && !nodeOk) {
    process.exitCode = 1;
  }
}

void main();
