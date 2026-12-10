import { safeExternalFetch } from './security';
import type {
  FeedItem,
  ProviderHealth,
  VaultConcreteProvider,
  VaultDurationFilter,
  VaultOrientation,
  VaultProviderId,
} from './types';
import {
  filterVaultItemsByBlacklist,
  isCleanOrientationMatch,
  type NormalizedVaultQuery,
  normalizeVaultQuery,
  parsePornhubApiVideos,
  parseRedTubeApiVideos,
  parseXHamsterHtml,
  parseXVideosHtml,
  parseYouJizzHtml,
  type PornhubRawVideo,
  type RedTubeWrapper,
} from './vaultParsers';

interface VaultParseContext extends NormalizedVaultQuery {
  duration: VaultDurationFilter;
  maxItems: number;
  page: number;
}

async function fetchXVideosItems(ctx: VaultParseContext, signal?: AbortSignal): Promise<FeedItem[]> {
  const buildXvUrl = (pIdx: number): string => {
    const durf =
      ctx.duration === 'short'
        ? '&durf=3-10min'
        : ctx.duration === 'medium'
          ? '&durf=10-20min'
          : ctx.duration === 'long'
            ? '&durf=20min_more'
            : '';
    const pParam = pIdx > 0 ? `&p=${pIdx}` : '';

    if (ctx.query || ctx.duration !== 'all') {
      if (ctx.isGay) {
        const xvGayQ = ctx.query
          ? /\bgay\b/i.test(ctx.query)
            ? ctx.query
            : `gay ${ctx.query}`
          : 'gay';
        return `https://www.xvideos.com/?k=${encodeURIComponent(xvGayQ)}&typef=gay${durf}${pParam}`;
      }
      if (ctx.isTrans) {
        return `https://www.xvideos.com/?k=${encodeURIComponent(ctx.query || 'trans')}&typef=shemale${durf}${pParam}`;
      }
      if (ctx.isBi) {
        return `https://www.xvideos.com/?k=${encodeURIComponent(ctx.query ? `bisexual ${ctx.query}` : 'bisexual')}${durf}${pParam}`;
      }
      return `https://www.xvideos.com/?k=${encodeURIComponent(ctx.query || 'hd')}${durf}${pParam}`;
    }
    if (ctx.isGay) {
      return pIdx > 0
        ? `https://www.xvideos.com/?k=gay&typef=gay&p=${pIdx}`
        : 'https://www.xvideos.com/gay';
    }
    if (ctx.isTrans) {
      return pIdx > 0
        ? `https://www.xvideos.com/?k=trans&typef=shemale&p=${pIdx}`
        : 'https://www.xvideos.com/trans';
    }
    if (ctx.isBi) {
      return `https://www.xvideos.com/?k=bisexual${pParam}`;
    }
    return pIdx > 0 ? `https://www.xvideos.com/new/${pIdx}` : 'https://www.xvideos.com/';
  };

  const pageIdx = Math.max(0, ctx.page - 1);
  const res = await safeExternalFetch(buildXvUrl(pageIdx), { timeoutMs: 11000, signal });
  const parseOpts = {
    query: ctx.query,
    isGay: ctx.isGay,
    isTrans: ctx.isTrans,
    isBi: ctx.isBi,
    isHetero: ctx.isHetero,
    duration: ctx.duration,
    maxItems: ctx.maxItems,
  };
  let items = parseXVideosHtml(res.body, parseOpts);

  if (items.length < 8 && ctx.duration !== 'all' && ctx.maxItems > 20) {
    const nextRes = await safeExternalFetch(buildXvUrl(pageIdx + 1), {
      timeoutMs: 9000,
      signal,
    }).catch(() => null);
    if (nextRes?.body) {
      const seen = new Set(items.map((it) => it.url));
      const extra = parseXVideosHtml(nextRes.body, {
        ...parseOpts,
        maxItems: ctx.maxItems - items.length,
      }).filter((it) => !seen.has(it.url));
      items = [...items, ...extra];
    }
  }

  return items;
}

async function fetchXHamsterItems(ctx: VaultParseContext, signal?: AbortSignal): Promise<FeedItem[]> {
  const pageSegment = ctx.page > 1 ? `/${ctx.page}` : '';
  let baseUrl: string;
  if (ctx.isGay) {
    baseUrl = ctx.query
      ? `https://xhamster.com/gay/search/${encodeURIComponent(ctx.query)}${pageSegment}`
      : `https://xhamster.com/gay${pageSegment}`;
  } else if (ctx.isTrans) {
    baseUrl = ctx.query
      ? `https://xhamster.com/shemale/search/${encodeURIComponent(ctx.query)}${pageSegment}`
      : `https://xhamster.com/shemale${pageSegment}`;
  } else if (ctx.isBi) {
    baseUrl = `https://xhamster.com/search/${encodeURIComponent(ctx.query ? `bisexual ${ctx.query}` : 'bisexual')}${pageSegment}`;
  } else {
    baseUrl = ctx.query
      ? `https://xhamster.com/search/${encodeURIComponent(ctx.query)}${pageSegment}`
      : `https://xhamster.com/best/weekly${pageSegment}`;
  }

  const suffixes =
    ctx.duration === 'short'
      ? ['?max-duration=10']
      : ctx.duration === 'medium'
        ? ['?min-duration=10&max-duration=20']
        : ctx.duration === 'long'
          ? ['?min-duration=30', '?min-duration=10']
          : [''];

  const htmlPages = await Promise.all(
    suffixes.map((s) =>
      safeExternalFetch(`${baseUrl}${s}`, { timeoutMs: 11000, signal })
        .then((r) => r.body)
        .catch(() => '')
    )
  );

  const items: FeedItem[] = [];
  const seen = new Set<string>();
  const parseOpts = {
    query: ctx.query,
    isGay: ctx.isGay,
    isTrans: ctx.isTrans,
    isBi: ctx.isBi,
    isHetero: ctx.isHetero,
    duration: ctx.duration,
    seen,
  };

  for (const html of htmlPages) {
    if (!html || items.length >= ctx.maxItems) continue;
    const chunkItems = parseXHamsterHtml(html, {
      ...parseOpts,
      maxItems: ctx.maxItems - items.length,
    });
    items.push(...chunkItems);
  }

  // Fallback without duration query or using global /search/gay+<query> if needed
  if (items.length === 0 && (ctx.duration !== 'all' || (ctx.isGay && ctx.query))) {
    const fallbackUrl =
      ctx.isGay && ctx.query
        ? `https://xhamster.com/search/${encodeURIComponent(/\bgay\b/i.test(ctx.query) ? ctx.query : `gay ${ctx.query}`)}${pageSegment}`
        : baseUrl;
    const fallbackHtml = await safeExternalFetch(fallbackUrl, {
      timeoutMs: 10000,
      signal,
    })
      .then((r) => r.body)
      .catch(() => '');
    if (fallbackHtml) {
      items.push(
        ...parseXHamsterHtml(fallbackHtml, {
          ...parseOpts,
          maxItems: ctx.maxItems,
        })
      );
    }
  }

  if (htmlPages.every((h) => !h) && items.length === 0) {
    throw new Error('Sin respuesta HTML de xHamster');
  }

  return items;
}

const PORNHUB_GAY_CATEGORY_MAP: Record<string, string> = {
  amateur: 'amateur-gay',
  anal: 'anal-gay',
  asian: 'asian-gay',
  bareback: 'bareback-gay',
  bear: 'bear-gay',
  creampie: 'creampie-gay',
  daddy: 'daddy-gay',
  fetish: 'fetish-gay',
  bdsm: 'fetish-gay',
  gay: 'gay',
  group: 'group-gay',
  threesome: 'group-gay',
  trio: 'group-gay',
  hd: 'hd-porn-gay',
  '4k': 'hd-porn-gay',
  japanese: 'japanese-gay',
  latino: 'latino-gay',
  massage: 'massage-gay',
  mature: 'mature-gay',
  muscle: 'muscle-gay',
  pov: 'pov-gay',
  vintage: 'vintage-gay',
};

function slugifyYouJizzQuery(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function fetchRedTubeItems(ctx: VaultParseContext, signal?: AbortSignal): Promise<FeedItem[]> {
  const params = new URLSearchParams({
    data: 'redtube.Videos.searchVideos',
    output: 'json',
    thumbsize: 'big',
    ordering: 'mostviewed',
  });

  if (ctx.isGay) {
    if (ctx.query && !/^gay$/i.test(ctx.query)) {
      params.set('search', /\bgay\b/i.test(ctx.query) ? ctx.query : `gay ${ctx.query}`);
    } else {
      params.append('tags[]', 'gay');
    }
  } else if (ctx.isTrans) {
    if (ctx.query) params.set('search', `shemale ${ctx.query}`);
    else params.set('category', 'transgender');
  } else if (ctx.isBi) {
    if (ctx.query) params.set('search', `bisexual ${ctx.query}`);
    else params.append('tags[]', 'bisexual');
  } else if (ctx.query) {
    params.set('search', ctx.query);
  } else if (ctx.duration === 'all') {
    params.set('period', 'weekly');
  }

  const span = ctx.duration !== 'all' ? 4 : ctx.maxItems > 20 ? 2 : 1;
  const startPage = (ctx.page - 1) * span + 1;
  const pages = Array.from({ length: span }, (_, idx) => startPage + idx);

  const rawPages = await Promise.all(
    pages.map((p) => {
      const pParams = new URLSearchParams(params);
      pParams.set('page', String(p));
      return safeExternalFetch(`https://api.redtube.com/?${pParams.toString()}`, {
        timeoutMs: 11000,
        signal,
      })
        .then((r) => (JSON.parse(r.body)?.videos || []) as RedTubeWrapper[])
        .catch(() => [] as RedTubeWrapper[]);
    })
  );

  return parseRedTubeApiVideos(rawPages.flat(), {
    query: ctx.query,
    isGay: ctx.isGay,
    isTrans: ctx.isTrans,
    isBi: ctx.isBi,
    isHetero: ctx.isHetero,
    duration: ctx.duration,
    maxItems: ctx.maxItems,
  });
}

async function fetchYouJizzItems(ctx: VaultParseContext, signal?: AbortSignal): Promise<FeedItem[]> {
  const span = ctx.duration !== 'all' ? 4 : ctx.maxItems > 20 ? 2 : 1;
  const startPage = (ctx.page - 1) * span + 1;
  const pages = Array.from({ length: span }, (_, idx) => startPage + idx);

  const buildUrl = (p: number, forceRawQuery = false): string => {
    const cleanQ = ctx.query.trim();
    if (forceRawQuery && cleanQ) {
      return `https://www.youjizz.com/search/${slugifyYouJizzQuery(cleanQ) || 'popular'}-${p}.html`;
    }
    if (ctx.isGay) {
      if (!cleanQ || /^gay$/i.test(cleanQ)) {
        return `https://www.youjizz.com/categories/gay-${p}.html`;
      }
      const q = /\bgay\b/i.test(cleanQ) ? cleanQ : `gay ${cleanQ}`;
      return `https://www.youjizz.com/search/${slugifyYouJizzQuery(q) || 'gay'}-${p}.html`;
    }
    if (ctx.isTrans) {
      if (!cleanQ) {
        return `https://www.youjizz.com/categories/shemale-${p}.html`;
      }
      const q = /\b(trans|shemale|transgender)\b/i.test(cleanQ) ? cleanQ : `shemale ${cleanQ}`;
      return `https://www.youjizz.com/search/${slugifyYouJizzQuery(q) || 'shemale'}-${p}.html`;
    }
    if (ctx.isBi) {
      const q = !cleanQ
        ? 'bisexual'
        : /\bbisexual\b/i.test(cleanQ)
          ? cleanQ
          : `bisexual ${cleanQ}`;
      return `https://www.youjizz.com/search/${slugifyYouJizzQuery(q) || 'bisexual'}-${p}.html`;
    }
    if (cleanQ) {
      return `https://www.youjizz.com/search/${slugifyYouJizzQuery(cleanQ) || 'popular'}-${p}.html`;
    }
    return `https://www.youjizz.com/most-popular/${p}.html`;
  };

  const htmlPages = await Promise.all(
    pages.map((p) =>
      safeExternalFetch(buildUrl(p), { timeoutMs: 11000, signal })
        .then((r) => r.body)
        .catch(() => '')
    )
  );

  const items: FeedItem[] = [];
  const seen = new Set<string>();
  const collect = (pagesHtml: string[], requireExplicitGaySignal: boolean) => {
    for (const html of pagesHtml) {
      if (!html || items.length >= ctx.maxItems) continue;
      const chunkItems = parseYouJizzHtml(html, {
        query: ctx.query,
        isGay: ctx.isGay,
        isTrans: ctx.isTrans,
        isBi: ctx.isBi,
        isHetero: ctx.isHetero,
        requireExplicitGaySignal,
        duration: ctx.duration,
        maxItems: ctx.maxItems - items.length,
        seen,
      });
      items.push(...chunkItems);
    }
  };

  // URL already queries `/search/gay-...` or `/categories/gay-...`, while GAY_REJECT_FEMALE_OR_HETERO stays strict
  collect(htmlPages, false);

  if (items.length === 0 && ctx.isGay && ctx.query.trim()) {
    const rawFallbackHtml = await Promise.all(
      [1, 2].map((p) =>
        safeExternalFetch(buildUrl(p, true), { timeoutMs: 10000, signal })
          .then((r) => r.body)
          .catch(() => '')
      )
    );
    collect(rawFallbackHtml, true);
  }

  if (htmlPages.every((h) => !h) && items.length === 0) {
    throw new Error('Sin respuesta HTML de YouJizz');
  }

  return items;
}

async function fetchPornhubItems(ctx: VaultParseContext, signal?: AbortSignal): Promise<FeedItem[]> {
  const params = new URLSearchParams({ ordering: 'mostviewed' });
  const shouldSetWeekly = ctx.duration === 'all' && !ctx.query;
  let usedNativeGayCat = false;

  if (ctx.isGay) {
    const cleanQ = ctx.query.trim().toLowerCase();
    const nativeCat = cleanQ ? PORNHUB_GAY_CATEGORY_MAP[cleanQ] : undefined;
    if (nativeCat) {
      params.set('category', nativeCat);
      usedNativeGayCat = true;
    } else if (cleanQ) {
      params.set('category', 'gay');
      params.set('search', ctx.query);
    } else {
      params.set('category', 'gay');
    }
  } else if (ctx.isTrans) {
    params.set('category', 'transgender');
    if (ctx.query) params.set('search', ctx.query);
  } else if (ctx.isBi) {
    if (ctx.query) {
      params.append('tags[]', 'bisexual');
      params.set('search', ctx.query);
    } else {
      params.set('category', 'bisexual-male');
    }
  } else if (ctx.query) {
    params.set('search', ctx.query);
  }

  if (shouldSetWeekly) {
    params.set('period', 'weekly');
  }

  const span = ctx.duration !== 'all' ? 4 : ctx.maxItems > 20 ? 2 : 1;
  const startPage = (ctx.page - 1) * span + 1;
  const pages = Array.from({ length: span }, (_, idx) => startPage + idx);

  const rawPages = await Promise.all(
    pages.map((p) => {
      const pParams = new URLSearchParams(params);
      pParams.set('page', String(p));
      return safeExternalFetch(`https://www.pornhub.com/webmasters/search?${pParams.toString()}`, {
        timeoutMs: 11000,
        signal,
      })
        .then((r) => (JSON.parse(r.body)?.videos || []) as PornhubRawVideo[])
        .catch(() => [] as PornhubRawVideo[]);
    })
  );

  let parsed = parsePornhubApiVideos(rawPages.flat(), {
    query: ctx.query,
    isGay: ctx.isGay,
    isTrans: ctx.isTrans,
    isBi: ctx.isBi,
    isHetero: ctx.isHetero,
    duration: ctx.duration,
    maxItems: ctx.maxItems,
  });

  if (parsed.length < 4 && usedNativeGayCat && ctx.query) {
    const fbPages = await Promise.all(
      [1, 2].map((p) => {
        const fbParams = new URLSearchParams({
          ordering: 'mostviewed',
          category: 'gay',
          search: ctx.query,
          page: String(p),
        });
        return safeExternalFetch(`https://www.pornhub.com/webmasters/search?${fbParams.toString()}`, {
          timeoutMs: 10000,
          signal,
        })
          .then((r) => (JSON.parse(r.body)?.videos || []) as PornhubRawVideo[])
          .catch(() => [] as PornhubRawVideo[]);
      })
    );
    const seen = new Set(parsed.map((it) => it.id));
    const extra = parsePornhubApiVideos(fbPages.flat(), {
      query: ctx.query,
      isGay: ctx.isGay,
      isTrans: ctx.isTrans,
      isBi: ctx.isBi,
      isHetero: ctx.isHetero,
      duration: ctx.duration,
      maxItems: ctx.maxItems - parsed.length,
    }).filter((it) => !seen.has(it.id));
    parsed = [...parsed, ...extra];
  }

  return parsed;
}

export interface VaultCatalogQuery {
  provider?: VaultProviderId | string;
  enabledProviders?: VaultConcreteProvider[];
  blockedTerms?: string[];
  orientation?: VaultOrientation | string;
  topic?: string;
  search?: string;
  affinityTerms?: string[];
  duration?: VaultDurationFilter;
  page?: number;
}

export interface VaultCatalogResult {
  items: FeedItem[];
  health: ProviderHealth[];
  totalProvidersOk: number;
  hasMore: boolean;
}

/**
 * Fetches paginated free Vault items in parallel across providers on the server,
 * tracking per-provider latency and health status.
 */
export async function fetchVaultCatalogServer(
  input: VaultCatalogQuery,
  signal?: AbortSignal
): Promise<VaultCatalogResult> {
  const effectiveSearch = (input.search || '').trim();
  const norm = normalizeVaultQuery({
    orientation: input.orientation || 'Todo',
    topic: input.topic || '',
    searchTerm: effectiveSearch,
  });
  const rawTarget = (input.provider || 'all').toLowerCase();
  const targetProvider = (rawTarget === 'eporner' ? 'youjizz' : rawTarget) as VaultProviderId;
  const duration: VaultDurationFilter = input.duration || 'all';
  const page = Math.max(1, Number(input.page) || 1);
  const maxItems = targetProvider === 'all' ? 15 : 36;
  const ctx: VaultParseContext = { ...norm, duration, maxItems, page };

  const definitions: Array<{
    id: Exclude<VaultProviderId, 'all'>;
    label: string;
    fn: (c: VaultParseContext, s?: AbortSignal) => Promise<FeedItem[]>;
  }> = [
    { id: 'xvideos', label: 'XVideos', fn: fetchXVideosItems },
    { id: 'xhamster', label: 'xHamster', fn: fetchXHamsterItems },
    { id: 'redtube', label: 'RedTube', fn: fetchRedTubeItems },
    { id: 'youjizz', label: 'YouJizz', fn: fetchYouJizzItems },
    { id: 'pornhub', label: 'Pornhub', fn: fetchPornhubItems },
  ];

  const enabledSet =
    Array.isArray(input.enabledProviders) && input.enabledProviders.length > 0
      ? new Set<VaultConcreteProvider>(input.enabledProviders)
      : null;

  const selected = definitions.filter((d) => {
    if (targetProvider !== 'all') return targetProvider === d.id;
    return !enabledSet || enabledSet.has(d.id);
  });
  const effectiveSelected = selected.length > 0 ? selected : definitions;

  const cleanAffinityTerms = Array.from(
    new Set(
      (input.affinityTerms || [])
        .map((t) => t.trim().slice(0, 40))
        .filter(
          (t) =>
            Boolean(t) &&
            (!norm.isGay ||
              isCleanOrientationMatch(t, {
                isGay: true,
                isHetero: false,
                isBi: norm.isBi,
                isTrans: norm.isTrans,
              }))
        )
    )
  ).slice(0, 2);
  const shouldBlendAffinity =
    !effectiveSearch &&
    !(input.topic || '').trim() &&
    targetProvider === 'all' &&
    cleanAffinityTerms.length > 0 &&
    page <= 3;

  const affinityPromise = shouldBlendAffinity
    ? Promise.all([
        !enabledSet || enabledSet.has('youjizz')
          ? fetchYouJizzItems(
              {
                ...ctx,
                query: cleanAffinityTerms[0],
                maxItems: 10,
              },
              signal
            ).catch(() => [] as FeedItem[])
          : Promise.resolve([] as FeedItem[]),
        !enabledSet || enabledSet.has(ctx.isGay ? 'pornhub' : 'redtube')
          ? (ctx.isGay ? fetchPornhubItems : fetchRedTubeItems)(
              {
                ...ctx,
                query: cleanAffinityTerms[cleanAffinityTerms.length > 1 ? 1 : 0],
                maxItems: 10,
              },
              signal
            ).catch(() => [] as FeedItem[])
          : Promise.resolve([] as FeedItem[]),
      ])
    : Promise.resolve([[], []] as [FeedItem[], FeedItem[]]);

  const [measured, affinityResults] = await Promise.all([
    Promise.all(
      effectiveSelected.map(async (def) => {
        const started = Date.now();
        try {
          const items = await def.fn(ctx, signal);
          const latencyMs = Math.max(1, Date.now() - started);
          return {
            items,
            health: {
              provider: def.label,
              status: items.length > 0 ? ('ok' as const) : ('empty' as const),
              count: items.length,
              latencyMs,
            } satisfies ProviderHealth,
          };
        } catch (err) {
          const latencyMs = Math.max(1, Date.now() - started);
          const msg = err instanceof Error ? err.message : String(err);
          const isTimeout = /timeout|abort/i.test(msg);
          return {
            items: [] as FeedItem[],
            health: {
              provider: def.label,
              status: isTimeout ? ('timeout' as const) : ('error' as const),
              count: 0,
              latencyMs,
              error: isTimeout ? 'Tiempo agotado' : 'Error de proveedor',
            } satisfies ProviderHealth,
          };
        }
      })
    ),
    affinityPromise,
  ]);

  const health = measured.map((m) => m.health);
  const buckets = measured.map((m) => m.items).filter((arr) => arr.length > 0);
  const totalProvidersOk = health.filter((h) => h.status === 'ok').length;

  let items: FeedItem[] = [];
  if (buckets.length > 0) {
    if (targetProvider !== 'all') {
      items = buckets[0] || [];
    } else {
      const longest = Math.max(...buckets.map((b) => b.length));
      for (let i = 0; i < longest; i++) {
        for (const bucket of buckets) {
          if (bucket[i]) items.push(bucket[i]);
        }
      }
    }
  }

  if (shouldBlendAffinity) {
    const affinityItems = [...affinityResults[0], ...affinityResults[1]].map((item) => ({
      ...item,
      _affinityScore: Math.max(item._affinityScore || 0, 15),
      _affinityReasons:
        item._affinityReasons && item._affinityReasons.length > 0
          ? item._affinityReasons
          : [`Basado en tus gustos: ${cleanAffinityTerms[0]}`],
    }));

    const merged: FeedItem[] = [];
    const seenUrls = new Set<string>();
    const maxLen = Math.max(items.length, affinityItems.length);
    for (let i = 0; i < maxLen; i++) {
      for (const candidate of [affinityItems[i], items[i]]) {
        if (!candidate) continue;
        const key = (candidate.url || candidate.id).toLowerCase();
        if (seenUrls.has(key)) continue;
        seenUrls.add(key);
        merged.push(candidate);
      }
    }
    items = merged;
  }

  const finalItems = filterVaultItemsByBlacklist(items, input.blockedTerms || []);

  return {
    items: finalItems,
    health,
    totalProvidersOk,
    hasMore: finalItems.length >= 4 && page < 15,
  };
}
