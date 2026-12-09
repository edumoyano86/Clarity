import { getOrSetServerCache } from '@/lib/sentinel/serverCache';

/**
 * Server-side cache for financial market data (Finnhub, Yahoo Finance, and CoinGecko).
 * Uses L1 in-memory TTL + L2 Firestore persistence (`marketPrices`) with singleflight
 * coalescing so multiple concurrent users/assets never hammer upstream APIs.
 */

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

export const PRICE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos
export const HISTORY_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora
const MARKET_PRICES_COLLECTION = 'marketPrices';

const priceCache = new Map<string, CacheEntry<unknown>>();
const historyCache = new Map<string, CacheEntry<unknown>>();

export function getCachedMarketPrice<T>(key: string): T | null {
  const entry = priceCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > PRICE_CACHE_TTL_MS) {
    priceCache.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setCachedMarketPrice<T>(key: string, data: T): void {
  priceCache.set(key, { data, timestamp: Date.now() });
}

export function getCachedMarketHistory<T>(key: string): T | null {
  const entry = historyCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > HISTORY_CACHE_TTL_MS) {
    historyCache.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setCachedMarketHistory<T>(key: string, data: T): void {
  historyCache.set(key, { data, timestamp: Date.now() });
}

export async function getOrFetchMarketPrice<T>(
  key: string,
  loader: () => Promise<T>,
  shouldCache?: (value: T) => boolean
): Promise<T> {
  const res = await getOrSetServerCache<T>(key, PRICE_CACHE_TTL_MS, loader, {
    persistL2Collection: MARKET_PRICES_COLLECTION,
    shouldCache,
  });
  return res.value;
}

export async function getOrFetchMarketHistory<T>(
  key: string,
  loader: () => Promise<T>,
  shouldCache?: (value: T) => boolean
): Promise<T> {
  const res = await getOrSetServerCache<T>(key, HISTORY_CACHE_TTL_MS, loader, {
    persistL2Collection: MARKET_PRICES_COLLECTION,
    shouldCache,
  });
  return res.value;
}
