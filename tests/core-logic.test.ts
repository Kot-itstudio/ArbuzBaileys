import { describe, expect, it } from 'vitest';
import { DisconnectReason, classifyDisconnect, computeDelayMs } from '../src/index.js';

describe('classifyDisconnect', () => {
  it('stops on loggedOut', () => {
    expect(classifyDisconnect(DisconnectReason.loggedOut)).toBe('stop');
  });
  it('stops on connectionReplaced', () => {
    expect(classifyDisconnect(DisconnectReason.connectionReplaced)).toBe('stop');
  });
  it('stops on forbidden (403)', () => {
    expect(classifyDisconnect(DisconnectReason.forbidden)).toBe('stop');
  });
  it('stops on multideviceMismatch (411)', () => {
    expect(classifyDisconnect(DisconnectReason.multideviceMismatch)).toBe('stop');
  });
  it('resets auth on badSession', () => {
    expect(classifyDisconnect(DisconnectReason.badSession)).toBe('reset-auth');
  });
  it('restarts on restartRequired', () => {
    expect(classifyDisconnect(DisconnectReason.restartRequired)).toBe('restart');
  });
  it('reconnects on connectionLost', () => {
    expect(classifyDisconnect(DisconnectReason.connectionLost)).toBe('reconnect');
  });
  it('reconnects on undefined code', () => {
    expect(classifyDisconnect(undefined)).toBe('reconnect');
  });
});

describe('computeDelayMs', () => {
  const opts = { baseDelayMs: 1000, maxDelayMs: 30_000 };
  it('base delay at attempt 0 with neutral rng', () => {
    expect(computeDelayMs(0, opts, () => 0.5)).toBe(1000);
  });
  it('doubles per attempt', () => {
    expect(computeDelayMs(3, opts, () => 0.5)).toBe(8000);
  });
  it('caps at maxDelayMs', () => {
    expect(computeDelayMs(10, opts, () => 0.5)).toBe(30_000);
  });
  it('jitter lower bound (-25%)', () => {
    expect(computeDelayMs(0, opts, () => 0)).toBe(750);
  });
  it('jitter upper bound (+25%)', () => {
    expect(computeDelayMs(0, opts, () => 1)).toBe(1250);
  });
  it('jitter never exceeds maxDelayMs', () => {
    expect(computeDelayMs(0, { baseDelayMs: 1000, maxDelayMs: 1000 }, () => 1)).toBe(1000);
  });
});
