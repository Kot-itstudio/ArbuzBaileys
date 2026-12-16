import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../src/index.js';

describe('createLogger', () => {
  it('returns a working logger', () => {
    const log = createLogger({ level: 'silent' });
    expect(typeof log.info).toBe('function');
  });

  it('redacts session material but keeps ordinary fields', () => {
    const sink = new PassThrough();
    const chunks: string[] = [];
    sink.on('data', (c: Buffer) => chunks.push(c.toString()));
    const log = createLogger({ level: 'info', destination: sink });
    log.info({ creds: { noiseKey: { private: 'SECRET' } }, text: 'ok' }, 'hello');
    const out = chunks.join('');
    expect(out).toContain('[redacted]');
    expect(out).not.toContain('SECRET');
    expect(out).toContain('ok');
  });
});
