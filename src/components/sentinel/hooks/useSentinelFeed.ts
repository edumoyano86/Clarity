'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchChannelWithMeta,
  type LiveFeedRequestOptions,
} from '@/lib/sentinel/liveFetcher';
import type { FeedApiMeta, FeedItem, VaultApiMeta } from '@/lib/sentinel/types';

interface CacheEntry {
  items: FeedItem[];
  vaultMeta?: VaultApiMeta;
  feedMeta?: FeedApiMeta;
  fetchedAt: number;
}

const CLIENT_CACHE_TTL_MS = 60_000;
const CLIENT_CACHE_MAX_ENTRIES = 25;

export interface UseSentinelFeedParams {
  activeCategory: string;
  isAll: boolean;
  isVault: boolean;
  vaultUnlockedAndVerified: boolean;
  loadSavedCollection: () => Promise<FeedItem[]>;
  requestOptions: LiveFeedRequestOptions;
}

export function useSentinelFeed({
  activeCategory,
  isAll,
  isVault,
  vaultUnlockedAndVerified,
  loadSavedCollection,
  requestOptions,
}: UseSentinelFeedParams) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [vaultMeta, setVaultMeta] = useState<VaultApiMeta | undefined>(undefined);
  const [feedMeta, setFeedMeta] = useState<FeedApiMeta | undefined>(undefined);
  const [page, setPage] = useState<number>(1);

  const cacheRef = useRef<Map<string, CacheEntry>>(new Map());
  const abortRef = useRef<AbortController | null>(null);

  const buildCacheKey = useCallback(
    (pageNum = 1) =>
      JSON.stringify({
        activeCategory,
        page: pageNum,
        country: requestOptions.country,
        topic: requestOptions.topic,
        sort: requestOptions.sort,
        language: requestOptions.language,
        discipline: requestOptions.discipline,
        searchTerm: requestOptions.searchTerm,
        affinityTerms: requestOptions.affinityTerms,
        mode: requestOptions.mode,
        provider: requestOptions.provider,
        enabledProviders: requestOptions.enabledProviders,
        blockedTerms: requestOptions.blockedTerms,
        orientation: requestOptions.orientation,
        duration: requestOptions.duration,
      }),
    [activeCategory, requestOptions]
  );

  const pruneCache = () => {
    while (cacheRef.current.size > CLIENT_CACHE_MAX_ENTRIES) {
      const oldestKey = cacheRef.current.keys().next().value;
      if (!oldestKey) break;
      cacheRef.current.delete(oldestKey);
    }
  };

  const loadChannel = useCallback(
    async (opts: { forceRefresh?: boolean; silent?: boolean } = {}) => {
      const { forceRefresh = false, silent = false } = opts;

      // Cancel any in-flight request when switching tabs or filters rapidly
      if (abortRef.current) {
        abortRef.current.abort();
      }

      if (isVault && !vaultUnlockedAndVerified) {
        setItems([]);
        setVaultMeta(undefined);
        setLoading(false);
        setIsRefreshing(false);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      setPage(1);
      setErrorMessage(null);

      if (isAll) {
        if (!silent) setLoading(true);
        try {
          const saved = await loadSavedCollection();
          if (!controller.signal.aborted) {
            setItems(saved);
            setVaultMeta(undefined);
            setFeedMeta(undefined);
          }
        } catch (err) {
          if (!controller.signal.aborted) {
            setErrorMessage(err instanceof Error ? err.message : 'Error cargando colección');
            setItems([]);
          }
        } finally {
          if (!controller.signal.aborted) {
            setLoading(false);
            setIsRefreshing(false);
          }
        }
        return;
      }

      const key = buildCacheKey(1);
      const cached = !forceRefresh ? cacheRef.current.get(key) : undefined;
      const isFresh = cached && Date.now() - cached.fetchedAt < CLIENT_CACHE_TTL_MS;

      if (isFresh) {
        setItems(cached.items);
        setVaultMeta(cached.vaultMeta);
        setFeedMeta(cached.feedMeta);
        setLoading(false);
        setIsRefreshing(false);
        return;
      }

      if (!silent) setLoading(true);

      try {
        const res = await fetchChannelWithMeta(activeCategory, {
          ...requestOptions,
          page: 1,
          forceRefresh,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setItems(res.items);
        setVaultMeta(res.vaultMeta);
        setFeedMeta(res.feedMeta);

        if (res.items.length > 0) {
          cacheRef.current.set(key, {
            items: res.items,
            vaultMeta: res.vaultMeta,
            feedMeta: res.feedMeta,
            fetchedAt: Date.now(),
          });
          pruneCache();
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMessage(err instanceof Error ? err.message : 'Error al conectar con el canal en vivo');
        setItems([]);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [
      activeCategory,
      buildCacheKey,
      isAll,
      isVault,
      loadSavedCollection,
      requestOptions,
      vaultUnlockedAndVerified,
    ]
  );

  const loadMoreVault = useCallback(async () => {
    if (!isVault || !vaultUnlockedAndVerified || isLoadingMore) return;
    if (vaultMeta && !vaultMeta.hasMore) return;

    const nextPage = page + 1;
    setIsLoadingMore(true);
    setErrorMessage(null);

    try {
      const res = await fetchChannelWithMeta('Bóveda Oscura', {
        ...requestOptions,
        page: nextPage,
      });

      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.url || i.url_origen || i.id));
        const uniqueIncoming = res.items.filter(
          (i) => !seen.has(i.url || i.url_origen || i.id)
        );
        return [...prev, ...uniqueIncoming];
      });
      setVaultMeta(res.vaultMeta);
      setPage(nextPage);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMessage(err instanceof Error ? err.message : 'Error cargando más resultados');
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, isVault, page, requestOptions, vaultMeta, vaultUnlockedAndVerified]);

  const refresh = useCallback(() => {
    setIsRefreshing(true);
    void loadChannel({ forceRefresh: true, silent: true });
  }, [loadChannel]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return {
    items,
    setItems,
    loading,
    isLoadingMore,
    isRefreshing,
    errorMessage,
    vaultMeta,
    feedMeta,
    page,
    loadChannel,
    loadMoreVault,
    refresh,
  };
}
