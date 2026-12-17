import { describe, expect, it } from 'vitest';
import { resolveAntiBanOptions, typingDelayMs } from '../src/index.js';

describe('resolveAntiBanOptions', () => {
  it('uses conservative defaults with typing simulation off', () => {
    expect(resolveAntiBanOptions()).toEqual({
      typingSimulation: false,
      typingBaseMs: 800,
      typingPerCharMs: 35,
      typingMaxMs: 5000,
    });
  });

  it('keeps explicit overrides', () => {
    expect(
      resolveAntiBanOptions({
        typingSimulation: true,
        typingBaseMs: 100,
        typingPerCharMs: 0,
        typingMaxMs: 200,
      }),
    ).toEqual({
      typingSimulation: true,
      typingBaseMs: 100,
      typingPerCharMs: 0,
      typingMaxMs: 200,
    });
  });
});

describe('typingDelayMs', () => {
  const opts = resolveAntiBanOptions({
    typingSimulation: true,
    typingBaseMs: 500,
    typingPerCharMs: 10,
    typingMaxMs: 2000,
  });

  it('scales with text length and jitter', () => {
    expect(typingDelayMs(10, opts, () => 0.5)).toBe(600);
  });

  it('applies the lower jitter bound', () => {
    expect(typingDelayMs(10, opts, () => 0)).toBe(510);
  });

  it('applies the upper jitter bound', () => {
    expect(typingDelayMs(10, opts, () => 1)).toBe(690);
  });

  it('caps long texts at typingMaxMs', () => {
    expect(typingDelayMs(10_000, opts, () => 1)).toBe(2000);
  });

  it('never returns a negative delay', () => {
    const zero = resolveAntiBanOptions({ typingBaseMs: 0, typingPerCharMs: 0, typingMaxMs: 0 });
    expect(typingDelayMs(-5, zero, () => 0)).toBe(0);
  });
});
