import type {
  FeedItem,
  FollowedCreator,
  ImplicitReadSignal,
  TastePreferences,
} from './types';

export type TasteBucketKey = 'news' | 'pastry' | 'deals' | 'vault';

export const DEFAULT_TASTE_PREFERENCES: TastePreferences = {
  feedback: [],
  mutedSources: [],
  mutedTopics: [],
};

export interface CategoryTasteBucket {
  keywordWeights: Record<string, number>;
  sourceWeights: Record<string, number>;
  tagWeights: Record<string, number>;
  negativeKeywordWeights: Record<string, number>;
  negativeSourceWeights: Record<string, number>;
  mutedSources: string[];
  mutedTopics: string[];
  followedCreators: Array<{
    id: string;
    name: string;
    nameLower: string;
    queryTerm: string;
    queryLower: string;
  }>;
  durationWeights: Record<'short' | 'medium' | 'long', number>;
  savedCount: number;
  feedbackCount: number;
  implicitCount: number;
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
    negativeKeywordWeights: {},
    negativeSourceWeights: {},
    mutedSources: [],
    mutedTopics: [],
    followedCreators: [],
    durationWeights: { short: 0, medium: 0, long: 0 },
    savedCount: 0,
    feedbackCount: 0,
    implicitCount: 0,
    topKeywords: [],
  };
}

export function computeTemporalDecay(
  timestampMs?: number | string,
  nowMs = Date.now(),
  halfLifeDays = 21
): number {
  if (!timestampMs) return 1;
  const ts = typeof timestampMs === 'number' ? timestampMs : Date.parse(timestampMs);
  if (!Number.isFinite(ts) || ts <= 0) return 1;
  const ageDays = Math.max(0, (nowMs - ts) / (24 * 60 * 60 * 1000));
  const raw = Math.pow(0.5, ageDays / Math.max(1, halfLifeDays));
  return Math.max(0.15, Math.min(1, raw));
}

function addTokenWeight(
  target: Record<string, number>,
  token: string,
  weight: number
): void {
  if (!token || weight <= 0) return;
  target[token] = Math.min(45, (target[token] || 0) + weight);
}

/**
 * Builds a category-isolated taste profile from saved items, followed creators,
 * explicit "more/less" feedback, muted sources/topics, local implicit read signals,
 * and exponential temporal decay.
 */
export function buildUserTasteProfile(
  savedItems: FeedItem[],
  followedCreators: FollowedCreator[] = [],
  tastePrefs: TastePreferences = DEFAULT_TASTE_PREFERENCES,
  implicitSignals: ImplicitReadSignal[] = [],
  nowMs = Date.now()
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
    const decay = computeTemporalDecay(item.created_at, nowMs);

    if (item.source_name) {
      const src = normalizeText(item.source_name);
      if (src) addTokenWeight(bucket.sourceWeights, src, 6 * decay);
    }

    const titleTokens = Array.from(new Set(tokenizeTasteText(item.title)));
    for (const tok of titleTokens) {
      addTokenWeight(bucket.keywordWeights, tok, 4 * decay);
    }

    if (item.description) {
      const descTokens = Array.from(new Set(tokenizeTasteText(item.description))).slice(0, 12);
      for (const tok of descTokens) {
        addTokenWeight(bucket.keywordWeights, tok, 1 * decay);
      }
    }

    if (item.notes) {
      const noteTokens = Array.from(new Set(tokenizeTasteText(item.notes)));
      for (const tok of noteTokens) {
        addTokenWeight(bucket.keywordWeights, tok, 3 * decay);
      }
    }

    if (Array.isArray(item.tags)) {
      for (const rawTag of item.tags) {
        const cleanTag = normalizeText(rawTag);
        if (cleanTag && !TASTE_STOP_WORDS.has(cleanTag)) {
          addTokenWeight(bucket.tagWeights, cleanTag, 5 * decay);
        }
        for (const tok of tokenizeTasteText(rawTag)) {
          addTokenWeight(bucket.keywordWeights, tok, 3 * decay);
        }
      }
    }

    if (bucketKey === 'vault') {
      const durBucket = durationBucketForSec(item.duration_sec);
      if (durBucket) bucket.durationWeights[durBucket] += decay;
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

  const normalizedMutedSources = (tastePrefs.mutedSources || [])
    .map((s) => normalizeText(s))
    .filter(Boolean);
  const normalizedMutedTopics = (tastePrefs.mutedTopics || [])
    .map((t) => normalizeText(t))
    .filter(Boolean);

  for (const key of Object.keys(buckets) as TasteBucketKey[]) {
    buckets[key].mutedSources = normalizedMutedSources;
    buckets[key].mutedTopics = normalizedMutedTopics;
  }

  for (const fb of tastePrefs.feedback || []) {
    const bucketKey = normalizeTasteCategory(fb.category);
    const bucket = buckets[bucketKey];
    bucket.feedbackCount += 1;
    const decay = computeTemporalDecay(fb.createdAt, nowMs);
    const srcNorm = fb.sourceName ? normalizeText(fb.sourceName) : '';
    const kws = (fb.keywords || []).slice(0, 6).map((k) => normalizeText(k)).filter(Boolean);

    if (fb.action === 'more') {
      if (srcNorm) addTokenWeight(bucket.sourceWeights, srcNorm, 8 * decay);
      for (const kw of kws) addTokenWeight(bucket.keywordWeights, kw, 5 * decay);
    } else {
      if (srcNorm) addTokenWeight(bucket.negativeSourceWeights, srcNorm, 12 * decay);
      for (const kw of kws) addTokenWeight(bucket.negativeKeywordWeights, kw, 7 * decay);
    }
  }

  for (const sig of implicitSignals || []) {
    if (!sig || (sig.dwellMs || 0) < 8000) continue;
    const bucketKey = normalizeTasteCategory(sig.category);
    const bucket = buckets[bucketKey];
    bucket.implicitCount += 1;
    const decay = computeTemporalDecay(sig.createdAt, nowMs, 14);
    const dwellBoost = sig.dwellMs >= 45_000 ? 1.5 : 1.0;
    if (sig.sourceName) {
      const src = normalizeText(sig.sourceName);
      if (src) addTokenWeight(bucket.sourceWeights, src, 2.5 * decay * dwellBoost);
    }
    for (const rawKw of (sig.keywords || []).slice(0, 5)) {
      const kw = normalizeText(rawKw);
      if (kw) addTokenWeight(bucket.keywordWeights, kw, 2 * decay * dwellBoost);
    }
  }

  for (const key of Object.keys(buckets) as TasteBucketKey[]) {
    const bucket = buckets[key];
    bucket.topKeywords = Object.entries(bucket.keywordWeights)
      .filter(([kw, weight]) => weight >= 4 && (bucket.negativeKeywordWeights[kw] || 0) < weight)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([kw]) => kw);
  }

  return {
    buckets,
    totalSignals:
      savedItems.length +
      followedCreators.length +
      (tastePrefs.feedback?.length || 0) +
      (tastePrefs.mutedSources?.length || 0) +
      (tastePrefs.mutedTopics?.length || 0) +
      (implicitSignals?.filter((s) => (s.dwellMs || 0) >= 8000).length || 0),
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
  activeCategory = 'Todo',
  blockedTerms: string[] = [],
  options: { ignoreMutedSources?: boolean } = {}
): FeedItem[] {
  const cleanBlocked = blockedTerms
    .map((t) => normalizeText(t))
    .filter(Boolean);

  const nonBlockedItems =
    cleanBlocked.length === 0
      ? items
      : items.filter((item) => {
          const full = normalizeText(
            `${item.title || ''} ${item.description || ''} ${item.source_name || ''} ${(item.tags || []).join(' ')}`
          );
          return !cleanBlocked.some((term) => full.includes(term));
        });

  if (!nonBlockedItems.length || profile.totalSignals === 0) return nonBlockedItems;

  const isGlobalTab = activeCategory === 'Todo' || activeCategory === 'all';
  const fallbackBucketKey = normalizeTasteCategory(activeCategory);

  const visibleItems = nonBlockedItems.filter((item) => {
    const bucketKey = isGlobalTab ? normalizeTasteCategory(item.category) : fallbackBucketKey;
    const bucket = profile.buckets[bucketKey];
    const srcLower = normalizeText(item.source_name || '');
    if (
      !options.ignoreMutedSources &&
      srcLower &&
      bucket.mutedSources.some((m) => srcLower === m || srcLower.includes(m))
    ) {
      return false;
    }
    if (bucket.mutedTopics.length > 0) {
      const fullLower = normalizeText(
        `${item.title || ''} ${item.description || ''} ${(item.tags || []).join(' ')}`
      );
      if (bucket.mutedTopics.some((t) => fullLower.includes(t))) {
        return false;
      }
    }
    return true;
  });

  const scored = visibleItems.map((item, idx) => {
    const bucketKey = isGlobalTab ? normalizeTasteCategory(item.category) : fallbackBucketKey;
    const bucket = profile.buckets[bucketKey];

    const hasBucketSignals =
      bucket.savedCount > 0 ||
      bucket.followedCreators.length > 0 ||
      bucket.feedbackCount > 0 ||
      bucket.implicitCount > 0;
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

    // 2. Previously liked or explicitly downvoted source affinity
    if (sourceLower && (bucket.sourceWeights[sourceLower] || 0) >= 6) {
      affinityScore += Math.min(14, Math.round(bucket.sourceWeights[sourceLower] * 0.8));
      reasons.push(`Fuente: ${item.source_name}`);
    }
    if (sourceLower && (bucket.negativeSourceWeights[sourceLower] || 0) > 0) {
      affinityScore -= Math.min(28, Math.round(bucket.negativeSourceWeights[sourceLower] * 1.5));
    }

    // 3. Matching tags & keywords + negative feedback penalty
    const matchedKeywords: Array<{ word: string; weight: number }> = [];
    let negativePenalty = 0;
    for (const tok of itemTokens) {
      const kwWeight = bucket.keywordWeights[tok] || 0;
      const tagWeight = bucket.tagWeights[tok] || 0;
      const negWeight = bucket.negativeKeywordWeights[tok] || 0;
      if (negWeight > 0) {
        negativePenalty += Math.min(12, negWeight);
      }
      const combined = Math.max(kwWeight, tagWeight) - negWeight * 0.5;
      if (combined >= 3.5) {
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

    if (negativePenalty > 0) {
      affinityScore -= Math.min(35, Math.round(negativePenalty));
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
    const cappedAffinity = Math.max(-45, Math.min(60, affinityScore));
    const blendedScore = originalPositionScore + cappedAffinity;

    const annotated: FeedItem =
      affinityScore >= 8
        ? {
            ...item,
            _affinityScore: Math.round(affinityScore),
            _affinityReasons: reasons.slice(0, 2),
          }
        : item;

    return { item: annotated, blendedScore, affinityScore };
  });

  if (scored.every((s) => s.affinityScore < 8 && s.affinityScore > -8)) {
    return visibleItems;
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
  orientation?: string,
  blockedTerms: string[] = []
): string[] {
  const bucketKey = normalizeTasteCategory(activeCategory);
  const bucket = profile.buckets[bucketKey];
  const isGayOrientation =
    bucketKey === 'vault' && (orientation || '').trim().toLowerCase() === 'gay';
  const cleanBlocked = blockedTerms.map((t) => normalizeText(t)).filter(Boolean);
  const terms: string[] = [];
  const seen = new Set<string>();

  const isCompatibleTerm = (candidate: string): boolean => {
    const normCand = normalizeText(candidate);
    if (cleanBlocked.some((b) => normCand.includes(b) || b.includes(normCand))) {
      return false;
    }
    if (!isGayOrientation) return true;
    const tokens = normCand.split(' ').filter(Boolean);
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
