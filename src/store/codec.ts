export function toUnixSeconds(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : 0;
  }
  if (value && typeof value === 'object') {
    const candidate = value as { toNumber?: () => number; low?: number; high?: number };
    if (typeof candidate.toNumber === 'function') return candidate.toNumber();
    if (typeof candidate.low === 'number' && typeof candidate.high === 'number') {
      return candidate.low + candidate.high * 2 ** 32;
    }
  }
  return 0;
}

export function encodeStoreJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== 'object') return item;
    if (item instanceof Uint8Array) {
      return { $bytes: Buffer.from(item).toString('base64') };
    }
    const candidate = item as {
      type?: unknown;
      data?: unknown;
      toNumber?: unknown;
    };
    if (candidate.type === 'Buffer' && Array.isArray(candidate.data)) {
      return { $bytes: Buffer.from(candidate.data as number[]).toString('base64') };
    }
    if (typeof candidate.toNumber === 'function') {
      return { $long: String(item) };
    }
    return item;
  });
}

export function decodeStoreJson<T>(raw: string): T | undefined {
  try {
    return JSON.parse(raw, (_key, value: unknown) => {
      if (!value || typeof value !== 'object') return value;
      const tagged = value as { $bytes?: unknown; $long?: unknown };
      if (typeof tagged.$bytes === 'string') return Buffer.from(tagged.$bytes, 'base64');
      if (typeof tagged.$long === 'string') {
        const numeric = Number(tagged.$long);
        return Number.isSafeInteger(numeric) ? numeric : tagged.$long;
      }
      return value;
    }) as T;
  } catch {
    return undefined;
  }
}
