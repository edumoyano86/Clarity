import { lookup } from 'node:dns/promises';
import net from 'node:net';
import {
  ALLOWED_SENTINEL_DOMAINS,
  isAllowedSentinelHostname,
  isPrivateOrReservedIp as isPrivateOrReservedIpCore,
  validateCustomRssUrl,
  validateSentinelProxyUrl,
  type ProxyUrlValidation,
} from './securityCore';

export {
  ALLOWED_SENTINEL_DOMAINS,
  isAllowedSentinelHostname,
  validateCustomRssUrl,
  validateSentinelProxyUrl,
  type ProxyUrlValidation,
};

/**
 * Checks whether an IP address or hostname refers to loopback, private, link-local,
 * cloud metadata, CGNAT, or reserved network space (using Node `net.isIP` for strict IP parsing).
 */
export function isPrivateOrReservedIp(hostOrIp: string): boolean {
  if (isPrivateOrReservedIpCore(hostOrIp)) return true;
  const clean = (hostOrIp || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(clean) !== 0) {
    return isPrivateOrReservedIpCore(clean);
  }
  return false;
}

const DEFAULT_FETCH_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml,text/xml,application/json;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
};

const MAX_RESPONSE_BYTES = 4 * 1024 * 1024; // 4 MB guard
const MAX_REDIRECTS = 3;

/** Verifies DNS resolution of a hostname does not point to any private/reserved IP. */
export async function assertPublicDnsResolution(hostname: string): Promise<void> {
  const records = await lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error(`Sin resolución DNS para ${hostname}`);
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error(`Bloqueo SSRF: ${hostname} resuelve a IP privada (${record.address})`);
    }
  }
}

async function readLimitedText(res: Response, maxBytes = MAX_RESPONSE_BYTES): Promise<string> {
  if (!res.body) return await res.text();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`Respuesta excede límite de ${maxBytes} bytes`);
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

export interface SafeFetchResult {
  status: number;
  contentType: string;
  body: string;
  finalUrl: string;
}

function combineAbortSignals(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`Timeout tras ${timeoutMs}ms`));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

async function fetchWithValidatedRedirects(
  rawUrl: string,
  validator: (url: string) => ProxyUrlValidation,
  options?: {
    timeoutMs?: number;
    signal?: AbortSignal;
    extraHeaders?: Record<string, string>;
    maxBytes?: number;
  }
): Promise<SafeFetchResult> {
  const timeoutMs = options?.timeoutMs ?? 12000;
  const { signal, cleanup } = combineAbortSignals(timeoutMs, options?.signal);

  let currentUrl = rawUrl;

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const check = validator(currentUrl);
      if (!check.ok) {
        throw new Error(check.reason);
      }

      await assertPublicDnsResolution(check.url.hostname);

      const res = await fetch(check.url.toString(), {
        headers: {
          ...DEFAULT_FETCH_HEADERS,
          ...options?.extraHeaders,
        },
        cache: 'no-store',
        redirect: 'manual',
        signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          throw new Error(`Demasiadas redirecciones desde ${check.url.hostname}`);
        }
        currentUrl = new URL(location, check.url).toString();
        continue;
      }

      const body = await readLimitedText(res, options?.maxBytes);
      if (!res.ok) {
        throw new Error(`Upstream HTTP ${res.status} (${check.url.hostname})`);
      }

      return {
        status: res.status,
        contentType: res.headers.get('content-type') || 'text/plain; charset=utf-8',
        body,
        finalUrl: check.url.toString(),
      };
    }

    throw new Error('Redirección inválida');
  } finally {
    cleanup();
  }
}

/**
 * Fetches an external Sentinel URL safely from the server with allowlist validation,
 * DNS SSRF check, manual redirect verification, timeout, and size limits.
 */
export async function safeExternalFetch(
  rawUrl: string,
  options?: {
    timeoutMs?: number;
    signal?: AbortSignal;
    extraHeaders?: Record<string, string>;
    allowlist?: readonly string[];
    maxBytes?: number;
  }
): Promise<SafeFetchResult> {
  return fetchWithValidatedRedirects(
    rawUrl,
    (u) => validateSentinelProxyUrl(u, { allowlist: options?.allowlist }),
    options
  );
}

/**
 * Fetches a user-defined custom RSS/Atom feed URL with full SSRF protection
 * (public hostname check, DNS public resolution check, redirect validation, 2MB cap).
 */
export async function safeCustomRssFetch(
  rawUrl: string,
  options?: {
    timeoutMs?: number;
    signal?: AbortSignal;
    maxBytes?: number;
  }
): Promise<SafeFetchResult> {
  return fetchWithValidatedRedirects(
    rawUrl,
    (u) => validateCustomRssUrl(u),
    {
      timeoutMs: options?.timeoutMs ?? 10000,
      signal: options?.signal,
      maxBytes: options?.maxBytes ?? 2 * 1024 * 1024,
      extraHeaders: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
    }
  );
}
