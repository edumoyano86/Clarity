import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { extractParagraphsFromHtmlFragment } from '@/lib/sentinel/articleParsers';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';
import { parseRssOrAtomXml } from '@/lib/sentinel/rssParsers';
import { safeCustomRssFetch, validateCustomRssUrl } from '@/lib/sentinel/security';
import { getOrSetServerCache } from '@/lib/sentinel/serverCache';
import { FALLBACK_IMAGES, toSlug } from '@/lib/sentinel/textUtils';
import type { FeedItem } from '@/lib/sentinel/types';

export const dynamic = 'force-dynamic';

interface CustomFeedInput {
  id?: string;
  name?: string;
  url: string;
  category?: string;
}

export interface CustomFeedFetchResult {
  url: string;
  ok: boolean;
  count: number;
  error?: string;
}

export async function POST(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'sentinel-custom-feeds',
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  let body: { feeds?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const rawFeeds = Array.isArray(body.feeds) ? body.feeds : [];
  const feeds: CustomFeedInput[] = rawFeeds
    .filter((f): f is CustomFeedInput => Boolean(f && typeof (f as CustomFeedInput).url === 'string'))
    .slice(0, 15);

  if (feeds.length === 0) {
    return NextResponse.json(
      { items: [] as FeedItem[], results: [] as CustomFeedFetchResult[] },
      { status: 200, headers: { ...auth.rateLimitHeaders, 'Cache-Control': 'no-store' } }
    );
  }

  const settled = await Promise.all(
    feeds.map(async (feed) => {
      const check = validateCustomRssUrl(feed.url);
      if (!check.ok) {
        return {
          items: [] as FeedItem[],
          result: {
            url: feed.url,
            ok: false,
            count: 0,
            error: check.reason,
          } satisfies CustomFeedFetchResult,
        };
      }

      const normalizedUrl = check.url.toString();
      const feedCategory = (feed.category || 'Noticias').trim() || 'Noticias';
      const sourceName = (feed.name || check.url.hostname).trim().slice(0, 60);
      const urlHash = createHash('sha256').update(normalizedUrl).digest('hex').slice(0, 24);
      const cacheKey = `custom-rss:v1:${urlHash}`;

      try {
        const cached = await getOrSetServerCache<FeedItem[]>(
          cacheKey,
          10 * 60_000,
          async () => {
            const res = await safeCustomRssFetch(normalizedUrl, {
              timeoutMs: 10_000,
              maxBytes: 2 * 1024 * 1024,
            });
            const entries = parseRssOrAtomXml(res.body, 12);
            return entries.map((entry, idx): FeedItem => {
              const encodedParagraphs = entry.contentEncoded
                ? extractParagraphsFromHtmlFragment(entry.contentEncoded, 15, 16)
                : [];
              const descParagraphs = entry.description
                ? extractParagraphsFromHtmlFragment(entry.description, 15, 16)
                : [];
              const paragraphs =
                encodedParagraphs.length >= descParagraphs.length && encodedParagraphs.length > 0
                  ? encodedParagraphs
                  : descParagraphs;
              const description = (paragraphs[0] || entry.description || '').slice(0, 280);
              return {
                id: `custom-${toSlug(sourceName)}-${idx}-${urlHash.slice(0, 6)}`,
                title: entry.title || 'Publicación RSS',
                description: description || undefined,
                content_paragraphs: paragraphs.length > 0 ? paragraphs : undefined,
                url: entry.link,
                url_origen: entry.link,
                image_url:
                  entry.imageUrl ||
                  FALLBACK_IMAGES[feedCategory] ||
                  FALLBACK_IMAGES.Noticias ||
                  '',
                category: feedCategory,
                sub_category: 'RSS Propio',
                source_name: sourceName,
                tags: ['RSS Propio', ...(entry.categoryName ? [entry.categoryName] : [])].slice(0, 4),
                badge: 'RSS Propio',
                created_at: entry.pubDate || new Date().toISOString(),
              };
            });
          },
          { persistL2Collection: 'sentinelCache' }
        );

        const itemsWithUserMeta = cached.value.map((item) => ({
          ...item,
          category: feedCategory,
          source_name: sourceName,
        }));

        return {
          items: itemsWithUserMeta,
          result: {
            url: normalizedUrl,
            ok: itemsWithUserMeta.length > 0,
            count: itemsWithUserMeta.length,
            error:
              itemsWithUserMeta.length === 0
                ? 'El enlace respondió pero no contenía ítems RSS/Atom.'
                : undefined,
          } satisfies CustomFeedFetchResult,
        };
      } catch (err: unknown) {
        return {
          items: [] as FeedItem[],
          result: {
            url: normalizedUrl,
            ok: false,
            count: 0,
            error: err instanceof Error ? err.message : 'Error consultando feed RSS.',
          } satisfies CustomFeedFetchResult,
        };
      }
    })
  );

  const items = settled
    .flatMap((s) => s.items)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  return NextResponse.json(
    {
      items,
      results: settled.map((s) => s.result),
    },
    { status: 200, headers: { ...auth.rateLimitHeaders, 'Cache-Control': 'no-store' } }
  );
}
