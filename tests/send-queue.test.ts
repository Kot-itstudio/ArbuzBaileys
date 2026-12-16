import { describe, expect, it } from 'vitest';
import { SendQueue, nextSendDelayMs, resolveSendQueueOptions } from '../src/index.js';

const opts = resolveSendQueueOptions({
  perMinute: 2,
  minGapMs: 1500,
  jitterMs: 750,
  windowMs: 10_000,
});

describe('nextSendDelayMs', () => {
  it('no history -> send immediately', () => {
    expect(nextSendDelayMs([], 10_000, opts, () => 0)).toBe(0);
  });
  it('waits for the minimum gap', () => {
    expect(nextSendDelayMs([9500], 10_000, opts, () => 0)).toBe(1000);
  });
  it('adds jitter on top of the gap', () => {
    expect(nextSendDelayMs([10_000], 10_000, opts, () => 1)).toBe(2250);
  });
  it('waits for window slot when limit reached', () => {
    expect(nextSendDelayMs([1000, 9000], 10_000, opts, () => 0)).toBe(1000);
  });
  it('prunes timestamps outside the window', () => {
    expect(nextSendDelayMs([-120_000], 10_000, opts, () => 0)).toBe(0);
  });
  it('takes the max of both constraints', () => {
    expect(nextSendDelayMs([1000, 9900], 10_000, opts, () => 0)).toBe(1400);
  });
});

describe('SendQueue', () => {
  it('executes tasks in submission order', async () => {
    const q = new SendQueue({ perMinute: 1000, minGapMs: 2, jitterMs: 0 });
    const order: number[] = [];
    await Promise.all([
      q.enqueue(async () => {
        order.push(1);
      }),
      q.enqueue(async () => {
        order.push(2);
      }),
      q.enqueue(async () => {
        order.push(3);
      }),
    ]);
    expect(order).toEqual([1, 2, 3]);
  });
});
