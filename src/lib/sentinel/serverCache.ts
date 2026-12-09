import { createHash } from 'node:crypto';

interface CacheEntry<T> {
  value: T;
  createdAt: number;
  expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 120;
const L2_COOLDOWN_MS = 10 * 60_000;
const L2_MAX_BYTES = 700_000;
const L2_TIMEOUT_MS = 1200;

const globalCache = globalThis as typeof globalThis & {
  __clarityServerCacheStore?: Map<string, CacheEntry<unknown>>;
  __clarityServerCacheInFlight?: Map<string, Promise<unknown>>;
  __clarityServerCacheL2CooldownUntil?: number;
};

const store =
  globalCache.__clarityServerCacheStore ??
  (globalCache.__clarityServerCacheStore = new Map<string, CacheEntry<unknown>>());
const inFlight =
  globalCache.__clarityServerCacheInFlight ??
  (globalCache.__clarityServerCacheInFlight = new Map<string, Promise<unknown>>());

function pruneIfNeeded(): void {
  const now = Date.now();
  for (const [key, entry] of store.entries()) {
    if (entry.expiresAt <= now) {
      store.delete(key);
    }
  }
  while (store.size >= DEFAULT_MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) break;
    store.delete(oldestKey);
  }
}

function l2DocId(key: string): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 48);
}

function isL2Available(): boolean {
  const cooldownUntil = globalCache.__clarityServerCacheL2CooldownUntil ?? 0;
  return Date.now() >= cooldownUntil;
}

function markL2Unavailable(): void {
  globalCache.__clarityServerCacheL2CooldownUntil = Date.now() + L2_COOLDOWN_MS;
}

async function readFromL2Firestore<T>(
  collectionName: string,
  key: string
): Promise<CacheEntry<T> | null> {
  if (!isL2Available()) return null;

  try {
    const { db } = await import('@/firebase/server');
    const docPromise = db.collection(collectionName).doc(l2DocId(key)).get();
    const snap = await Promise.race([
      docPromise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('L2 cache timeout')), L2_TIMEOUT_MS)
      ),
    ]);

    if (!snap.exists) return null;
    const data = snap.data() as
      | { valueJson?: string; createdAt?: number; expiresAt?: number }
      | undefined;
    if (!data?.valueJson || !data.expiresAt || data.expiresAt <= Date.now()) {
      return null;
    }

    const parsed = JSON.parse(data.valueJson) as T;
    return {
      value: parsed,
      createdAt: Number(data.createdAt) || Date.now(),
      expiresAt: Number(data.expiresAt),
    };
  } catch {
    // Expected in local environments without GOOGLE_APPLICATION_CREDENTIALS.
    markL2Unavailable();
    return null;
  }
}

async function writeToL2Firestore<T>(
  collectionName: string,
  key: string,
  entry: CacheEntry<T>
): Promise<void> {
  if (!isL2Available()) return;

  try {
    const valueJson = JSON.stringify(entry.value);
    if (valueJson.length > L2_MAX_BYTES) return;

    const { db } = await import('@/firebase/server');
    await Promise.race([
      db.collection(collectionName).doc(l2DocId(key)).set({
        key: key.slice(0, 240),
        valueJson,
        createdAt: entry.createdAt,
        expiresAt: entry.expiresAt,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('L2 cache write timeout')), L2_TIMEOUT_MS)
      ),
    ]);
  } catch {
    markL2Unavailable();
  }
}

export interface CacheResult<T> {
  value: T;
  cached: boolean;
  cacheAgeMs: number;
}

export interface ServerCacheOptions<T> {
  forceRefresh?: boolean;
  shouldCache?: (value: T) => boolean;
  /** Optional Firestore collection name for persistent L2 cache when Admin SDK credentials exist. */
  persistL2Collection?: string;
}

/**
 * Multi-tier TTL cache with L1 memory, optional L2 Firestore persistence,
 * and singleflight request coalescing to avoid duplicate upstream fetches.
 */
export async function getOrSetServerCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  options?: ServerCacheOptions<T>
): Promise<CacheResult<T>> {
  const now = Date.now();
  const forceRefresh = Boolean(options?.forceRefresh);
  const l2Collection = options?.persistL2Collection;

  if (!forceRefresh) {
    const existing = store.get(key) as CacheEntry<T> | undefined;
    if (existing && existing.expiresAt > now) {
      return {
        value: existing.value,
        cached: true,
        cacheAgeMs: Math.max(0, now - existing.createdAt),
      };
    }
  }

  const pending = inFlight.get(key) as Promise<{ value: T; cacheHit: boolean; createdAt: number }> | undefined;
  if (pending && !forceRefresh) {
    const resolved = await pending;
    return {
      value: resolved.value,
      cached: true,
      cacheAgeMs: Math.max(0, Date.now() - resolved.createdAt),
    };
  }

  const promise = (async () => {
    try {
      if (!forceRefresh && l2Collection) {
        const l2Entry = await readFromL2Firestore<T>(l2Collection, key);
        if (l2Entry) {
          pruneIfNeeded();
          store.set(key, l2Entry);
          return {
            value: l2Entry.value,
            cacheHit: true,
            createdAt: l2Entry.createdAt,
          };
        }
      }

      const value = await loader();
      const createdAt = Date.now();
      const cacheAllowed = options?.shouldCache ? options.shouldCache(value) : true;

      if (cacheAllowed) {
        pruneIfNeeded();
        const entry: CacheEntry<T> = {
          value,
          createdAt,
          expiresAt: createdAt + Math.max(1000, ttlMs),
        };
        store.set(key, entry);
        if (l2Collection) {
          void writeToL2Firestore(l2Collection, key, entry);
        }
      }

      return { value, cacheHit: false, createdAt };
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, promise);
  const resolved = await promise;
  return {
    value: resolved.value,
    cached: resolved.cacheHit,
    cacheAgeMs: resolved.cacheHit ? Math.max(0, Date.now() - resolved.createdAt) : 0,
  };
}

export function clearSentinelServerCache(): void {
  store.clear();
  inFlight.clear();
}

export function getSentinelCacheStats(): { entries: number } {
  return { entries: store.size };
}
