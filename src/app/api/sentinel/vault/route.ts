import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';
import { getOrSetServerCache } from '@/lib/sentinel/serverCache';
import { fetchVaultCatalogServer } from '@/lib/sentinel/vaultServer';
import type {
  VaultApiResponse,
  VaultConcreteProvider,
  VaultDurationFilter,
  VaultOrientation,
  VaultProviderId,
} from '@/lib/sentinel/types';

export const dynamic = 'force-dynamic';

const VALID_PROVIDERS = new Set<VaultProviderId>([
  'all',
  'xvideos',
  'xhamster',
  'redtube',
  'youjizz',
  'pornhub',
]);
const VALID_DURATIONS = new Set<VaultDurationFilter>(['all', 'short', 'medium', 'long']);
const VALID_ORIENTATIONS = new Set<VaultOrientation>(['Todo', 'Hetero', 'Gay', 'Bi', 'Trans']);

export async function GET(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'sentinel-vault',
    maxRequests: 45,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  const startedAt = Date.now();
  const sp = request.nextUrl.searchParams;

  const rawProvider = (sp.get('provider') || 'all').toLowerCase();
  const normalizedProvider = (rawProvider === 'eporner' ? 'youjizz' : rawProvider) as VaultProviderId;
  const provider: VaultProviderId = VALID_PROVIDERS.has(normalizedProvider)
    ? normalizedProvider
    : 'all';

  const rawDuration = (sp.get('duration') || 'all').toLowerCase() as VaultDurationFilter;
  const duration: VaultDurationFilter = VALID_DURATIONS.has(rawDuration) ? rawDuration : 'all';

  const rawOrientation = sp.get('orientation') || 'Todo';
  const matchedOrientation = Array.from(VALID_ORIENTATIONS).find(
    (o) => o.toLowerCase() === rawOrientation.toLowerCase()
  );
  const orientation: VaultOrientation = matchedOrientation ?? 'Todo';

  const topic = (sp.get('topic') || '').trim().slice(0, 80);
  const search = (sp.get('search') || '').trim().slice(0, 100);
  const affinityTerms = (sp.get('affinity') || '')
    .split(',')
    .map((t) => t.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 2);
  const enabledProviders = (sp.get('enabledProviders') || '')
    .split(',')
    .map((p) => p.trim().toLowerCase() as VaultConcreteProvider)
    .filter((p) => VALID_PROVIDERS.has(p) && p !== ('all' as unknown));
  const blockedTerms = (sp.get('blocked') || '')
    .split(',')
    .map((t) => t.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 40);
  const page = Math.min(15, Math.max(1, parseInt(sp.get('page') || '1', 10) || 1));
  const forceRefresh = sp.get('refresh') === '1';

  const affinityKey = affinityTerms.map((t) => t.toLowerCase()).join('|');
  const enabledKey = enabledProviders.length > 0 ? [...enabledProviders].sort().join(',') : 'all';
  const cacheKey = `vault:v4:${provider}:${enabledKey}:${orientation}:${topic.toLowerCase()}:${search.toLowerCase()}:${affinityKey}:${duration}:p${page}`;

  try {
    const cachedResult = await getOrSetServerCache(
      cacheKey,
      120_000,
      () =>
        fetchVaultCatalogServer(
          {
            provider,
            enabledProviders: enabledProviders.length > 0 ? enabledProviders : undefined,
            orientation,
            topic,
            search,
            affinityTerms,
            duration,
            page,
          },
          request.signal
        ),
      {
        forceRefresh,
        persistL2Collection: 'sentinelCache',
        shouldCache: (val) => val.items.length > 0 || val.totalProvidersOk > 0,
      }
    );

    const visibleItems =
      blockedTerms.length > 0
        ? (await import('@/lib/sentinel/vaultParsers')).filterVaultItemsByBlacklist(
            cachedResult.value.items,
            blockedTerms
          )
        : cachedResult.value.items;

    const payload: VaultApiResponse = {
      items: visibleItems,
      meta: {
        page,
        hasMore: cachedResult.value.hasMore,
        cached: cachedResult.cached,
        cacheAgeMs: cachedResult.cacheAgeMs,
        durationMs: Math.max(1, Date.now() - startedAt),
        totalProvidersOk: cachedResult.value.totalProvidersOk,
        health: cachedResult.value.health,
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
    const msg = error instanceof Error ? error.message : 'Error interno de Bóveda Oscura';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
