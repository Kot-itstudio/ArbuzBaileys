import pino from 'pino';
import type { Logger } from 'pino';

export interface CreateLoggerOptions {
  level?: string;
  destination?: NodeJS.WritableStream;
  pretty?: boolean;
}

const REDACT_PATHS = [
  'creds',
  'authState.creds',
  'authState.creds.*',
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
  '*.noiseKey',
  '*.signedIdentityKey',
];

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const opts: pino.LoggerOptions = {
    level: options.level ?? 'info',
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
  };
  if (options.pretty && !options.destination) {
    opts.transport = { target: 'pino-pretty', options: { colorize: true } };
  }
  return options.destination ? pino(opts, options.destination) : pino(opts);
}
