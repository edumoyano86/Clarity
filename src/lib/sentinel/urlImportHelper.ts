import { validateSentinelProxyUrl } from './securityCore';
import type { FeedItem } from './types';

export interface ParsedImportCandidate {
  ok: true;
  url: string;
  hostname: string;
  suggestedTitle: string;
  suggestedCategory: string;
  embedUrl?: string;
  canProxyExtract: boolean;
}

export type ParsedImportResult =
  | ParsedImportCandidate
  | { ok: false; error: string };

const RECIPE_HOSTS = [
  'directoalpaladar',
  'paulinacocina',
  'divinacocina',
  'recetasgratis',
  'kiwilimon',
  'cocinafacil',
  'bonviveur',
];

const VAULT_HOSTS = ['youjizz', 'xvideos', 'xhamster', 'redtube', 'pornhub'];

/**
 * Normalizes a pasted URL, checks public HTTPS safety and Sentinel allowlist/embed rules,
 * and suggests category + playable embed URL where supported.
 */
export function parseImportUrlCandidate(rawUrl: string): ParsedImportResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Pega una URL válida que empiece con https://.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Formato de URL inválido. Ejemplo: https://www.bbc.com/...' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Solo se admiten enlaces http:// o https://.' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const proxyCheck = validateSentinelProxyUrl(parsed.toString());
  const canProxyExtract = proxyCheck.ok;

  if (!proxyCheck.ok) {
    const isAllowlistOnlyReject =
      proxyCheck.status === 403 &&
      proxyCheck.reason.includes('Dominio no autorizado en Sentinel');
    if (!isAllowlistOnlyReject) {
      return { ok: false, error: proxyCheck.reason };
    }
  }

  // Derive embed URL for supported Vault providers cleanly
  let embedUrl: string | undefined;
  const full = parsed.toString();

  if (hostname.includes('pornhub.com')) {
    const viewkey = parsed.searchParams.get('viewkey');
    if (viewkey) embedUrl = `https://www.pornhub.com/embed/${encodeURIComponent(viewkey)}`;
  } else if (hostname.includes('xvideos.com')) {
    const m = full.match(/\/video\.?([a-z0-9]+)/i);
    if (m?.[1]) embedUrl = `https://www.xvideos.com/embedframe/${m[1]}`;
  } else if (hostname.includes('redtube.com')) {
    const m = parsed.pathname.match(/\/(\d{4,12})/);
    if (m?.[1]) embedUrl = `https://embed.redtube.com/?id=${m[1]}`;
  } else if (hostname.includes('youjizz.com')) {
    const m = parsed.pathname.match(/-(\d+)\.html$/i);
    if (m?.[1]) embedUrl = `https://www.youjizz.com/videos/embed/${m[1]}`;
  } else if (hostname.includes('xhamster.com')) {
    const m = parsed.pathname.match(/-([a-zA-Z0-9]+)\/?$/);
    if (m?.[1]) embedUrl = `https://xhamster.com/embed/${m[1]}`;
  }

  const isVault = VAULT_HOSTS.some((h) => hostname.includes(h));
  const isRecipe = RECIPE_HOSTS.some((h) => hostname.includes(h));
  const suggestedCategory = isVault
    ? 'Bóveda Oscura'
    : isRecipe
      ? 'Laboratorio (Pastelería)'
      : 'Noticias';

  const slug = parsed.pathname
    .split('/')
    .filter(Boolean)
    .pop()
    ?.replace(/\.[a-z0-9]+$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();

  const suggestedTitle =
    slug && slug.length >= 4
      ? slug.charAt(0).toUpperCase() + slug.slice(1)
      : `Enlace de ${hostname}`;

  return {
    ok: true,
    url: parsed.toString(),
    hostname,
    suggestedTitle,
    suggestedCategory,
    embedUrl,
    canProxyExtract,
  };
}

export function buildImportedFeedItem(params: {
  url: string;
  title: string;
  category: string;
  hostname: string;
  description?: string;
  image?: string;
  embedUrl?: string;
  folder?: string;
  contentParagraphs?: string[];
}): FeedItem {
  const isVault = params.category === 'Bóveda Oscura';
  return {
    id: `imported-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: params.title.trim() || `Enlace de ${params.hostname}`,
    description: params.description?.trim() || '',
    content_paragraphs: params.contentParagraphs,
    url: params.url,
    url_origen: params.url,
    embed_url: params.embedUrl,
    image_url:
      params.image?.trim() ||
      (isVault
        ? 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80'
        : 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1200&q=80'),
    category: params.category,
    sub_category: params.category,
    source_name: params.hostname,
    tags: [isVault ? 'Bóveda' : 'Importado', params.hostname],
    badge: isVault ? '🎬 Importado' : '🔗 Importado',
    isSensitive: isVault,
    folder: params.folder?.trim() || 'General',
    created_at: new Date().toISOString(),
  };
}
