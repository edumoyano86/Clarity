/**
 * In-memory server-side cache for financial market data (Finnhub and CoinGecko).
 * Prevents hammering external APIs and eliminates client-side 6-second blocking delays.
 */

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const PRICE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos
const HISTORY_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora

const priceCache = new Map<string, CacheEntry<any>>();
const historyCache = new Map<string, CacheEntry<any>>();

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

