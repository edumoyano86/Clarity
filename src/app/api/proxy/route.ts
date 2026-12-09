import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';
import { safeExternalFetch, validateSentinelProxyUrl } from '@/lib/sentinel/security';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'proxy',
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  const targetUrl = request.nextUrl.searchParams.get('url');

  if (!targetUrl) {
    return NextResponse.json({ error: 'Falta parámetro url' }, { status: 400 });
  }

  const validation = validateSentinelProxyUrl(targetUrl);
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.reason },
      { status: validation.status }
    );
  }

  try {
    const result = await safeExternalFetch(validation.url.toString(), {
      timeoutMs: 12000,
      signal: request.signal,
    });

    return new NextResponse(result.body, {
      status: result.status,
      headers: {
        ...auth.rateLimitHeaders,
        'Content-Type': result.contentType || 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Error en proxy';
    const isSecurityBlock = /SSRF|no autorizado|interno|inválida/i.test(msg);
    return NextResponse.json(
      { error: msg },
      { status: isSecurityBlock ? 403 : 502 }
    );
  }
}
