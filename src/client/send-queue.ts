export interface SendQueueOptions {
  perMinute?: number;
  minGapMs?: number;
  jitterMs?: number;
  windowMs?: number;
}

export interface ResolvedSendQueueOptions {
  perMinute: number;
  minGapMs: number;
  jitterMs: number;
  windowMs: number;
}

export function resolveSendQueueOptions(o?: SendQueueOptions): ResolvedSendQueueOptions {
  return {
    perMinute: o?.perMinute ?? 20,
    minGapMs: o?.minGapMs ?? 1500,
    jitterMs: o?.jitterMs ?? 750,
    windowMs: o?.windowMs ?? 60_000,
  };
}

export function nextSendDelayMs(
  history: readonly number[],
  now: number,
  opts: ResolvedSendQueueOptions,
  rng: () => number = Math.random,
): number {
  const recent = history.filter((t) => now - t < opts.windowMs);
  let delay = 0;

  if (recent.length >= opts.perMinute) {
    const oldest = recent[0] ?? now;
    delay = Math.max(delay, oldest + opts.windowMs - now);
  }

  const last = recent[recent.length - 1];
  if (last !== undefined) {
    const gap = opts.minGapMs + Math.round(rng() * opts.jitterMs);
    delay = Math.max(delay, last + gap - now);
  }

  return Math.max(0, delay);
}

export class SendQueue {
  private readonly opts: ResolvedSendQueueOptions;
  private history: number[] = [];
  private chain: Promise<void> = Promise.resolve();

  constructor(
    options: SendQueueOptions = {},
    private readonly rng: () => number = Math.random,
  ) {
    this.opts = resolveSendQueueOptions(options);
  }

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.chain.then(() => this.run(task));
    this.chain = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async run<T>(task: () => Promise<T>): Promise<T> {
    const now = Date.now();
    this.history = this.history.filter((t) => now - t < this.opts.windowMs);
    const delay = nextSendDelayMs(this.history, now, this.opts, this.rng);
    if (delay > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, delay));
    }
    this.history.push(Date.now());
    return task();
  }
}
