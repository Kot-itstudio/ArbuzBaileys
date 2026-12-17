export interface SendQueueOptions {
  perMinute?: number;
  minGapMs?: number;
  jitterMs?: number;
  windowMs?: number;
  scope?: 'global' | 'per-chat';
}

export interface ResolvedSendQueueOptions {
  perMinute: number;
  minGapMs: number;
  jitterMs: number;
  windowMs: number;
  scope: 'global' | 'per-chat';
}

export interface SendQueueStats {
  pending: number;
  completed: number;
  failed: number;
  lastSentAt?: number;
}

export function resolveSendQueueOptions(o?: SendQueueOptions): ResolvedSendQueueOptions {
  return {
    perMinute: o?.perMinute ?? 20,
    minGapMs: o?.minGapMs ?? 1500,
    jitterMs: o?.jitterMs ?? 750,
    windowMs: o?.windowMs ?? 60_000,
    scope: o?.scope ?? 'global',
  };
}

export function nextSendDelayMs(
  history: readonly number[],
  now: number,
  opts: Pick<ResolvedSendQueueOptions, 'perMinute' | 'minGapMs' | 'jitterMs' | 'windowMs'>,
  rng: () => number = Math.random,
  lastKeyTimestamp?: number,
): number {
  const recent = history.filter((t) => now - t < opts.windowMs);
  let delay = 0;

  if (recent.length >= opts.perMinute) {
    const oldest = recent[0] ?? now;
    delay = Math.max(delay, oldest + opts.windowMs - now);
  }

  const last = lastKeyTimestamp ?? recent[recent.length - 1];
  if (last !== undefined) {
    const gap = opts.minGapMs + Math.round(rng() * opts.jitterMs);
    delay = Math.max(delay, last + gap - now);
  }

  return Math.max(0, delay);
}

interface PendingEntry {
  cancelled: boolean;
  reject: (reason?: unknown) => void;
}

export class SendQueue {
  private readonly opts: ResolvedSendQueueOptions;
  private history: number[] = [];
  private readonly lastByKey = new Map<string, number>();
  private readonly chains = new Map<string, Promise<void>>();
  private readonly pending = new Set<PendingEntry>();
  private completedCount = 0;
  private failedCount = 0;
  private lastSentAt: number | undefined;

  constructor(
    options: SendQueueOptions = {},
    private readonly rng: () => number = Math.random,
  ) {
    this.opts = resolveSendQueueOptions(options);
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  stats(): SendQueueStats {
    return {
      pending: this.pending.size,
      completed: this.completedCount,
      failed: this.failedCount,
      lastSentAt: this.lastSentAt,
    };
  }

  enqueue<T>(task: () => Promise<T>, key = 'global'): Promise<T> {
    const lane = this.opts.scope === 'per-chat' ? key : 'global';
    const previous = this.chains.get(lane) ?? Promise.resolve();

    let rejectOuter!: (reason?: unknown) => void;
    let resolveOuter!: (value: T | PromiseLike<T>) => void;
    const outer = new Promise<T>((resolve, reject) => {
      resolveOuter = resolve;
      rejectOuter = reject;
    });

    const entry: PendingEntry = { cancelled: false, reject: rejectOuter };
    this.pending.add(entry);

    const next = previous
      .then(async () => {
        if (entry.cancelled) return;
        const value = await this.run(task, lane);
        this.pending.delete(entry);
        resolveOuter(value);
      })
      .catch((error) => {
        this.pending.delete(entry);
        if (!entry.cancelled) rejectOuter(error);
      })
      .finally(() => {
        this.pending.delete(entry);
        if (this.chains.get(lane) === next) {
          this.chains.delete(lane);
        }
      });

    this.chains.set(lane, next);
    return outer;
  }

  clear(reason: Error = new Error('SendQueue cleared')): void {
    for (const entry of this.pending) {
      entry.cancelled = true;
      entry.reject(reason);
    }
    this.pending.clear();
    this.chains.clear();
  }

  private async run<T>(task: () => Promise<T>, lane: string): Promise<T> {
    const now = Date.now();
    this.history = this.history.filter((t) => now - t < this.opts.windowMs);
    const lastForLane = this.opts.scope === 'per-chat' ? this.lastByKey.get(lane) : undefined;
    const delay = nextSendDelayMs(this.history, now, this.opts, this.rng, lastForLane);
    if (delay > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, delay));
    }
    const ts = Date.now();
    this.history.push(ts);
    if (this.opts.scope === 'per-chat') {
      this.lastByKey.set(lane, ts);
      if (this.lastByKey.size > 500) {
        const oldestKey = this.lastByKey.keys().next().value;
        if (oldestKey !== undefined) this.lastByKey.delete(oldestKey);
      }
    }
    try {
      const value = await task();
      this.completedCount += 1;
      this.lastSentAt = Date.now();
      return value;
    } catch (error) {
      this.failedCount += 1;
      throw error;
    }
  }
}
