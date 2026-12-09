export type AIModelTier = 'lite' | 'standard';

export type AiErrorCode = 'quota_402' | 'rate_limit_429' | 'transient_503' | 'unknown';

export interface ClassifiedAiError {
  code: AiErrorCode;
  userMessage: string;
  isQuotaWarning: boolean;
  retryable: boolean;
}

const STANDARD_MODELS = [
  'googleai/gemini-3.5-flash',
  'googleai/gemini-3.5-flash-lite',
  'googleai/gemini-3.1-flash-lite',
  'googleai/gemini-3-flash-preview',
] as const;

const LITE_MODELS = [
  'googleai/gemini-3.5-flash-lite',
  'googleai/gemini-3.1-flash-lite',
  'googleai/gemini-3.5-flash',
  'googleai/gemini-3-flash-preview',
] as const;

/**
 * Returns an ordered list of Gemini model identifiers according to task complexity.
 */
export function getModelsForTier(tier: AIModelTier = 'standard'): string[] {
  return tier === 'lite' ? [...LITE_MODELS] : [...STANDARD_MODELS];
}

function canonicalSerialize(value: unknown): string {
  if (value === null || value === undefined) return String(value);
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(Math.round(value * 100) / 100) : '0';
  }
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalSerialize(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalSerialize(obj[k])}`).join(',')}}`;
}

/**
 * Computes a deterministic cache fingerprint from a namespace and structured input payload.
 */
export function computeAiCacheFingerprint(namespace: string, payload: unknown): string {
  const raw = `${namespace}::${canonicalSerialize(payload)}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b);
  }
  return `${namespace}:${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

/**
 * Classifies Gemini/AI SDK errors to surface preventive quota warnings (402 / RESOURCE_EXHAUSTED)
 * and distinguish transient server peaks (503) from billing/quota halts.
 */
export function classifyAiError(error: unknown): ClassifiedAiError {
  const msg =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : String((error as { message?: unknown })?.message || '');
  const lower = msg.toLowerCase();

  if (
    lower.includes('402') ||
    lower.includes('payment required') ||
    lower.includes('prepayment credits') ||
    lower.includes('billing') ||
    lower.includes('credit balance') ||
    lower.includes('quota exceeded')
  ) {
    return {
      code: 'quota_402',
      userMessage:
        'Alerta preventiva de cuota IA (Error 402): los créditos o cuota de Google AI están agotados o muy bajos. Revisa tu facturación o usa una clave con cuota gratuita disponible.',
      isQuotaWarning: true,
      retryable: false,
    };
  }

  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('too many requests') ||
    lower.includes('rate limit')
  ) {
    return {
      code: 'rate_limit_429',
      userMessage:
        'Alerta preventiva de cuota IA (429 / RESOURCE_EXHAUSTED): alcanzaste el límite temporal de solicitudes por minuto. Espera unos segundos antes de regenerar.',
      isQuotaWarning: true,
      retryable: true,
    };
  }

  if (
    lower.includes('503') ||
    lower.includes('high demand') ||
    lower.includes('service unavailable') ||
    lower.includes('overloaded')
  ) {
    return {
      code: 'transient_503',
      userMessage:
        'Los servidores de Google AI experimentan un pico temporal de alta demanda (Error 503).',
      isQuotaWarning: false,
      retryable: true,
    };
  }

  return {
    code: 'unknown',
    userMessage: msg || 'Error al invocar el servicio de inteligencia artificial.',
    isQuotaWarning: false,
    retryable: false,
  };
}

interface AiCacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_AI_CACHE_ENTRIES = 100;
const aiResultCache = new Map<string, AiCacheEntry<unknown>>();

export function getCachedAiResult<T>(key: string, now = Date.now()): T | null {
  const entry = aiResultCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    aiResultCache.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setCachedAiResult<T>(
  key: string,
  value: T,
  ttlMs = 6 * 60 * 60 * 1000,
  now = Date.now()
): void {
  if (aiResultCache.has(key)) {
    aiResultCache.delete(key);
  }
  aiResultCache.set(key, { value, expiresAt: now + Math.max(1000, ttlMs) });
  if (aiResultCache.size > MAX_AI_CACHE_ENTRIES) {
    const oldestKey = aiResultCache.keys().next().value;
    if (oldestKey) aiResultCache.delete(oldestKey);
  }
}

export function clearAiResultCache(): void {
  aiResultCache.clear();
}
