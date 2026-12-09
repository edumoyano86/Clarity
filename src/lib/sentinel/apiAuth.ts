import { NextRequest, NextResponse } from 'next/server';
import {
  checkRateLimit,
  clearRateLimitsForTests,
  extractBearerToken,
  verifyFirebaseIdToken,
  verifyWebhookSecret,
  type RateLimitResult,
  type VerifiedFirebaseToken,
  type VerifyTokenOptions,
} from './tokenAuth';

export {
  checkRateLimit,
  clearRateLimitsForTests,
  extractBearerToken,
  verifyFirebaseIdToken,
  verifyWebhookSecret,
};
export type { RateLimitResult, VerifiedFirebaseToken, VerifyTokenOptions };

export type AuthRouteResult =
  | {
      ok: true;
      uid: string;
      email?: string;
      rateLimitHeaders: Record<string, string>;
    }
  | {
      ok: false;
      response: NextResponse;
    };

/**
 * Shared guard for Clarity authenticated API routes:
 * verifies Firebase Bearer token and enforces per-user rate limits.
 */
export async function authenticateApiRequest(
  request: NextRequest,
  options: { routeKey: string; maxRequests?: number; windowMs?: number }
): Promise<AuthRouteResult> {
  const token = extractBearerToken(request);
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'No autenticado: falta token Bearer de Firebase.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  let verified: VerifiedFirebaseToken;
  try {
    verified = await verifyFirebaseIdToken(token);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Token inválido';
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Sesión inválida: ${message}` },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  const rate = checkRateLimit(`${options.routeKey}:${verified.uid}`, {
    maxRequests: options.maxRequests,
    windowMs: options.windowMs,
  });

  const rateLimitHeaders: Record<string, string> = {
    'X-RateLimit-Limit': String(rate.limit),
    'X-RateLimit-Remaining': String(rate.remaining),
    'X-RateLimit-Reset': String(Math.ceil(rate.resetAtMs / 1000)),
  };

  if (!rate.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Demasiadas solicitudes. Intenta de nuevo en unos segundos.' },
        {
          status: 429,
          headers: {
            ...rateLimitHeaders,
            'Retry-After': String(rate.retryAfterSec),
            'Cache-Control': 'no-store',
          },
        }
      ),
    };
  }

  return {
    ok: true,
    uid: verified.uid,
    email: verified.email,
    rateLimitHeaders,
  };
}
