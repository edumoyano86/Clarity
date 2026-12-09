import { createHash, createVerify, timingSafeEqual } from 'node:crypto';

const FIREBASE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const DEFAULT_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'clarity-d5e76';

interface CertCacheState {
  certs: Record<string, string>;
  expiresAtMs: number;
}

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

const globalAuthState = globalThis as typeof globalThis & {
  __clarityFirebaseCertCache?: CertCacheState;
  __clarityRateLimitBuckets?: Map<string, RateLimitBucket>;
};

export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  name?: string;
  claims: Record<string, unknown>;
}

export interface VerifyTokenOptions {
  projectId?: string;
  nowSec?: number;
  certsByKid?: Record<string, string>;
  fetchCerts?: () => Promise<{ certs: Record<string, string>; maxAgeSec: number }>;
}

interface JwtHeader {
  alg?: unknown;
  kid?: unknown;
}

interface JwtPayload extends Record<string, unknown> {
  aud?: unknown;
  iss?: unknown;
  sub?: unknown;
  exp?: unknown;
  iat?: unknown;
  auth_time?: unknown;
  email?: unknown;
  name?: unknown;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const json = Buffer.from(`${normalized}${'='.repeat(padLength)}`, 'base64').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

function parseMaxAgeFromCacheControl(header: string | null): number {
  if (!header) return 3600;
  const match = header.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 60 ? parsed : 3600;
}

async function fetchGooglePublicCerts(): Promise<{
  certs: Record<string, string>;
  maxAgeSec: number;
}> {
  const now = Date.now();
  const cached = globalAuthState.__clarityFirebaseCertCache;
  if (cached && cached.expiresAtMs > now && Object.keys(cached.certs).length > 0) {
    return {
      certs: cached.certs,
      maxAgeSec: Math.max(60, Math.floor((cached.expiresAtMs - now) / 1000)),
    };
  }

  const res = await fetch(FIREBASE_SECURETOKEN_CERTS_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`No se pudieron obtener certificados públicos de Firebase (${res.status})`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const maxAgeSec = parseMaxAgeFromCacheControl(res.headers.get('cache-control'));
  globalAuthState.__clarityFirebaseCertCache = {
    certs,
    expiresAtMs: now + maxAgeSec * 1000,
  };
  return { certs, maxAgeSec };
}

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256) using Google's
 * public X509 certificates and validates project audience, issuer, and timestamps.
 * Works both locally without GOOGLE_APPLICATION_CREDENTIALS and in production.
 */
export async function verifyFirebaseIdToken(
  token: string,
  options: VerifyTokenOptions = {}
): Promise<VerifiedFirebaseToken> {
  if (!token || typeof token !== 'string') {
    throw new Error('Token de autenticación faltante');
  }

  const parts = token.trim().split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new Error('Formato de token JWT inválido');
  }

  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = decodeBase64UrlJson<JwtHeader>(headerSeg);
  const payload = decodeBase64UrlJson<JwtPayload>(payloadSeg);
  if (!header || !payload) {
    throw new Error('Contenido de token JWT corrupto');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Algoritmo o kid de token no soportado');
  }

  const projectId = options.projectId || DEFAULT_PROJECT_ID;
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (payload.aud !== projectId) {
    throw new Error('Token pertenece a otro proyecto de Firebase');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Emisor de token inválido');
  }
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
    throw new Error('Sujeto (uid) inválido en el token');
  }
  if (typeof payload.exp !== 'number' || payload.exp + 60 <= nowSec) {
    throw new Error('Token de sesión expirado');
  }
  if (typeof payload.iat !== 'number' || payload.iat - 300 > nowSec) {
    throw new Error('Token emitido en el futuro');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time - 300 > nowSec) {
    throw new Error('auth_time inválido en el token');
  }

  let certs = options.certsByKid;
  if (!certs) {
    const loaded = options.fetchCerts
      ? await options.fetchCerts()
      : await fetchGooglePublicCerts();
    certs = loaded.certs;
  }

  let certOrKey = certs[header.kid];
  if (!certOrKey && !options.certsByKid && !options.fetchCerts) {
    // Key rotation fallback: invalidate cached certs once and re-fetch.
    globalAuthState.__clarityFirebaseCertCache = undefined;
    const reloaded = await fetchGooglePublicCerts();
    certOrKey = reloaded.certs[header.kid];
  }

  if (!certOrKey) {
    throw new Error('Certificado público de firma no encontrado (kid desconocido)');
  }

  const sigNormalized = sigSeg.replace(/-/g, '+').replace(/_/g, '/');
  const sigPad = (4 - (sigNormalized.length % 4)) % 4;
  const signatureBytes = Buffer.from(`${sigNormalized}${'='.repeat(sigPad)}`, 'base64');

  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${headerSeg}.${payloadSeg}`);
  verifier.end();
  if (!verifier.verify(certOrKey, signatureBytes)) {
    throw new Error('Firma criptográfica del token inválida');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    claims: payload,
  };
}

export function extractBearerToken(
  source: Request | Headers | { headers: Headers }
): string | null {
  const headers = source instanceof Headers ? source : source.headers;
  const authHeader = headers.get('authorization') || headers.get('Authorization');
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSec: number;
}

const MAX_RATE_BUCKETS = 2000;

export function checkRateLimit(
  bucketKey: string,
  options: { maxRequests?: number; windowMs?: number; nowMs?: number } = {}
): RateLimitResult {
  const maxRequests = Math.max(1, options.maxRequests ?? 45);
  const windowMs = Math.max(1000, options.windowMs ?? 60_000);
  const nowMs = options.nowMs ?? Date.now();

  if (!globalAuthState.__clarityRateLimitBuckets) {
    globalAuthState.__clarityRateLimitBuckets = new Map<string, RateLimitBucket>();
  }
  const buckets = globalAuthState.__clarityRateLimitBuckets;

  if (buckets.size >= MAX_RATE_BUCKETS) {
    for (const [k, b] of buckets.entries()) {
      if (b.resetAtMs <= nowMs) buckets.delete(k);
    }
    while (buckets.size >= MAX_RATE_BUCKETS) {
      const oldest = buckets.keys().next().value;
      if (!oldest) break;
      buckets.delete(oldest);
    }
  }

  const existing = buckets.get(bucketKey);
  if (!existing || existing.resetAtMs <= nowMs) {
    const resetAtMs = nowMs + windowMs;
    buckets.set(bucketKey, { count: 1, resetAtMs });
    return {
      allowed: true,
      limit: maxRequests,
      remaining: maxRequests - 1,
      resetAtMs,
      retryAfterSec: 0,
    };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      limit: maxRequests,
      remaining: 0,
      resetAtMs: existing.resetAtMs,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    limit: maxRequests,
    remaining: Math.max(0, maxRequests - existing.count),
    resetAtMs: existing.resetAtMs,
    retryAfterSec: 0,
  };
}

export function clearRateLimitsForTests(): void {
  globalAuthState.__clarityRateLimitBuckets?.clear();
}

export function verifyWebhookSecret(
  providedSecret: string | null | undefined,
  configuredSecret: string | undefined
): boolean {
  if (!configuredSecret || !providedSecret) return false;
  const expectedDigest = createHash('sha256').update(configuredSecret).digest();
  const actualDigest = createHash('sha256').update(providedSecret).digest();
  return timingSafeEqual(expectedDigest, actualDigest);
}
