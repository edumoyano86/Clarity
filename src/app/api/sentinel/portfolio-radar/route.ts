import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';
import { fetchNewsFeedServer } from '@/lib/sentinel/feedServer';
import { matchNewsToPortfolio } from '@/lib/sentinel/portfolioRadar';
import { getOrSetServerCache } from '@/lib/sentinel/serverCache';
import type { FeedItem } from '@/lib/sentinel/types';
import type { Investment } from '@/lib/definitions';

export const dynamic = 'force-dynamic';

const RADAR_CACHE_TTL_MS = 15 * 60 * 1000;

export async function POST(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'sentinel-portfolio-radar',
    maxRequests: 25,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  let body: {
    investments?: Array<Pick<Investment, 'id' | 'assetType' | 'name' | 'symbol' | 'coinGeckoId'>>;
  } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const holdings = Array.isArray(body.investments)
    ? body.investments.slice(0, 50)
    : [];

  const cachedFeeds = await getOrSetServerCache<FeedItem[]>(
    'portfolio-radar:feeds:v1',
    RADAR_CACHE_TTL_MS,
    async () => {
      const [finRes, arRes, techRes] = await Promise.allSettled([
        fetchNewsFeedServer({ topic: 'finanzas', country: 'mundial', sort: 'recent' }),
        fetchNewsFeedServer({ country: 'ar', topic: 'general', sort: 'recent' }),
        fetchNewsFeedServer({ topic: 'tecnologia', country: 'mundial', sort: 'recent' }),
      ]);

      const merged: FeedItem[] = [];
      const seenUrls = new Set<string>();
      for (const settled of [finRes, arRes, techRes]) {
        if (settled.status !== 'fulfilled') continue;
        for (const item of settled.value.items) {
          const url = item.url || item.url_origen || item.id;
          if (!url || seenUrls.has(url)) continue;
          seenUrls.add(url);
          merged.push(item);
        }
      }
      return merged;
    },
    {
      persistL2Collection: 'sentinelCache',
      shouldCache: (items) => items.length > 0,
    }
  );

  const result = matchNewsToPortfolio(cachedFeeds.value, holdings, 8);
  return NextResponse.json({
    matches: result.matches,
    isFallbackHeadlines: result.isFallbackHeadlines,
    totalScanned: cachedFeeds.value.length,
    cached: cachedFeeds.cached,
  });
}
