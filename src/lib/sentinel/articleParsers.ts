/**
 * Pure (environment-agnostic) HTML fragment & Schema.org JSON-LD parsers.
 * Safe to import in Node server routes, browser clients, and unit tests.
 */

export interface JsonLdExtractionResult {
  type: 'recipe' | 'article' | null;
  title: string;
  image: string;
  description: string;
  ingredients: string[];
  steps: string[];
  time: string;
  servings: string;
  baseServings: number;
  difficulty: string;
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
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
  uuml: 'ü',
  ntilde: 'ñ',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Uuml: 'Ü',
  Ntilde: 'Ñ',
  iquest: '¿',
  iexcl: '¡',
  laquo: '«',
  raquo: '»',
  ldquo: '"',
  rdquo: '"',
  lsquo: "'",
  rsquo: "'",
  ndash: '–',
  mdash: '—',
  hellip: '…',
  ordm: 'º',
  ordf: 'ª',
  deg: '°',
  middot: '·',
  euro: '€',
};

const BOILERPLATE_LINE_RE =
  /^(?:acepta(?:r|mos)? (?:las )?cookies|configurar cookies|pol[ií]tica de (?:cookies|privacidad)|suscr[ií]bete|ya tienes cuenta\??|inicia sesi[oó]n|reg[ií]strate gratis|leer m[aá]s:|lee tambi[eé]n:|te puede interesar:|contenido patrocinado|publicidad|cargando\.\.\.|s[ií]guenos en)/i;

const RECIPE_SCHEMA_TYPES = new Set(['recipe']);
const ARTICLE_SCHEMA_TYPES = new Set([
  'newsarticle',
  'article',
  'reportagenewsarticle',
  'blogposting',
  'opinionnewsarticle',
  'analysisnewsarticle',
  'liveblogposting',
]);

/**
 * Decodes common named and numeric HTML entities cleanly without relying on DOM APIs.
 */
export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => {
      return NAMED_HTML_ENTITIES[name] ?? match;
    });
}

function cleanText(value: string): string {
  return decodeHtmlEntities(value)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isUsefulParagraph(text: string, minLength: number): boolean {
  if (!text || text.length < minLength) return false;
  if (BOILERPLATE_LINE_RE.test(text)) return false;
  return true;
}

/**
 * Extracts clean readable paragraphs from raw HTML snippets (e.g. RSS <content:encoded> or article bodies).
 */
export function extractParagraphsFromHtmlFragment(
  rawHtml: string,
  maxParagraphs = 15,
  minLength = 25
): string[] {
  if (!rawHtml || typeof rawHtml !== 'string') return [];

  const sanitized = rawHtml
    .replace(/<(script|style|noscript|svg|iframe|nav|aside|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?(?:p|div|li|blockquote|h[1-6]|tr|section|article)\b[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const lines = sanitized
    .split(/\r?\n+/)
    .map((line) => decodeHtmlEntities(line).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim());

  const seen = new Set<string>();
  const paragraphs: string[] = [];

  for (const line of lines) {
    if (!isUsefulParagraph(line, minLength)) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    paragraphs.push(line);
    if (paragraphs.length >= maxParagraphs) break;
  }

  // Fallback for concise single-sentence RSS descriptions slightly shorter than minLength
  if (paragraphs.length === 0) {
    const joined = lines.filter((l) => l.length >= 15 && !BOILERPLATE_LINE_RE.test(l)).join(' ');
    if (joined.length >= 20) {
      paragraphs.push(joined);
    }
  }

  return paragraphs;
}

/**
 * Formats an ISO-8601 duration (e.g. "PT1H15M") into a concise Spanish duration label.
 */
export function parseIsoDuration(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const isoMatch = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(trimmed);
  if (!isoMatch) {
    return trimmed.length <= 40 ? cleanText(trimmed) : '';
  }

  const days = Number.parseInt(isoMatch[1] || '0', 10);
  const hours = Number.parseInt(isoMatch[2] || '0', 10) + days * 24;
  const mins = Number.parseInt(isoMatch[3] || '0', 10);

  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} h`);
  if (mins > 0) parts.push(`${mins} min`);
  return parts.join(' ');
}

function getSchemaTypes(node: Record<string, unknown>): string[] {
  const rawType = node['@type'];
  const values = Array.isArray(rawType) ? rawType : rawType ? [rawType] : [];
  return values
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.split(/[\/#]/).pop()?.toLowerCase() ?? '')
    .filter(Boolean);
}

function extractImageUrl(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'string') {
    return raw.startsWith('http') || raw.startsWith('//') ? raw : '';
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const found = extractImageUrl(item);
      if (found) return found;
    }
    return '';
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    return (
      extractImageUrl(obj.url) ||
      extractImageUrl(obj.contentUrl) ||
      extractImageUrl(obj['@id'])
    );
  }
  return '';
}

function extractServingsInfo(raw: unknown): { servings: string; baseServings: number } {
  if (raw == null) return { servings: '', baseServings: 4 };

  const candidates = Array.isArray(raw) ? raw : [raw];
  let label = '';
  let baseServings = 4;

  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0) {
      baseServings = Math.min(200, Math.round(candidate));
      if (!label) label = `${baseServings} porciones`;
      continue;
    }
    if (typeof candidate === 'string') {
      const cleaned = cleanText(candidate);
      if (!cleaned) continue;
      if (!label || /\D/.test(cleaned)) {
        label = cleaned;
      }
      const numMatch = cleaned.match(/(\d+)/);
      if (numMatch) {
        const parsed = Number.parseInt(numMatch[1], 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          baseServings = Math.min(200, parsed);
        }
      }
    }
  }

  return { servings: label, baseServings };
}

function collectInstructionSteps(raw: unknown, out: string[], sectionPrefix = ''): void {
  if (!raw) return;

  if (typeof raw === 'string') {
    if (/<(?:p|li|br|div)\b/i.test(raw)) {
      for (const p of extractParagraphsFromHtmlFragment(raw, 30, 10)) {
        out.push(p);
      }
      return;
    }
    const parts = raw
      .split(/\r?\n+/)
      .map((s) => cleanText(s))
      .filter((s) => s.length >= 8 && !BOILERPLATE_LINE_RE.test(s));
    for (const part of parts) {
      out.push(part);
    }
    return;
  }

  if (Array.isArray(raw)) {
    let isFirstInSection = true;
    for (const item of raw) {
      const beforeLen = out.length;
      collectInstructionSteps(item, out);
      if (sectionPrefix && isFirstInSection && out.length > beforeLen) {
        out[beforeLen] = `${sectionPrefix}: ${out[beforeLen]}`;
        isFirstInSection = false;
      }
    }
    return;
  }

  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const types = getSchemaTypes(obj);
    if (types.includes('howtosection') || Array.isArray(obj.itemListElement)) {
      const secName = typeof obj.name === 'string' ? cleanText(obj.name) : '';
      collectInstructionSteps(obj.itemListElement, out, secName);
      return;
    }

    const candidateText =
      (typeof obj.text === 'string' && obj.text) ||
      (typeof obj.description === 'string' && obj.description) ||
      (typeof obj.name === 'string' && obj.name) ||
      '';
    if (candidateText) {
      const cleaned = cleanText(candidateText);
      if (cleaned.length >= 8 && !BOILERPLATE_LINE_RE.test(cleaned)) {
        out.push(sectionPrefix ? `${sectionPrefix}: ${cleaned}` : cleaned);
      }
    }
  }
}

function splitArticleBodyIntoParagraphs(rawBody: string, maxParagraphs = 25): string[] {
  if (!rawBody || typeof rawBody !== 'string') return [];

  if (/<(?:p|br|div|li)\b/i.test(rawBody)) {
    return extractParagraphsFromHtmlFragment(rawBody, maxParagraphs, 25);
  }

  const normalized = decodeHtmlEntities(rawBody).replace(/\r\n/g, '\n').trim();
  const byNewline = normalized
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => isUsefulParagraph(line, 25));

  if (byNewline.length > 1) {
    return byNewline.slice(0, maxParagraphs);
  }

  // Some publishers emit the entire articleBody as one single long line without newlines.
  const singleBlock = byNewline[0] ?? normalized.replace(/\s+/g, ' ').trim();
  if (!singleBlock || singleBlock.length < 25) return [];
  if (singleBlock.length <= 650) return [singleBlock];

  const sentences = singleBlock.split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡"«])/);
  const chunks: string[] = [];
  let buffer = '';

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;
    if (buffer && buffer.length + trimmed.length + 1 > 420) {
      chunks.push(buffer);
      buffer = trimmed;
      if (chunks.length >= maxParagraphs) break;
    } else {
      buffer = buffer ? `${buffer} ${trimmed}` : trimmed;
    }
  }
  if (buffer && chunks.length < maxParagraphs) {
    chunks.push(buffer);
  }

  return chunks.filter((c) => isUsefulParagraph(c, 25)).slice(0, maxParagraphs);
}

function collectJsonLdNodes(value: unknown, nodes: Record<string, unknown>[]): void {
  if (!value) return;
  if (Array.isArray(value)) {
    for (const item of value) {
      collectJsonLdNodes(item, nodes);
    }
    return;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (Array.isArray(obj['@graph'])) {
      collectJsonLdNodes(obj['@graph'], nodes);
    }
    if (obj['@type']) {
      nodes.push(obj);
    }
    if (obj.mainEntity && typeof obj.mainEntity === 'object') {
      collectJsonLdNodes(obj.mainEntity, nodes);
    }
  }
}

function parseJsonLdPayload(raw: string): unknown | null {
  const cleaned = raw
    .trim()
    .replace(/^<!--/, '')
    .replace(/-->$/, '')
    .replace(/^\/\*\s*<!\[CDATA\[\s*\*\//, '')
    .replace(/\/\*\s*\]\]>\s*\*\/$/, '')
    .trim();

  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

/**
 * Extracts Schema.org Recipe or NewsArticle/Article JSON-LD metadata from full page HTML.
 */
export function extractJsonLdFromHtml(html: string): JsonLdExtractionResult {
  const empty: JsonLdExtractionResult = {
    type: null,
    title: '',
    image: '',
    description: '',
    ingredients: [],
    steps: [],
    time: '',
    servings: '',
    baseServings: 4,
    difficulty: '',
  };

  if (!html || typeof html !== 'string') return empty;

  const scriptRegex =
    /<script\b[^>]*type\s*=\s*(?:["']application\/ld\+json(?:;[^"']*)?["']|application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/gi;

  const nodes: Record<string, unknown>[] = [];
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const payload = parseJsonLdPayload(match[1]);
    if (payload) {
      collectJsonLdNodes(payload, nodes);
    }
  }

  if (nodes.length === 0) return empty;

  const recipeNode = nodes.find((node) =>
    getSchemaTypes(node).some((t) => RECIPE_SCHEMA_TYPES.has(t))
  );

  if (recipeNode) {
    const rawIngredients = Array.isArray(recipeNode.recipeIngredient)
      ? recipeNode.recipeIngredient
      : Array.isArray(recipeNode.ingredients)
        ? recipeNode.ingredients
        : [];
    const ingredients = rawIngredients
      .filter((i): i is string => typeof i === 'string')
      .map((i) => cleanText(i))
      .filter((i) => i.length >= 2);

    const steps: string[] = [];
    collectInstructionSteps(recipeNode.recipeInstructions, steps);

    const time =
      parseIsoDuration(recipeNode.totalTime) ||
      parseIsoDuration(recipeNode.cookTime) ||
      parseIsoDuration(recipeNode.prepTime) ||
      '';

    const { servings, baseServings } = extractServingsInfo(recipeNode.recipeYield);

    const title = cleanText(
      (typeof recipeNode.name === 'string' && recipeNode.name) ||
        (typeof recipeNode.headline === 'string' && recipeNode.headline) ||
        ''
    );

    const description = cleanText(
      typeof recipeNode.description === 'string' ? recipeNode.description : ''
    );

    return {
      type: 'recipe',
      title,
      image: extractImageUrl(recipeNode.image),
      description,
      ingredients,
      steps: steps.slice(0, 35),
      time,
      servings,
      baseServings,
      difficulty: '',
    };
  }

  // Prefer articles that actually have an articleBody
  const articleNodes = nodes.filter((node) =>
    getSchemaTypes(node).some((t) => ARTICLE_SCHEMA_TYPES.has(t))
  );
  const articleNode =
    articleNodes.find((n) => typeof n.articleBody === 'string' && n.articleBody.trim().length > 40) ??
    articleNodes[0];

  if (!articleNode) return empty;

  const title = cleanText(
    (typeof articleNode.headline === 'string' && articleNode.headline) ||
      (typeof articleNode.name === 'string' && articleNode.name) ||
      ''
  );
  const description = cleanText(
    typeof articleNode.description === 'string' ? articleNode.description : ''
  );

  let steps: string[] = [];
  if (typeof articleNode.articleBody === 'string') {
    steps = splitArticleBodyIntoParagraphs(articleNode.articleBody, 25);
  }
  if (steps.length === 0 && description.length >= 40) {
    steps = [description];
  }

  return {
    type: 'article',
    title,
    image: extractImageUrl(articleNode.image),
    description,
    ingredients: [],
    steps,
    time: '',
    servings: '',
    baseServings: 4,
    difficulty: '',
  };
}
