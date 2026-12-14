export interface TtlCacheOptions {
  ttlMs: number;
  /** Oldest entries are dropped beyond this size. */
  maxEntries: number;
}

interface Entry<V> {
  value: V;
  expiresAt: number;
}

/**
 * In-process cache with a fixed time-to-live. Concurrent loads of one key share a single in-flight
 * promise. A rejected load is not cached.
 */
export class TtlCache<V> {
  private readonly entries = new Map<string, Entry<V>>();
  private readonly inflight = new Map<string, Promise<V>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor({ ttlMs, maxEntries }: TtlCacheOptions) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  async getOrLoad(key: string, load: () => Promise<V>): Promise<V> {
    const cached = this.entries.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const pending = this.inflight.get(key);
    if (pending) {
      return pending;
    }

    // After a `clear` this load is no longer the one of its key: it answers its callers, is not kept, and leaves a
    // later load of the key in place.
    const loading: Promise<V> = load()
      .then((value) => {
        if (this.inflight.get(key) === loading) {
          this.store(key, value);
        }
        return value;
      })
      .finally(() => {
        if (this.inflight.get(key) === loading) {
          this.inflight.delete(key);
        }
      });
    this.inflight.set(key, loading);

    return loading;
  }

  clear(): void {
    this.entries.clear();
    this.inflight.clear();
  }

  private store(key: string, value: V): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });

    for (const oldestKey of this.entries.keys()) {
      if (this.entries.size <= this.maxEntries) {
        break;
      }
      this.entries.delete(oldestKey);
    }
  }
}
