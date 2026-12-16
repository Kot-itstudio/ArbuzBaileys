import { DisconnectReason } from '../baileys.js';

export type DisconnectAction = 'stop' | 'reset-auth' | 'restart' | 'reconnect';

export interface BackoffOptions {
  baseDelayMs: number;
  maxDelayMs: number;
  jitter?: number;
}

export function classifyDisconnect(statusCode: number | undefined): DisconnectAction {
  switch (statusCode) {
    case DisconnectReason.loggedOut:
    case DisconnectReason.connectionReplaced:
    case DisconnectReason.forbidden:
    case DisconnectReason.multideviceMismatch:
      return 'stop';
    case DisconnectReason.badSession:
      return 'reset-auth';
    case DisconnectReason.restartRequired:
      return 'restart';
    default:
      return 'reconnect';
  }
}

export function computeDelayMs(
  attempt: number,
  opts: BackoffOptions,
  rng: () => number = Math.random,
): number {
  const exp = Math.min(opts.maxDelayMs, opts.baseDelayMs * 2 ** Math.max(0, attempt));
  const jitter = opts.jitter ?? 0.25;
  const factor = 1 - jitter + rng() * jitter * 2;
  return Math.min(opts.maxDelayMs, Math.max(0, Math.round(exp * factor)));
}
