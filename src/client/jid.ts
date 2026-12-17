import { areJidsSameUser, isLidUser, isPnUser, jidDecode, jidNormalizedUser } from '../baileys.js';
import type { WAMessage, WASocket } from '../baileys.js';
import type { DirectoryStore } from '../store/directory.js';

export type JidPreference = 'pn' | 'lid';

export function extractPhone(jid: string | null | undefined): string | undefined {
  if (!jid) return undefined;
  const decoded = jidDecode(jid);
  if (!decoded?.user) return undefined;
  if (decoded.server !== 's.whatsapp.net' && decoded.server !== 'c.us') return undefined;
  const digits = decoded.user.replace(/\D/g, '');
  return digits || undefined;
}

export function isSameUser(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return Boolean(areJidsSameUser(a, b));
}

export async function toPhoneJid(
  socket: Pick<WASocket, 'signalRepository'>,
  jid: string,
  directory?: Pick<DirectoryStore, 'phoneFor'>,
): Promise<string | undefined> {
  const normalized = jidNormalizedUser(jid);
  if (isPnUser(normalized)) return normalized;
  if (isLidUser(normalized)) {
    try {
      const pn = await socket.signalRepository.lidMapping.getPNForLID(normalized);
      if (pn) return jidNormalizedUser(pn);
    } catch {
      // ignore missing mapping
    }
    const fromDir = directory?.phoneFor(normalized);
    if (fromDir) return `${fromDir}@s.whatsapp.net`;
  }
  return undefined;
}

export async function toLidJid(
  socket: Pick<WASocket, 'signalRepository'>,
  jid: string,
): Promise<string | undefined> {
  const normalized = jidNormalizedUser(jid);
  if (isLidUser(normalized)) return normalized;
  if (isPnUser(normalized)) {
    try {
      const lid = await socket.signalRepository.lidMapping.getLIDForPN(normalized);
      if (lid) return jidNormalizedUser(lid);
    } catch {
      // ignore missing mapping
    }
  }
  return undefined;
}

export async function resolveJid(
  socket: Pick<WASocket, 'signalRepository'>,
  jid: string,
  prefer: JidPreference = 'pn',
  directory?: Pick<DirectoryStore, 'phoneFor'>,
): Promise<string> {
  const normalized = jidNormalizedUser(jid);
  if (prefer === 'pn') {
    return (await toPhoneJid(socket, normalized, directory)) ?? normalized;
  }
  return (await toLidJid(socket, normalized)) ?? normalized;
}

export function getSenderJid(message: WAMessage): string | undefined {
  const key = message.key as
    | (WAMessage['key'] & { participantAlt?: string; remoteJidAlt?: string })
    | undefined;
  if (!key) return undefined;
  const candidate =
    key.participantAlt ??
    key.participant ??
    key.remoteJidAlt ??
    key.remoteJid ??
    undefined;
  return candidate ? jidNormalizedUser(candidate) : undefined;
}
