import type { FeedItem, FollowedCreator } from './types';

export type TasteBucketKey = 'news' | 'pastry' | 'deals' | 'vault';

export interface CategoryTasteBucket {
  keywordWeights: Record<string, number>;
  sourceWeights: Record<string, number>;
  tagWeights: Record<string, number>;
  followedCreators: Array<{
    id: string;
    name: string;
    nameLower: string;
    queryTerm: string;
    queryLower: string;
  }>;
  durationWeights: Record<'short' | 'medium' | 'long', number>;
  savedCount: number;
  topKeywords: string[];
}

export interface UserTasteProfile {
  buckets: Record<TasteBucketKey, CategoryTasteBucket>;
  totalSignals: number;
}

const TASTE_STOP_WORDS = new Set([
  // Spanish stop & domain noise
  'para', 'como', 'sobre', 'entre', 'hacia', 'desde', 'hasta', 'donde', 'cuando', 'quien',
  'cual', 'todos', 'todas', 'todo', 'toda', 'unos', 'unas', 'este', 'esta', 'estos', 'estas',
  'pero', 'porque', 'aunque', 'mientras', 'solo', 'sola', 'muy', 'mas', 'menos', 'mucho',
  'poco', 'mejor', 'mejores', 'nuevo', 'nueva', 'nuevos', 'hoy', 'ayer', 'ahora', 'tras',
  'ante', 'bajo', 'cabe', 'contra', 'segun', 'sin', 'con', 'por', 'del', 'las', 'los', 'una',
  'uno', 'que', 'eso', 'esa', 'ese', 'sus', 'mis', 'tus', 'nos', 'les', 'hacer', 'hecho',
  'tiene', 'tienen', 'puede', 'pueden', 'ser', 'estar', 'esta', 'video', 'videos', 'receta',
  'recetas', 'noticia', 'noticias', 'casera', 'casero', 'facil', 'rapida', 'rapido', 'min',
  'argentina', 'espanol', 'online', 'gratis', 'leer', 'articulo', 'completa', 'completo',
  // English stop & generic adult/feed filler noise
  'with', 'from', 'that', 'this', 'have', 'your', 'just', 'like', 'what', 'when', 'where',
  'which', 'about', 'after', 'before', 'over', 'under', 'into', 'they', 'them', 'then',
  'than', 'very', 'more', 'most', 'best', 'good', 'great', 'make', 'made', 'watch', 'full',
  'free', 'porn', 'xxx', 'sexy', 'hot', 'video', 'videos', 'movie', 'clips', 'scene',
  'youjizz', 'eporner', 'xvideos', 'xhamster', 'redtube', 'pornhub', 'youtube', 'google', 'news',
  'the', 'and', 'for', 'are', 'you', 'her', 'his', 'she', 'him', 'out', 'all', 'not',
  'part', 'gets', 'fuck', 'fucking', // overly generic terms across every vault video
]);

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTasteCategory(category?: string): TasteBucketKey {
  const c = (category || '').toLowerCase();
  if (c.includes('bóveda') || c.includes('boveda') || c.includes('vault')) return 'vault';
  if (c.includes('pasteler') || c.includes('laboratorio') || c.includes('recet')) return 'pastry';
  if (c.includes('precio') || c.includes('oferta') || c.includes('shopper') || c.includes('deal')) {
    return 'deals';
  }
  return 'news';
}

export function tokenizeTasteText(text?: string): string[] {
  if (!text) return [];
  const clean = normalizeText(text);
  if (!clean) return [];
  const result: string[] = [];
  for (const token of clean.split(' ')) {
    if (token.length < 3 || /^\d+$/.test(token)) continue;
    if (TASTE_STOP_WORDS.has(token)) continue;
    result.push(token);
  }
  return result;
}

function durationBucketForSec(sec?: number): 'short' | 'medium' | 'long' | null {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return null;
  if (sec < 600) return 'short';
  if (sec <= 1200) return 'medium';
  return 'long';
}

function createEmptyBucket(): CategoryTasteBucket {
  return {
    keywordWeights: {},
    sourceWeights: {},
    tagWeights: {},
    followedCreators: [],
    durationWeights: { short: 0, medium: 0, long: 0 },
    savedCount: 0,
    topKeywords: [],
  };
}

function addTokenWeight(
  target: Record<string, number>,
  token: string,
  weight: number
): void {
  if (!token) return;
  target[token] = Math.min(40, (target[token] || 0) + weight);
}

/**
 * Builds a category-isolated taste profile from the user's saved ("Me gusta") items
 * and followed creators/channels without leaking keywords across unrelated tabs.
 */
export function buildUserTasteProfile(
  savedItems: FeedItem[],
  followedCreators: FollowedCreator[] = []
): UserTasteProfile {
  const buckets: Record<TasteBucketKey, CategoryTasteBucket> = {
    news: createEmptyBucket(),
    pastry: createEmptyBucket(),
    deals: createEmptyBucket(),
    vault: createEmptyBucket(),
  };

  for (const item of savedItems) {
    const bucketKey = normalizeTasteCategory(item.category);
    const bucket = buckets[bucketKey];
    bucket.savedCount += 1;

    if (item.source_name) {
      const src = normalizeText(item.source_name);
      if (src) addTokenWeight(bucket.sourceWeights, src, 6);
    }

    const titleTokens = Array.from(new Set(tokenizeTasteText(item.title)));
    for (const tok of titleTokens) {
      addTokenWeight(bucket.keywordWeights, tok, 4);
    }

    if (item.description) {
      const descTokens = Array.from(new Set(tokenizeTasteText(item.description))).slice(0, 12);
      for (const tok of descTokens) {
        addTokenWeight(bucket.keywordWeights, tok, 1);
      }
    }

    if (item.notes) {
      const noteTokens = Array.from(new Set(tokenizeTasteText(item.notes)));
      for (const tok of noteTokens) {
        addTokenWeight(bucket.keywordWeights, tok, 3);
      }
    }

    if (Array.isArray(item.tags)) {
      for (const rawTag of item.tags) {
        const cleanTag = normalizeText(rawTag);
        if (cleanTag && !TASTE_STOP_WORDS.has(cleanTag)) {
          addTokenWeight(bucket.tagWeights, cleanTag, 5);
        }
        for (const tok of tokenizeTasteText(rawTag)) {
          addTokenWeight(bucket.keywordWeights, tok, 3);
        }
      }
    }

    if (bucketKey === 'vault') {
      const durBucket = durationBucketForSec(item.duration_sec);
      if (durBucket) bucket.durationWeights[durBucket] += 1;
    }
  }

  for (const creator of followedCreators) {
    const bucketKey = normalizeTasteCategory(creator.category);
    const bucket = buckets[bucketKey];
    const nameLower = normalizeText(creator.name);
    const queryLower = normalizeText(creator.queryTerm || creator.name);
    bucket.followedCreators.push({
      id: creator.id,
      name: creator.name,
      nameLower,
      queryTerm: creator.queryTerm,
      queryLower,
    });
    for (const tok of tokenizeTasteText(`${creator.name} ${creator.queryTerm}`)) {
      addTokenWeight(bucket.keywordWeights, tok, 6);
    }
  }

  for (const key of Object.keys(buckets) as TasteBucketKey[]) {
    const bucket = buckets[key];
    bucket.topKeywords = Object.entries(bucket.keywordWeights)
      .filter(([, weight]) => weight >= 4)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([kw]) => kw);
  }

  return {
    buckets,
    totalSignals: savedItems.length + followedCreators.length,
  };
}

function getPreferredVaultDuration(
  bucket: CategoryTasteBucket
): 'short' | 'medium' | 'long' | null {
  const entries = Object.entries(bucket.durationWeights) as Array<
    ['short' | 'medium' | 'long', number]
  >;
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0] && entries[0][1] >= 2 ? entries[0][0] : null;
}

/**
 * Re-orders feed items by blending original freshness/provider order with
 * personal taste affinity (`_affinityScore` & `_affinityReasons`).
 */
export function scoreFeedItemsByTaste(
  items: FeedItem[],
  profile: UserTasteProfile,
  activeCategory = 'Todo'
): FeedItem[] {
  if (!items.length || profile.totalSignals === 0) return items;

  const isGlobalTab = activeCategory === 'Todo' || activeCategory === 'all';
  const fallbackBucketKey = normalizeTasteCategory(activeCategory);

  const scored = items.map((item, idx) => {
    const bucketKey = isGlobalTab ? normalizeTasteCategory(item.category) : fallbackBucketKey;
    const bucket = profile.buckets[bucketKey];

    const hasBucketSignals =
      bucket.savedCount > 0 || bucket.followedCreators.length > 0;
    if (!hasBucketSignals) {
      return {
        item,
        blendedScore: Math.max(0, 50 - idx * 1.15),
        affinityScore: 0,
      };
    }

    let affinityScore = 0;
    const reasons: string[] = [];

    const sourceLower = normalizeText(item.source_name || '');
    const titleLower = normalizeText(item.title || '');
    const itemTokens = new Set([
      ...tokenizeTasteText(item.title),
      ...tokenizeTasteText(item.description),
      ...(item.tags || []).flatMap((t) => tokenizeTasteText(t)),
    ]);

    // 1. Followed creators / channels (+34 max once)
    for (const creator of bucket.followedCreators) {
      const matched =
        (creator.nameLower && sourceLower.includes(creator.nameLower)) ||
        (creator.queryLower && titleLower.includes(creator.queryLower)) ||
        (creator.queryLower &&
          (item.tags || []).some((t) => normalizeText(t).includes(creator.queryLower)));
      if (matched) {
        affinityScore += 34;
        reasons.push(`Sigues: ${creator.name}`);
        break;
      }
    }

    // 2. Previously liked source affinity (+10)
    if (sourceLower && (bucket.sourceWeights[sourceLower] || 0) >= 6) {
      affinityScore += Math.min(12, Math.round(bucket.sourceWeights[sourceLower] * 0.8));
      reasons.push(`Fuente: ${item.source_name}`);
    }

    // 3. Matching tags & keywords
    const matchedKeywords: Array<{ word: string; weight: number }> = [];
    for (const tok of itemTokens) {
      const kwWeight = bucket.keywordWeights[tok] || 0;
      const tagWeight = bucket.tagWeights[tok] || 0;
      const combined = Math.max(kwWeight, tagWeight);
      if (combined >= 4) {
        matchedKeywords.push({ word: tok, weight: combined });
      }
    }

    if (matchedKeywords.length > 0) {
      matchedKeywords.sort((a, b) => b.weight - a.weight);
      const topMatches = matchedKeywords.slice(0, 3);
      const kwBonus = Math.min(
        26,
        topMatches.reduce((acc, m) => acc + Math.min(10, m.weight), 0)
      );
      affinityScore += kwBonus;
      if (reasons.length === 0) {
        reasons.push(`Afín: ${topMatches.map((m) => m.word).join(', ')}`);
      }
    }

    // 4. Vault duration preference (+7)
    if (bucketKey === 'vault') {
      const prefDur = getPreferredVaultDuration(bucket);
      const itemDur = durationBucketForSec(item.duration_sec);
      if (prefDur && itemDur === prefDur) {
        affinityScore += 7;
      }
    }

    const originalPositionScore = Math.max(0, 50 - idx * 1.15);
    const cappedAffinity = Math.min(60, affinityScore);
    const blendedScore = originalPositionScore + cappedAffinity;

    const annotated: FeedItem =
      affinityScore >= 8
        ? {
            ...item,
            _affinityScore: affinityScore,
            _affinityReasons: reasons.slice(0, 2),
          }
        : item;

    return { item: annotated, blendedScore, affinityScore };
  });

  if (scored.every((s) => s.affinityScore < 8)) {
    return items;
  }

  scored.sort((a, b) => b.blendedScore - a.blendedScore);
  return scored.map((s) => s.item);
}

const GAY_EXCLUDED_AFFINITY_TERMS =
  /^(?:girl|girls|girlfriend|wife|wives|housewife|milf|gilf|lesbian|lesbians|lesbiana|lesbianas|latina|latinas|rubia|rubias|morena|morocha|pelirroja|chica|chicas|mujer|mujeres|novia|esposa|madura|maduras|madre|mama|mamá|madrastra|hermanastra|stepmom|stepsis|stepsister|stepdaughter|pussy|tits|boobs|tetas|vagina|cono|coño|chocho|bbw|pawg|shemale|tranny|transsexual|transgender|ladyboy|tgirl|bisexual)$/i;

const IGNORED_CREATOR_QUERY_NAMES = new Set([
  'xvideos',
  'xhamster',
  'redtube',
  'pornhub',
  'youjizz',
  'eporner',
  'eporner hd',
]);

/**
 * Picks 1–2 concise discovery terms from user tastes for the active category so
 * empty-query browsing can fetch fresh videos/content tailored to user history.
 */
export function selectAffinityDiscoveryTerms(
  profile: UserTasteProfile,
  activeCategory: string,
  maxTerms = 2,
  orientation?: string
): string[] {
  const bucketKey = normalizeTasteCategory(activeCategory);
  const bucket = profile.buckets[bucketKey];
  const isGayOrientation =
    bucketKey === 'vault' && (orientation || '').trim().toLowerCase() === 'gay';
  const terms: string[] = [];
  const seen = new Set<string>();

  const isCompatibleTerm = (candidate: string): boolean => {
    if (!isGayOrientation) return true;
    const tokens = normalizeText(candidate).split(' ').filter(Boolean);
    return !tokens.some((tok) => GAY_EXCLUDED_AFFINITY_TERMS.test(tok));
  };

  for (const creator of bucket.followedCreators) {
    const clean = creator.queryTerm.trim();
    if (!clean) continue;
    const low = clean.toLowerCase();
    if (bucketKey === 'vault' && IGNORED_CREATOR_QUERY_NAMES.has(low)) continue;
    if (!isCompatibleTerm(clean)) continue;
    if (!seen.has(low)) {
      seen.add(low);
      terms.push(clean);
      if (terms.length >= maxTerms) return terms;
    }
  }

  for (const kw of bucket.topKeywords) {
    if (!isCompatibleTerm(kw)) continue;
    if (!seen.has(kw)) {
      seen.add(kw);
      terms.push(kw);
      if (terms.length >= maxTerms) return terms;
    }
  }

  return terms;
}
