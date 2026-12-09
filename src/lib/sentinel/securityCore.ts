/**
 * Pure isomorphic Sentinel URL security and allowlist validation.
 * Zero Node-only imports so both Server Routes and Client Components can share one rule source.
 */

export const ALLOWED_SENTINEL_DOMAINS: readonly string[] = [
  // News & General
  'bbci.co.uk',
  'bbc.com',
  'france24.com',
  'elpais.com',
  'cincodias.com',
  'elmundo.es',
  'uecdn.es',
  'eldiario.es',
  'eluniversal.com.mx',
  'clarin.com',
  'pagina12.com.ar',
  'lanacion.com.ar',
  'perfil.com',
  'infobae.com',
  'ambito.com',
  'cronista.com',
  'cadena3.com',
  'tiempoar.com.ar',
  'chequeado.com',
  'xataka.com',
  'genbeta.com',
  'eleconomista.es',
  'forbes.es',
  'agenciasinc.es',
  // Sports & MTB
  'marca.com',
  'as.com',
  'ole.com.ar',
  'motorsport.com',
  'caranddriver.com',
  'gigantes.com',
  'soycorredor.es',
  'brujulabike.com',
  'esmtb.com',
  'pinkbike.com',
  // Deals & Pastry / Reader
  'chollometro.com',
  'directoalpaladar.com',
  'pequerecetas.com',
  'paulinacocina.net',
  'divinacocina.es',
  'recetasgratis.net',
  'wikipedia.org',
  // Vault Video Providers (API & SSR free catalog endpoints)
  'xvideos.com',
  'xhamster.com',
  'redtube.com',
  'youjizz.com',
  'pornhub.com',
];

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const val = Number(part);
    if (val < 0 || val > 255) return null;
    num = (num << 8) | val;
  }
  return num >>> 0;
}

export function isIpLiteral(hostOrIp: string): boolean {
  const clean = (hostOrIp || '').trim().replace(/^\[|\]$/g, '');
  if (!clean) return false;
  if (ipv4ToInt(clean) !== null) return true;
  // Bracketed or unbracketed IPv6 literal contains colons
  return clean.includes(':');
}

/**
 * Checks whether an IP address or hostname refers to loopback, private, link-local,
 * cloud metadata, CGNAT, or reserved network space.
 */
export function isPrivateOrReservedIp(hostOrIp: string): boolean {
  if (!hostOrIp) return true;
  const clean = hostOrIp.trim().toLowerCase().replace(/^\[|\]$/g, '');

  if (
    clean === 'localhost' ||
    clean.endsWith('.localhost') ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    clean.endsWith('.arpa')
  ) {
    return true;
  }

  // Reject single-integer / hex representations (e.g., 2130706433, 0x7f000001)
  if (/^\d+$/.test(clean) || /^0x[0-9a-f]+$/i.test(clean)) {
    return true;
  }

  const ipv4Val = ipv4ToInt(clean);
  if (ipv4Val !== null) {
    const first = (ipv4Val >>> 24) & 0xff;
    const second = (ipv4Val >>> 16) & 0xff;
    if (first === 0 || first === 10 || first === 127 || first >= 224) return true;
    if (first === 169 && second === 254) return true;
    if (first === 172 && second >= 16 && second <= 31) return true;
    if (first === 192 && second === 168) return true;
    if (first === 100 && second >= 64 && second <= 127) return true;
    if (first === 192 && second === 0) return true;
    return false;
  }

  if (clean.includes(':')) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(clean.slice(7));
    }
    const headHex = parseInt(clean.split(':')[0] || '0', 16);
    if ((headHex & 0xfe00) === 0xfc00) return true;
    if ((headHex & 0xffc0) === 0xfe80) return true;
    if ((headHex & 0xff00) === 0xff00) return true;
    return false;
  }

  return false;
}

/** Matches hostname against curated Sentinel allowlist (exact domain or subdomain). */
export function isAllowedSentinelHostname(
  hostname: string,
  allowlist: readonly string[] = ALLOWED_SENTINEL_DOMAINS
): boolean {
  const clean = (hostname || '').trim().toLowerCase().replace(/\.$/, '');
  if (!clean || isIpLiteral(clean)) return false;
  return allowlist.some((domain) => clean === domain || clean.endsWith(`.${domain}`));
}

export type ProxyUrlValidation =
  | { ok: true; url: URL }
  | { ok: false; status: number; reason: string };

function validateBaseOutboundHttpUrl(rawUrl: string): ProxyUrlValidation {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.trim().length > 1000) {
    return { ok: false, status: 400, reason: 'URL inválida, vacía o demasiado larga' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, status: 400, reason: 'Formato de URL inválido' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, status: 400, reason: 'Protocolo no permitido (solo HTTP/HTTPS)' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, status: 400, reason: 'No se permiten credenciales en la URL' };
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return { ok: false, status: 403, reason: 'Puerto no permitido' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname.includes('.') || isPrivateOrReservedIp(hostname) || isIpLiteral(hostname)) {
    return { ok: false, status: 403, reason: 'Host interno o IP directa bloqueada por seguridad' };
  }

  return { ok: true, url: parsed };
}

/**
 * Validates that an outbound URL uses HTTP(S), has no embedded credentials,
 * does not target internal/private IPs, and belongs to Sentinel's curated allowlist.
 */
export function validateSentinelProxyUrl(
  rawUrl: string,
  options?: { allowlist?: readonly string[] }
): ProxyUrlValidation {
  const baseCheck = validateBaseOutboundHttpUrl(rawUrl);
  if (!baseCheck.ok) return baseCheck;

  const hostname = baseCheck.url.hostname.toLowerCase();
  const allowlist = options?.allowlist ?? ALLOWED_SENTINEL_DOMAINS;
  if (!isAllowedSentinelHostname(hostname, allowlist)) {
    return { ok: false, status: 403, reason: `Dominio no autorizado en Sentinel: ${hostname}` };
  }

  return baseCheck;
}

/**
 * Validates a user-provided custom RSS/Atom feed URL against anti-SSRF rules
 * (public domain, standard ports 80/443, HTTP/HTTPS, no credentials or private IPs)
 * without requiring the domain to be pre-listed in Sentinel's curated allowlist.
 */
export function validateCustomRssUrl(rawUrl: string): ProxyUrlValidation {
  return validateBaseOutboundHttpUrl(rawUrl);
}
