import type { FeedItem } from './types';

export type PastrySearchMode = 'name' | 'ingredients';

const SPANISH_STOPWORDS = new Set([
  'el',
  'la',
  'los',
  'las',
  'un',
  'una',
  'unos',
  'unas',
  'de',
  'del',
  'al',
  'y',
  'e',
  'o',
  'u',
  'en',
  'a',
  'por',
  'para',
]);

const SAVORY_NOISE_TERMS = [
  'solomillo',
  'merluza',
  'albondigas',
  'hamburguesa',
  'lentejas',
  'garbanzos',
  'chorizo',
  'morcilla',
  'pollo asado',
  'pechuga de pollo',
  'menus de navidad',
  'entrantes de navidad',
  'empanadillas',
  'ketchup',
  'espaguetis',
  'macarrones con tomate',
  'guarnicion',
];

const SWEET_SIGNAL_TERMS = [
  'postre',
  'tarta',
  'torta',
  'pastel',
  'bizcocho',
  'budin',
  'tiramisu',
  'brownie',
  'alfajor',
  'galleta',
  'cookie',
  'muffin',
  'cupcake',
  'cheesecake',
  'flan',
  'mousse',
  'crema',
  'helado',
  'croissant',
  'brioche',
  'masa',
  'hojaldr',
  'chocolat',
  'dulce',
  'mermelada',
  'compota',
  'azucar',
  'canela',
  'vainilla',
  'macaron',
  'panqueque',
  'tortita',
  'crepe',
  'chocotorta',
  'pastafrola',
  'lemon pie',
  'medialuna',
  'rosc',
  'turron',
  'panet',
];

/** Normalizes accents, casing, and punctuation for Spanish recipe matching. */
export function normalizeRecipeText(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Splits a user recipe or ingredient query into normalized tokens without punctuation. */
export function tokenizeRecipeTerms(
  rawQuery: string,
  mode: PastrySearchMode = 'name'
): string[] {
  const normalized = normalizeRecipeText(rawQuery);
  if (!normalized) return [];

  const rawTokens = normalized.split(' ').filter(Boolean);
  const filtered = rawTokens.filter((token) => {
    if (token.length < 2) return false;
    if (mode === 'ingredients' && token === 'sin') return false;
    return !SPANISH_STOPWORDS.has(token);
  });

  // Deduplicate while preserving order
  return Array.from(new Set(filtered.length > 0 ? filtered : rawTokens));
}

/** Formats clean search text safe for WordPress `?s=` endpoints (commas stripped). */
export function buildPastrySearchQueryString(
  rawQuery: string,
  mode: PastrySearchMode = 'name'
): string {
  const tokens = tokenizeRecipeTerms(rawQuery, mode);
  if (tokens.length > 0) {
    return tokens.join(' ');
  }
  return normalizeRecipeText(rawQuery);
}

function buildStemVariants(token: string): string[] {
  const variants = [token];
  if (token.length > 4 && token.endsWith('ces')) {
    variants.push(`${token.slice(0, -3)}z`);
  } else if (token.length > 4 && token.endsWith('es')) {
    variants.push(token.slice(0, -2));
  } else if (token.length > 3 && token.endsWith('s')) {
    variants.push(token.slice(0, -1));
  }
  return variants;
}

function normalizedTextContainsToken(haystack: string, token: string): boolean {
  if (!haystack || !token) return false;
  const variants = buildStemVariants(token);
  for (const variant of variants) {
    const escaped = variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|\\s)${escaped}[a-z0-9]*`, 'i');
    if (regex.test(haystack)) return true;
  }
  return false;
}

function hasSweetPastrySignal(haystack: string): boolean {
  return SWEET_SIGNAL_TERMS.some((kw) => haystack.includes(kw));
}

function isSavoryNoiseForQuery(haystack: string, normalizedQuery: string): boolean {
  return SAVORY_NOISE_TERMS.some(
    (noise) => haystack.includes(noise) && !normalizedQuery.includes(noise)
  );
}

/**
 * Ranks and filters pastry/recipe results using strict normalized text relevance
 * separately from popularity/image bonuses so unrelated feed posts never leak in.
 */
export function rankAndFilterPastryRecipes(
  recipes: FeedItem[],
  options: { searchTerm?: string; mode?: PastrySearchMode } = {}
): FeedItem[] {
  const rawTerm = (options.searchTerm || '').trim();
  const mode: PastrySearchMode = options.mode === 'ingredients' ? 'ingredients' : 'name';
  const normalizedQuery = normalizeRecipeText(rawTerm);
  const tokens = tokenizeRecipeTerms(rawTerm, mode);

  interface ScoredItem {
    item: FeedItem;
    relevanceScore: number;
    matchedCount: number;
    qualityScore: number;
  }

  const scored: ScoredItem[] = recipes.map((r) => {
    const normTitle = normalizeRecipeText(r.title);
    const normTags = Array.isArray(r.tags)
      ? normalizeRecipeText(r.tags.filter((t) => t !== rawTerm).join(' '))
      : '';
    const normDesc = normalizeRecipeText(r.description);
    const normParagraphs = Array.isArray(r.content_paragraphs)
      ? normalizeRecipeText(r.content_paragraphs.slice(0, 6).join(' '))
      : '';
    const fullText = `${normTitle} ${normTags} ${normDesc} ${normParagraphs}`.trim();

    let relevanceScore = 0;
    let matchedCount = 0;

    if (tokens.length > 0) {
      if (mode === 'ingredients') {
        for (const token of tokens) {
          const inTitle = normalizedTextContainsToken(normTitle, token);
          const inBody = normalizedTextContainsToken(`${normDesc} ${normParagraphs}`, token);
          if (inTitle || inBody) {
            matchedCount++;
            relevanceScore += inTitle ? 70 : 40;
          }
        }
        if (matchedCount > 0) {
          if (hasSweetPastrySignal(fullText)) {
            relevanceScore += 35;
          }
          if (isSavoryNoiseForQuery(fullText, normalizedQuery)) {
            relevanceScore -= 200;
          }
        }
      } else {
        if (normalizedQuery && normTitle.includes(normalizedQuery)) {
          relevanceScore += 180;
        }
        if (normalizedQuery && normTitle.startsWith(normalizedQuery)) {
          relevanceScore += 60;
        }
        if (normalizedQuery && fullText.includes(normalizedQuery)) {
          relevanceScore += 60;
        }
        for (const token of tokens) {
          if (normalizedTextContainsToken(normTitle, token)) {
            matchedCount++;
            relevanceScore += 45;
          } else if (normalizedTextContainsToken(`${normDesc} ${normParagraphs}`, token)) {
            matchedCount++;
            relevanceScore += 20;
          }
        }
        if (matchedCount === tokens.length && tokens.length > 1) {
          relevanceScore += 75;
        }
        if (relevanceScore > 0 && hasSweetPastrySignal(fullText)) {
          relevanceScore += 15;
        }
      }
    } else {
      // Browsing all desserts without a search query
      if (hasSweetPastrySignal(fullText)) relevanceScore += 20;
      if (isSavoryNoiseForQuery(normTitle, '')) relevanceScore -= 40;
    }

    let qualityScore = (r.comments_count || 0) * 2;
    if (r.image_url && !r.image_url.includes('unsplash.com')) {
      qualityScore += 40;
    }

    const totalScore = relevanceScore + qualityScore;
    const stars = parseFloat(r.rating || '4.8') || 4.8;

    let badge = r.badge || `⭐ ${stars} ★ (Casera)`;
    if (tokens.length > 0 && mode === 'ingredients' && matchedCount > 0) {
      badge = `🍳 ${matchedCount}/${tokens.length} ingr. · ⭐ ${stars} ★`;
    } else if (relevanceScore >= 180) {
      badge = `⭐ ${stars} ★ (Coincidencia Top)`;
    } else if (relevanceScore >= 80) {
      badge = `⭐ ${stars} ★ (Receta Popular)`;
    } else {
      badge = `⭐ ${stars} ★ (Casera)`;
    }

    return {
      item: { ...r, _score: totalScore, badge },
      relevanceScore,
      matchedCount,
      qualityScore,
    };
  });

  if (tokens.length > 0) {
    const matched = scored.filter((entry) => entry.relevanceScore > 0 && entry.matchedCount > 0);
    matched.sort((a, b) => {
      if (mode === 'ingredients' && b.matchedCount !== a.matchedCount) {
        return b.matchedCount - a.matchedCount;
      }
      return (b.item._score || 0) - (a.item._score || 0);
    });
    return matched.map((m) => m.item);
  }

  // General browse mode: show dessert-friendly posts cleanly
  const nonSavory = scored.filter((entry) => entry.relevanceScore >= 0);
  const pool = nonSavory.length > 0 ? nonSavory : scored;
  pool.sort((a, b) => (b.item._score || 0) - (a.item._score || 0));
  return pool.map((p) => p.item);
}
