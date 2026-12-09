'use client';

import { fetchWithFirebaseAuth } from './authFetch';
import type {
  FeedApiMeta,
  FeedApiResponse,
  FeedItem,
  VaultApiMeta,
  VaultApiResponse,
  VaultConcreteProvider,
  VaultDurationFilter,
  VaultOrientation,
  VaultProviderId,
} from './types';
import { parseDurationToSeconds } from './vaultParsers';

export { parseDurationToSeconds };

export interface LiveFeedRequestOptions {
  country?: string;
  newsCountry?: string;
  topic?: string;
  newsTopic?: string;
  techTopic?: string;
  vaultTopic?: string;
  sort?: string;
  newsSort?: string;
  language?: string;
  sportsLanguage?: string;
  discipline?: string;
  sportsDiscipline?: string;
  search?: string;
  searchTerm?: string;
  query?: string;
  affinityTerms?: string[];
  mode?: 'name' | 'ingredients';
  minDiscount?: number;
  provider?: VaultProviderId | string;
  vaultProvider?: VaultProviderId | string;
  enabledProviders?: VaultConcreteProvider[];
  blockedTerms?: string[];
  orientation?: VaultOrientation | string;
  duration?: VaultDurationFilter;
  vaultDuration?: VaultDurationFilter;
  page?: number;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}

async function fetchJsonWithSignal<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetchWithFirebaseAuth(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(errBody?.error || `Error BFF HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function fetchSportsFeed(
  options: LiveFeedRequestOptions = {}
): Promise<FeedItem[]> {
  const { items } = await fetchFeedWithMeta('Deportes', options);
  return items;
}

export const fetchMTBFeed = (opts: LiveFeedRequestOptions = {}) =>
  fetchSportsFeed({ discipline: 'mtb', ...opts });

export async function fetchNewsFeed(
  options: LiveFeedRequestOptions = {}
): Promise<FeedItem[]> {
  const { items } = await fetchFeedWithMeta('Noticias', options);
  return items;
}

export const fetchTechFeed = (opts: LiveFeedRequestOptions = {}) =>
  fetchNewsFeed({ topic: opts.topic || 'tecnologia', ...opts });

export async function fetchDealsFeed(
  options: LiveFeedRequestOptions = {}
): Promise<FeedItem[]> {
  const { items } = await fetchFeedWithMeta('Cazador de Precios', options);
  return items;
}

export async function fetchPastry(
  searchTerm = '',
  options: LiveFeedRequestOptions = {}
): Promise<FeedItem[]> {
  const { items } = await fetchFeedWithMeta('Laboratorio (Pastelería)', {
    ...options,
    searchTerm,
  });
  return items;
}

export const fetchRecipesFeed = fetchPastry;

/** Calls server BFF `/api/sentinel/vault` and returns both items and telemetry/pagination metadata. */
export async function fetchVaultFeedWithMeta(
  options: LiveFeedRequestOptions = {}
): Promise<VaultApiResponse> {
  const params = new URLSearchParams();
  params.set('provider', String(options.provider || options.vaultProvider || 'all'));
  params.set('orientation', String(options.orientation || 'Todo'));
  params.set('duration', String(options.duration || options.vaultDuration || 'all'));
  params.set('page', String(Math.max(1, options.page || 1)));

  const topic = (options.topic || options.vaultTopic || '').trim();
  if (topic) params.set('topic', topic);

  const search = (options.searchTerm || options.search || '').trim();
  if (search) params.set('search', search);

  if (options.affinityTerms && options.affinityTerms.length > 0) {
    params.set('affinity', options.affinityTerms.slice(0, 2).join(','));
  }

  if (options.enabledProviders && options.enabledProviders.length > 0) {
    params.set('enabledProviders', options.enabledProviders.join(','));
  }

  if (options.blockedTerms && options.blockedTerms.length > 0) {
    params.set('blocked', options.blockedTerms.slice(0, 30).join(','));
  }

  if (options.forceRefresh) params.set('refresh', '1');

  return await fetchJsonWithSignal<VaultApiResponse>(
    `/api/sentinel/vault?${params.toString()}`,
    options.signal
  );
}

export async function fetchVaultFeed(
  options: LiveFeedRequestOptions = {}
): Promise<FeedItem[]> {
  const { items } = await fetchVaultFeedWithMeta(options);
  return items;
}

/** Calls server BFF `/api/sentinel/feed` for RSS, News, Sports, Deals, or Pastry channels. */
export async function fetchFeedWithMeta(
  category: string,
  options: LiveFeedRequestOptions = {}
): Promise<FeedApiResponse> {
  const params = new URLSearchParams();
  params.set('category', category);

  const country = options.newsCountry || options.country;
  if (country) params.set('country', country);

  const topic = options.newsTopic || options.techTopic || options.topic;
  if (topic) params.set('topic', topic);

  const sort = options.newsSort || options.sort;
  if (sort) params.set('sort', sort);

  const language = options.sportsLanguage || options.language;
  if (language) params.set('language', language);

  const discipline = options.sportsDiscipline || options.discipline;
  if (discipline) params.set('discipline', discipline);

  const search = (options.searchTerm || options.search || options.query || '').trim();
  if (search) params.set('search', search);

  if (options.mode) params.set('mode', options.mode);

  if (options.forceRefresh) params.set('refresh', '1');

  return await fetchJsonWithSignal<FeedApiResponse>(
    `/api/sentinel/feed?${params.toString()}`,
    options.signal
  );
}

export interface ChannelFetchResult {
  items: FeedItem[];
  vaultMeta?: VaultApiMeta;
  feedMeta?: FeedApiMeta;
}

/** Unified channel fetcher returning normalized items and BFF telemetry/pagination meta. */
export async function fetchChannelWithMeta(
  category: string,
  options: LiveFeedRequestOptions = {}
): Promise<ChannelFetchResult> {
  if (category === 'Bóveda' || category === 'Bóveda Oscura') {
    const res = await fetchVaultFeedWithMeta(options);
    return { items: res.items, vaultMeta: res.meta };
  }
  const res = await fetchFeedWithMeta(category, options);
  return { items: res.items, feedMeta: res.meta };
}

export async function fetchLiveFeedByCategory(
  category: string,
  options: LiveFeedRequestOptions = {}
): Promise<FeedItem[]> {
  const { items } = await fetchChannelWithMeta(category, options);
  return items;
}
