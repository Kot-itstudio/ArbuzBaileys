export interface AntiBanOptions {
  typingSimulation?: boolean;
  typingBaseMs?: number;
  typingPerCharMs?: number;
  typingMaxMs?: number;
}

export interface ResolvedAntiBanOptions {
  typingSimulation: boolean;
  typingBaseMs: number;
  typingPerCharMs: number;
  typingMaxMs: number;
}

export function resolveAntiBanOptions(o?: AntiBanOptions): ResolvedAntiBanOptions {
  return {
    typingSimulation: o?.typingSimulation ?? false,
    typingBaseMs: o?.typingBaseMs ?? 800,
    typingPerCharMs: o?.typingPerCharMs ?? 35,
    typingMaxMs: o?.typingMaxMs ?? 5000,
  };
}

export function typingDelayMs(
  textLength: number,
  opts: ResolvedAntiBanOptions,
  rng: () => number = Math.random,
): number {
  const raw = opts.typingBaseMs + Math.max(0, textLength) * opts.typingPerCharMs;
  const factor = 0.85 + rng() * 0.3;
  return Math.min(opts.typingMaxMs, Math.max(0, Math.round(raw * factor)));
}
