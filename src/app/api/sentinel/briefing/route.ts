import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';
import { getOrSetServerCache } from '@/lib/sentinel/serverCache';
import {
  buildDailyMorningBriefingServer,
  getArgentinaDateKey,
  type MorningBriefingPayload,
} from '@/lib/sentinel/briefingServer';

export const dynamic = 'force-dynamic';

const BRIEFING_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas

export async function GET(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'sentinel-briefing',
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  const forceRefresh = request.nextUrl.searchParams.get('refresh') === '1';
  const dateKey = getArgentinaDateKey();
  const cacheKey = `briefing:v1:${dateKey}`;

  try {
    const cachedResult = await getOrSetServerCache<MorningBriefingPayload>(
      cacheKey,
      BRIEFING_TTL_MS,
      () => buildDailyMorningBriefingServer(request.signal),
      {
        forceRefresh,
        persistL2Collection: 'sentinelCache',
        shouldCache: (val) => val.cards.length > 0,
      }
    );

    return NextResponse.json({
      ...cachedResult.value,
      cached: cachedResult.cached,
    });
  } catch (err) {
    console.error('Error generando Morning Briefing:', err);
    return NextResponse.json(
      { error: 'No se pudo cargar el Morning Briefing.' },
      { status: 500 }
    );
  }
}
