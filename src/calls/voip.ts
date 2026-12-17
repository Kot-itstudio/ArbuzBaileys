import type * as BaileysVoip from 'baileys-voip';
import type { CallManager, CallManagerOptions } from 'baileys-voip';
import type { ArbClient } from '../client/create-client.js';

export type VoipModule = typeof BaileysVoip;

export async function loadVoipModule(): Promise<VoipModule> {
  try {
    return await import('baileys-voip');
  } catch (error) {
    const err = new Error(
      '`baileys-voip` (and `node-datachannel` in Node.js) is required for VoIP calls. Install: `npm install baileys-voip node-datachannel`.',
    );
    (err as Error & { cause?: unknown }).cause = error;
    throw err;
  }
}

export async function createVoipManager(
  client: Pick<ArbClient, 'socket'>,
  options?: CallManagerOptions,
): Promise<{ manager: CallManager; voip: VoipModule }> {
  const voip = await loadVoipModule();
  const manager = voip.createCallManager(
    client.socket as unknown as Parameters<VoipModule['createCallManager']>[0],
    options,
  );
  return { manager, voip };
}
