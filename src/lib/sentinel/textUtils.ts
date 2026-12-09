export const FALLBACK_IMAGES: Record<string, string> = {
  Noticias:
    'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1200&q=80',
  Deportes:
    'https://images.unsplash.com/photo-1517649763962-0c623266ddc0?auto=format&fit=crop&w=1200&q=80',
  'Cazador de Precios':
    'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?auto=format&fit=crop&w=1200&q=80',
  'Ciclismo MTB':
    'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?auto=format&fit=crop&w=1200&q=80',
  Tecnología:
    'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80',
  Finanzas:
    'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=1200&q=80',
  Economía:
    'https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?auto=format&fit=crop&w=1200&q=80',
  'Laboratorio (Pastelería)':
    'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=1200&q=80',
  'Bóveda Oscura':
    'https://images.unsplash.com/photo-1508739773434-c26b3d09e071?auto=format&fit=crop&w=1200&q=80',
};

const HTML_ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  ntilde: 'ñ',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Ntilde: 'Ñ',
  uuml: 'ü',
  Uuml: 'Ü',
  iexcl: '¡',
  iquest: '¿',
  laquo: '«',
  raquo: '»',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

/** Decodes common named and numeric HTML entities returned by RSS and video scrapers. */
export function decodeHtmlEntities(str: string | null | undefined): string {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&#(\d+);/g, (full, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    })
    .replace(/&#x([0-9a-f]+);/gi, (full, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) => HTML_ENTITY_MAP[name] ?? full)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Removes HTML tags and decodes entities for clean snippet display. */
export function stripHtmlTags(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return decodeHtmlEntities(
    raw
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  );
}

/** Normalizes text into URL-friendly ASCII slugs. */
export function toSlug(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Estimates reading time in minutes given text chunks (defaults to 220 words/min). */
export function estimateReadingTimeMinutes(textChunks: string[], wpm = 220): number {
  const combined = textChunks.filter(Boolean).join(' ').trim();
  if (!combined) return 0;
  const words = combined.split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  return Math.max(1, Math.ceil(words / Math.max(80, wpm)));
}

const ENGLISH_STOPWORDS = [
  'the', 'and', 'with', 'for', 'that', 'this', 'from', 'are', 'was',
  'were', 'have', 'has', 'about', 'after', 'new', 'how', 'why', 'what',
];
const SPANISH_STOPWORDS = [
  'el', 'la', 'los', 'las', 'con', 'para', 'por', 'que', 'una', 'uno',
  'del', 'sobre', 'como', 'nuevo', 'nueva', 'pero', 'más', 'también',
];

/** Lightweight heuristic to detect English articles so ReaderModal can offer Spanish translation. */
export function looksLikeEnglishText(text: string): boolean {
  const cleaned = (text || '').toLowerCase().replace(/[^a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1\u00fc\s]/g, ' ');
  if (/[¿¡ñáéíóúü]/i.test(text || '')) {
    const words = cleaned.split(/\s+/).filter(Boolean);
    const spHits = words.filter((w) => SPANISH_STOPWORDS.includes(w)).length;
    if (spHits >= 2) return false;
  }
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length < 4) return false;

  let enScore = 0;
  let spScore = 0;
  for (const tok of tokens) {
    if (ENGLISH_STOPWORDS.includes(tok)) enScore++;
    if (SPANISH_STOPWORDS.includes(tok)) spScore++;
  }
  return enScore >= 3 && enScore > spScore * 1.5;
}
