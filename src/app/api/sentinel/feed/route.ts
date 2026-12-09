import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';
import { getOrSetServerCache } from '@/lib/sentinel/serverCache';
import {
  fetchDealsFeedServer,
  fetchNewsFeedServer,
  fetchPastryServer,
  fetchSportsFeedServer,
} from '@/lib/sentinel/feedServer';
import type { FeedApiResponse } from '@/lib/sentinel/types';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'sentinel-feed',
    maxRequests: 45,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  const startedAt = Date.now();
  const sp = request.nextUrl.searchParams;

  const category = (sp.get('category') || 'Noticias').trim();
  const forceRefresh = sp.get('refresh') === '1';

  const country = (sp.get('country') || 'mundial').trim();
  const topic = (sp.get('topic') || 'general').trim();
  const sort = (sp.get('sort') || 'interesting').trim();
  const language = (sp.get('language') || 'es').trim();
  const discipline = (sp.get('discipline') || 'mtb').trim();
  const search = (sp.get('search') || '').trim().slice(0, 100);
  const mode = sp.get('mode') === 'ingredients' ? 'ingredients' : 'name';

  const normalizedCat = category.toLowerCase();
  const cacheKey = `feed:v2:${normalizedCat}:${country}:${topic}:${sort}:${language}:${discipline}:${mode}:${search.toLowerCase()}`;

  try {
    const cachedResult = await getOrSetServerCache(
      cacheKey,
      180_000,
      async () => {
        if (
          normalizedCat === 'noticias' ||
          normalizedCat === 'tecnología' ||
          normalizedCat === 'finanzas' ||
          normalizedCat === 'economía'
        ) {
          return await fetchNewsFeedServer({ country, topic, sort, language }, request.signal);
        }

        if (normalizedCat === 'deportes' || normalizedCat === 'ciclismo mtb') {
          return await fetchSportsFeedServer({ discipline, language }, request.signal);
        }

        if (
          normalizedCat === 'laboratorio' ||
          normalizedCat === 'laboratorio (pastelería)'
        ) {
          return await fetchPastryServer({ searchTerm: search, mode }, request.signal);
        }

        if (
          normalizedCat === 'cazador de precios' ||
          normalizedCat === 'cazador de ofertas' ||
          normalizedCat === 'ofertas' ||
          normalizedCat === 'shopper'
        ) {
          return await fetchDealsFeedServer({ query: search }, request.signal);
        }

        return { items: [], health: [] };
      },
      {
        forceRefresh,
        persistL2Collection: 'sentinelCache',
        shouldCache: (val) => val.items.length > 0,
      }
    );

    const { items, health } = cachedResult.value;
    const payload: FeedApiResponse = {
      items,
      meta: {
        category,
        cached: cachedResult.cached,
        cacheAgeMs: cachedResult.cacheAgeMs,
        durationMs: Math.max(1, Date.now() - startedAt),
        sourcesOk: health.filter((h) => h.status === 'ok').length,
        totalSources: health.length,
        health,
      },
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        ...auth.rateLimitHeaders,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Error consultando feed en vivo';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
