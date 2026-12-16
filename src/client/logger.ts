import pino from 'pino';
import type { Logger } from 'pino';

export interface CreateLoggerOptions {
  level?: string;
  destination?: NodeJS.WritableStream;
}

const REDACT_PATHS = [
  'creds',
  'authState.creds',
  'authState.keys',
  'state.keys',
  'keys',
  'noiseKey',
  'pairingEphemeralKeyPair',
  'signedIdentityKey',
  'signedPreKey',
  'advSecretKey',
  'routingInfo',
  'backupToken',
  'account',
  '*.creds',
  '*.keys',
];

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const opts = {
    level: options.level ?? 'info',
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
  };
  return options.destination ? pino(opts, options.destination) : pino(opts);
}
