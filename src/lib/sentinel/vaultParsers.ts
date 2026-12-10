import { decodeHtmlEntities, FALLBACK_IMAGES } from './textUtils';
import type {
  FeedItem,
  VaultDurationFilter,
  VaultOrientation,
} from './types';

export const VAULT_TOPIC_TRANSLATIONS: Record<string, string> = {
  'trío': 'threesome',
  trio: 'threesome',
  masaje: 'massage',
  lesbiana: 'lesbian',
  lesbianas: 'lesbian',
  madura: 'mature',
  maduras: 'mature',
  maduro: 'daddy mature',
  japonesa: 'japanese',
  'asiática': 'asian',
  asiatica: 'asian',
  creampie: 'creampie',
  amateur: 'amateur',
  casero: 'amateur',
  milf: 'milf',
  pov: 'pov',
  latina: 'latina',
  latinas: 'latina',
  latino: 'latino',
  anal: 'anal',
  cosplay: 'cosplay',
  vintage: 'retro vintage',
  retro: 'retro vintage',
  bdsm: 'bdsm',
  'hd 4k': '4k 1080p',
  '4k': '4k 1080p',
  twink: 'twink',
  daddy: 'daddy',
  bear: 'bear',
  oso: 'bear',
  ositos: 'bear',
  muscle: 'muscle',
  musculoso: 'muscle hunk',
  bareback: 'bareback',
  todos: '',
};

/** Parses duration strings (`MM:SS`, `HH:MM:SS`, `1h 20m`, `15 min`, `45 sec`) into seconds. */
export function parseDurationToSeconds(dur: string | number | null | undefined): number {
  if (typeof dur === 'number') return Number.isFinite(dur) ? dur : 0;
  if (!dur || typeof dur !== 'string') return 0;

  const hms = dur.match(/(\d{1,2}):(\d{2}):(\d{2})/);
  if (hms) {
    return parseInt(hms[1], 10) * 3600 + parseInt(hms[2], 10) * 60 + parseInt(hms[3], 10);
  }

  const ms = dur.match(/(\d{1,3}):(\d{2})/);
  if (ms) {
    return parseInt(ms[1], 10) * 60 + parseInt(ms[2], 10);
  }

  const hMin = dur.match(/(\d+)\s*h(?:our|ours|ora|oras)?\s*(\d+)?\s*(?:min|m)?/i);
  if (hMin?.[1]) {
    const hours = parseInt(hMin[1], 10) * 3600;
    const mins = hMin[2] ? parseInt(hMin[2], 10) * 60 : 0;
    return hours + mins;
  }

  const minOnly = dur.match(/(\d+)\s*(?:min|m)(?:ute|utes|inutos)?\b/i);
  if (minOnly) {
    return parseInt(minOnly[1], 10) * 60;
  }

  const secOnly = dur.match(/(\d+)\s*(?:sec|s)(?:ond|onds|egundos)?\b/i);
  if (secOnly) {
    return parseInt(secOnly[1], 10);
  }

  const bareNum = dur.match(/^(\d+(?:\.\d+)?)$/);
  if (bareNum) {
    return Math.round(parseFloat(bareNum[1]));
  }

  return 0;
}

/** Rejects PPV, premium-only, or cam/creator promo cards so only free videos remain. */
export function isPaidOrPromoContent(text = ''): boolean {
  return /\b(faphouse|xvideos\.red|video-red-mark|is-red|onlyfans\.com|stripchat|chaturbate|livejasmin|bongacams|fansly\.com|manyvids|buy video|ppv|premium only)\b/i.test(
    text
  );
}

/** Checks whether a parsed duration matches the active vault duration bucket. */
export function matchesVaultDuration(
  durationSec: number,
  durationFilter: VaultDurationFilter = 'all'
): boolean {
  if (durationFilter === 'short') return durationSec >= 25 && durationSec < 600;
  if (durationFilter === 'medium') return durationSec >= 600 && durationSec <= 1200;
  if (durationFilter === 'long') return durationSec > 1200;
  return durationSec === 0 || durationSec >= 25;
}

export interface NormalizedVaultQuery {
  ori: string;
  isGay: boolean;
  isTrans: boolean;
  isBi: boolean;
  isHetero: boolean;
  query: string;
}

/** Normalizes Spanish UI orientation and translates topic keywords for adult engines. */
export function normalizeVaultQuery({
  orientation = 'Todo',
  topic = '',
  searchTerm = '',
}: {
  orientation?: VaultOrientation | string;
  topic?: string;
  searchTerm?: string;
}): NormalizedVaultQuery {
  const ori = (orientation || 'Todo').toLowerCase();
  const translatePart = (raw: string): string => {
    const clean = (raw || '').trim().replace(/^#+/, '').toLowerCase();
    if (!clean || clean === 'todos') return '';
    if (VAULT_TOPIC_TRANSLATIONS[clean] !== undefined) {
      return VAULT_TOPIC_TRANSLATIONS[clean];
    }
    return raw.trim().replace(/^#+/, '');
  };

  const parts = [translatePart(searchTerm), translatePart(topic)].filter(Boolean);
  let query = parts.join(' ').trim();

  const isGay =
    ori === 'gay' ||
    (ori === 'todo' && /\b(gay|twink|femboy|bear|daddy|bareback)\b/i.test(query));
  const isTrans =
    ori === 'trans' ||
    ori === 'transgender' ||
    (ori === 'todo' && /\b(trans|shemale|ladyboy|ts)\b/i.test(query));
  const isBi = ori === 'bi' || ori === 'bisexual';
  const isHetero = ori === 'hetero' || ori === 'straight';

  if (isGay) {
    query = query
      .replace(/\blatinas?\b/gi, 'latino')
      .replace(/\b(?:milf|maduras?)\b/gi, 'daddy')
      .replace(/\b(?:lesbianas?|lesbians?)\b/gi, 'gay')
      .replace(/\bjaponesa\b/gi, 'japanese')
      .trim();
  }

  return { ori, isGay, isTrans, isBi, isHetero, query };
}

export interface OrientationFilterOptions {
  isGay?: boolean;
  isTrans?: boolean;
  isBi?: boolean;
  isHetero?: boolean;
  requireExplicitGaySignal?: boolean;
}

const GAY_REJECT_FEMALE_OR_HETERO =
  /\b(pussy|pussies|vagina|clit|tits|titties|boobs|boob|milf|gilf|cougar|lesbian|lesbians|lesbiana|lesbianas|girl|girls|girlfriend|wife|wives|housewife|mom|mommy|stepmom|stepsis|stepsister|stepdaughter|sister|daughter|aunt|woman|women|female|babe|babes|chick|chicks|brunette|blonde|redhead|latina|latinas|bbw|pawg|squirting|squirt|cunnilingus|ladyboy|shemale|tranny|transsexual|transgender|tgirl|t girl|cuckold|mmf|ffm|cono|chocho|concha|tetas|tetona|culona|chica|chicas|mujer|mujeres|novia|esposa|esposas|madre|mama|madrastra|hermanastra|hijastra|hija|hermana|tia|madura|maduras|rubia|rubias|morena|morocha|pelirroja|mina|minas|piba|pibas|chabona|embarazada|pregnant|suegra|cunada|bisexual|bisex|fucks her|cum in her|her pussy|her mouth|her tits|her ass|her husband|married couple)\b/;

const EXPLICIT_GAY_MALE_SIGNAL =
  /\b(gay|gayporn|twink|twinks|femboy|femboys|bareback|hunk|hunks|daddy|daddies|jock|jocks|bear|bears|muscle|men|man|boyfriend|boyfriends|bros|stepbro|gay sex|gay porn|homo|solo male|chico|chicos|hombre|hombres|pibe|verga|polla|pija|pasivo|activo|macho)\b/;

/** Filters wrong-orientation false positives (including bilingual clickbait titles and URL slugs). */
export function isCleanOrientationMatch(
  text = '',
  {
    isGay = false,
    isTrans = false,
    isBi = false,
    isHetero = false,
    requireExplicitGaySignal = false,
  }: OrientationFilterOptions
): boolean {
  const normalized = (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_/+-]+/g, ' ');

  if (isGay && !isBi && !isTrans) {
    if (GAY_REJECT_FEMALE_OR_HETERO.test(normalized)) {
      return false;
    }
    if (requireExplicitGaySignal && !EXPLICIT_GAY_MALE_SIGNAL.test(normalized)) {
      return false;
    }
  }

  if (isHetero) {
    if (
      /\b(gay|gayporn|twink|femboy|bareback|shemale|transgender|ladyboy|tranny|transsexual)\b/.test(
        normalized
      ) &&
      !/\blesbian\b/.test(normalized)
    ) {
      return false;
    }
  }

  if (isTrans && !isGay && !isHetero && /\blesbian\b/.test(normalized)) {
    return false;
  }

  return true;
}

export function formatDurationBadge(seconds: number): string {
  if (!seconds || seconds <= 0) return '⏱️ Gratis';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `⏱️ ${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `⏱️ ${mins}:${String(secs).padStart(2, '0')}`;
}

/** Pure parser for XVideos HTML catalog markup. */
export function parseXVideosHtml(
  html: string,
  {
    query = '',
    isGay = false,
    isTrans = false,
    isBi = false,
    isHetero = false,
    duration = 'all',
    maxItems = 18,
  }: {
    query?: string;
    isGay?: boolean;
    isTrans?: boolean;
    isBi?: boolean;
    isHetero?: boolean;
    duration?: VaultDurationFilter;
    maxItems?: number;
  } = {}
): FeedItem[] {
  if (!html) return [];
  const blocks = html.split(/<div\b[^>]*\bid="video_([^"]+)"/);
  const items: FeedItem[] = [];
  const seen = new Set<string>();

  for (let i = 1; i + 1 < blocks.length && items.length < maxItems; i += 2) {
    const eid = blocks[i];
    const chunk = blocks[i + 1].slice(0, 2600);
    if (!eid || isPaidOrPromoContent(chunk)) continue;

    const hrefMatch = chunk.match(/href="(\/video[^"]+)"/);
    if (!hrefMatch) continue;
    const videoUrl = `https://www.xvideos.com${hrefMatch[1]}`;
    if (seen.has(videoUrl)) continue;
    seen.add(videoUrl);

    const titleMatch =
      chunk.match(/<p class="title">\s*<a[^>]+title="([^"]+)"/) ||
      chunk.match(/\btitle="([^"]+)"/);
    const rawTitle = decodeHtmlEntities(decodeHtmlEntities(titleMatch?.[1] || ''));
    if (!rawTitle) continue;
    if (
      !isCleanOrientationMatch(`${rawTitle} ${hrefMatch[1]}`, {
        isGay,
        isTrans,
        isBi,
        isHetero,
      })
    ) {
      continue;
    }

    const dataSrc = chunk.match(/data-src="([^"]+)"/)?.[1];
    const plainSrc = chunk.match(/<img[^>]+src="([^"]+)"/)?.[1];
    const thumb =
      dataSrc && dataSrc.startsWith('http')
        ? dataSrc
        : plainSrc && plainSrc.startsWith('http') && !plainSrc.includes('lightbox-blank')
          ? plainSrc
          : FALLBACK_IMAGES['Bóveda Oscura'];

    const durRaw = chunk.match(/<span class="duration">([^<]+)<\/span>/)?.[1] || '';
    const durationSec = parseDurationToSeconds(durRaw);
    if (!matchesVaultDuration(durationSec, duration)) continue;

    const cleanId = hrefMatch[1].match(/\/video\.([a-zA-Z0-9]+)\//)?.[1] || eid;
    items.push({
      id: `xv-${cleanId}`,
      title: rawTitle,
      description: `Reproducción gratuita in-app (${rawTitle}).`,
      url: videoUrl,
      url_origen: videoUrl,
      embed_url: `https://www.xvideos.com/embedframe/${cleanId}`,
      image_url: thumb,
      category: 'Bóveda Oscura',
      sub_category: 'Bóveda Oscura',
      source_name: 'XVideos',
      badge: durationSec ? formatDurationBadge(durationSec) : durRaw ? `⏱️ ${durRaw.trim()}` : '⏱️ Gratis',
      duration_sec: durationSec,
      tags: ['XVideos', ...(query ? [query] : [])],
      isSensitive: true,
      created_at: new Date().toISOString(),
    });
  }
  return items;
}

export interface XHamsterRawVideo {
  videoType?: string;
  pageURL?: string;
  title?: string;
  duration?: number | string;
  thumbURL?: string;
  imageURL?: string;
}

/** Extracts hydrated video lists from xHamster `window.initials` JSON payload. */
export function extractXHamsterInitialsVideos(html: string): XHamsterRawVideo[] {
  const idx = html.indexOf('window.initials=');
  if (idx === -1) return [];
  const start = idx + 'window.initials='.length;
  const scriptEnd = html.indexOf('</script>', start);
  if (scriptEnd === -1) return [];
  const rawJson = html.slice(start, scriptEnd).trim().replace(/;$/, '');
  try {
    const parsed = JSON.parse(rawJson);
    const list =
      parsed?.searchResult?.videoThumbProps ||
      parsed?.searchResult?.videoListProps?.videoThumbProps ||
      parsed?.layoutPage?.videoListProps?.videoThumbProps ||
      parsed?.layoutPage?.trendingVideoListProps?.videoThumbProps ||
      parsed?.pagesCategoryComponent?.trendingVideoListProps?.videoThumbProps ||
      parsed?.videoListComponent?.videoThumbProps ||
      [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function normalizeXHamsterUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return `https://xhamster.com${trimmed}`;
  return trimmed;
}

/** Pure parser for xHamster hydrated JSON + HTML fallback. */
export function parseXHamsterHtml(
  html: string,
  {
    query = '',
    isGay = false,
    isTrans = false,
    isBi = false,
    isHetero = false,
    duration = 'all',
    maxItems = 18,
    seen = new Set<string>(),
  }: {
    query?: string;
    isGay?: boolean;
    isTrans?: boolean;
    isBi?: boolean;
    isHetero?: boolean;
    duration?: VaultDurationFilter;
    maxItems?: number;
    seen?: Set<string>;
  } = {}
): FeedItem[] {
  if (!html) return [];
  const items: FeedItem[] = [];

  const jsonVideos = extractXHamsterInitialsVideos(html);
  for (const v of jsonVideos) {
    if (items.length >= maxItems) break;
    const resolvedPageUrl = normalizeXHamsterUrl(v?.pageURL || '');
    if (!v || v.videoType !== 'video' || !resolvedPageUrl || !v.title) continue;
    if (resolvedPageUrl.includes('/creators/') || seen.has(resolvedPageUrl)) continue;
    if (isPaidOrPromoContent(`${resolvedPageUrl} ${v.title}`)) continue;

    const cleanTitle = decodeHtmlEntities(decodeHtmlEntities(v.title));
    if (
      !isCleanOrientationMatch(`${cleanTitle} ${resolvedPageUrl}`, {
        isGay,
        isTrans,
        isBi,
        isHetero,
      })
    ) {
      continue;
    }

    const videoId = resolvedPageUrl.match(/-([a-zA-Z0-9]+)(?:[/?#]|$)/)?.[1];
    if (!videoId) continue;

    const durationSec = Number(v.duration) || 0;
    if (!matchesVaultDuration(durationSec, duration)) continue;

    seen.add(resolvedPageUrl);
    items.push({
      id: `xh-${videoId}`,
      title: cleanTitle,
      description: 'Video gratuito en xHamster.',
      url: resolvedPageUrl,
      url_origen: resolvedPageUrl,
      embed_url: `https://xhamster.com/embed/${videoId}`,
      image_url: v.thumbURL || v.imageURL || FALLBACK_IMAGES['Bóveda Oscura'],
      category: 'Bóveda Oscura',
      sub_category: 'Bóveda Oscura',
      source_name: 'xHamster',
      badge: durationSec ? formatDurationBadge(durationSec) : '⏱️ Gratis',
      duration_sec: durationSec,
      tags: ['xHamster', ...(query ? [query] : [])],
      isSensitive: true,
      created_at: new Date().toISOString(),
    });
  }

  if (items.length === 0) {
    const chunks = html.split('thumb-list__item').slice(1);
    for (const rawChunk of chunks) {
      if (items.length >= maxItems) break;
      const chunk = rawChunk.slice(0, 3000);
      if (!chunk.includes('video-thumb--type-video')) continue;
      if (chunk.includes('video-thumb--type-cam') || isPaidOrPromoContent(chunk)) continue;

      const hrefMatch = chunk.match(
        /href="((?:https?:\/\/[^"]*xhamster\.com)?\/videos\/[^"]+)"/
      );
      if (!hrefMatch) continue;
      const videoUrl = normalizeXHamsterUrl(hrefMatch[1]);
      if (videoUrl.includes('/creators/') || seen.has(videoUrl)) continue;

      const videoId = videoUrl.match(/-([a-zA-Z0-9]+)(?:[/?#]|$)/)?.[1];
      if (!videoId) continue;

      const titleMatch =
        chunk.match(/aria-label="([^"]+)"/) ||
        chunk.match(/\balt="([^"]+)"/) ||
        chunk.match(/\btitle="([^"]+)"/);
      const rawTitle = decodeHtmlEntities(decodeHtmlEntities(titleMatch?.[1] || ''));
      if (!rawTitle) continue;
      if (
        !isCleanOrientationMatch(`${rawTitle} ${videoUrl}`, {
          isGay,
          isTrans,
          isBi,
          isHetero,
        })
      ) {
        continue;
      }

      const imgMatch =
        chunk.match(/<img[^>]+src="(https?:\/\/[^"]+)"/) ||
        chunk.match(/<img[^>]+data-src="(https?:\/\/[^"]+)"/);
      const thumb =
        imgMatch?.[1] && !imgMatch[1].endsWith('.svg')
          ? imgMatch[1]
          : FALLBACK_IMAGES['Bóveda Oscura'];

      const durRaw = chunk.match(/>\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*</)?.[1] || '';
      const durationSec = parseDurationToSeconds(durRaw);
      if (!matchesVaultDuration(durationSec, duration)) continue;

      seen.add(videoUrl);
      items.push({
        id: `xh-${videoId}`,
        title: rawTitle,
        description: 'Reproducción gratuita in-app en xHamster.',
        url: videoUrl,
        url_origen: videoUrl,
        embed_url: `https://xhamster.com/embed/${videoId}`,
        image_url: thumb,
        category: 'Bóveda Oscura',
        sub_category: 'Bóveda Oscura',
        source_name: 'xHamster',
        badge: durationSec ? formatDurationBadge(durationSec) : '⏱️ Gratis',
        duration_sec: durationSec,
        tags: ['xHamster', ...(query ? [query] : [])],
        isSensitive: true,
        created_at: new Date().toISOString(),
      });
    }
  }

  return items;
}

export interface RedTubeWrapper {
  video?: {
    video_id?: string | number;
    url?: string;
    title?: string;
    duration?: string | number;
    views?: number | string;
    thumb?: string;
    default_thumb?: string;
    publish_date?: string;
    tags?: Array<{ tag_name?: string }>;
  };
}

/** Pure parser for RedTube Webmasters API items. */
export function parseRedTubeApiVideos(
  wrappers: RedTubeWrapper[],
  {
    query = '',
    isGay = false,
    isTrans = false,
    isBi = false,
    isHetero = false,
    duration = 'all',
    maxItems = 18,
  }: {
    query?: string;
    isGay?: boolean;
    isTrans?: boolean;
    isBi?: boolean;
    isHetero?: boolean;
    duration?: VaultDurationFilter;
    maxItems?: number;
  } = {}
): FeedItem[] {
  const items: FeedItem[] = [];
  const seen = new Set<string>();

  for (const wrapper of wrappers || []) {
    if (items.length >= maxItems) break;
    const v = wrapper?.video;
    if (!v || !v.video_id || !v.url) continue;
    const idStr = String(v.video_id);
    if (seen.has(idStr)) continue;
    seen.add(idStr);

    const title = decodeHtmlEntities(decodeHtmlEntities(v.title || ''));
    const tagNames = (v.tags || []).map((t) => t?.tag_name || '').filter(Boolean);
    const hasExplicitGayTag = tagNames.some((t) => /\bgay\b/i.test(t));
    const orientationText = `${title} ${tagNames.join(' ')}`;

    if (!title || isPaidOrPromoContent(orientationText)) continue;
    if (
      !isCleanOrientationMatch(orientationText, {
        isGay,
        isTrans,
        isBi,
        isHetero,
        requireExplicitGaySignal: isGay && !isBi && !isTrans && !hasExplicitGayTag,
      })
    ) {
      continue;
    }

    const durationSec = parseDurationToSeconds(v.duration);
    if (!matchesVaultDuration(durationSec, duration)) continue;

    items.push({
      id: `rt-${idStr}`,
      title,
      description: `Video gratuito de RedTube (${v.views || 0} vistas).`,
      url: v.url,
      url_origen: v.url,
      embed_url: `https://embed.redtube.com/?id=${idStr}`,
      image_url: v.thumb || v.default_thumb || FALLBACK_IMAGES['Bóveda Oscura'],
      category: 'Bóveda Oscura',
      sub_category: 'Bóveda Oscura',
      source_name: 'RedTube',
      badge: durationSec ? formatDurationBadge(durationSec) : '⏱️ Gratis',
      duration_sec: durationSec,
      tags: ['RedTube', ...(query ? [query] : [])],
      isSensitive: true,
      created_at: v.publish_date || new Date().toISOString(),
    });
  }
  return items;
}

/** Pure parser for YouJizz HTML catalog cards. */
export function parseYouJizzHtml(
  html: string,
  {
    query = '',
    isGay = false,
    isTrans = false,
    isBi = false,
    isHetero = false,
    requireExplicitGaySignal = false,
    duration = 'all',
    maxItems = 18,
    seen = new Set<string>(),
  }: {
    query?: string;
    isGay?: boolean;
    isTrans?: boolean;
    isBi?: boolean;
    isHetero?: boolean;
    requireExplicitGaySignal?: boolean;
    duration?: VaultDurationFilter;
    maxItems?: number;
    seen?: Set<string>;
  } = {}
): FeedItem[] {
  if (!html) return [];
  const chunks = html.split('class="video-thumb"').slice(1);
  const items: FeedItem[] = [];

  for (const rawChunk of chunks) {
    if (items.length >= maxItems) break;
    const chunk = rawChunk.slice(0, 2600);
    if (isPaidOrPromoContent(chunk)) continue;

    const hrefMatch = chunk.match(/href=['"](\/videos\/[^'"]+-(\d+)\.html)['"]/i);
    if (!hrefMatch) continue;
    const videoPath = hrefMatch[1];
    const videoId = hrefMatch[2];
    const videoUrl = `https://www.youjizz.com${videoPath}`;
    if (seen.has(videoUrl)) continue;
    seen.add(videoUrl);

    const titleRawMatch =
      chunk.match(/class="agego-content-title">([^<]+)<\/a>/i) ||
      chunk.match(/<div class="video-title"[\s\S]*?<a[^>]*>([^<]+)<\/a>/i);
    const cleanedTitleRaw = (titleRawMatch?.[1] || '').replace(/&amp;#&#0*39;/gi, "'");
    const title = decodeHtmlEntities(decodeHtmlEntities(cleanedTitleRaw)).trim();
    if (!title || isPaidOrPromoContent(title)) continue;

    if (
      !isCleanOrientationMatch(`${title} ${videoPath}`, {
        isGay,
        isTrans,
        isBi,
        isHetero,
        requireExplicitGaySignal,
      })
    ) {
      continue;
    }

    const durRaw =
      chunk.match(/class="time"[^>]*>[\s\S]*?<\/i>(?:&nbsp;|\s)*([0-9:]+)<\/span>/i)?.[1] || '';
    const durationSec = parseDurationToSeconds(durRaw);
    if (!matchesVaultDuration(durationSec, duration)) continue;

    const imgRaw =
      chunk.match(/data-original=['"]([^'"]+)['"]/i)?.[1] ||
      chunk.match(/data-src=['"]([^'"]+)['"]/i)?.[1] ||
      chunk.match(/<img[^>]+src=['"]([^'"]+)['"]/i)?.[1] ||
      '';
    const thumb = imgRaw.startsWith('//')
      ? `https:${imgRaw}`
      : imgRaw.startsWith('http') && !imgRaw.includes('spacer.gif')
        ? imgRaw
        : FALLBACK_IMAGES['Bóveda Oscura'];

    const viewsRaw = chunk.match(/class="format-views">([^<]+)<\/span>/i)?.[1]?.trim();

    items.push({
      id: `yj-${videoId}`,
      title,
      description: viewsRaw
        ? `Stream HTML5 gratuito en YouJizz (${viewsRaw} vistas).`
        : `Stream HTML5 gratuito en YouJizz (${title}).`,
      url: videoUrl,
      url_origen: videoUrl,
      embed_url: `https://www.youjizz.com/videos/embed/${videoId}`,
      image_url: thumb,
      category: 'Bóveda Oscura',
      sub_category: 'Bóveda Oscura',
      source_name: 'YouJizz',
      badge: durationSec ? formatDurationBadge(durationSec) : '⏱️ HD',
      duration_sec: durationSec,
      tags: ['YouJizz', ...(query ? [query] : [])],
      isSensitive: true,
      created_at: new Date().toISOString(),
    });
  }

  return items;
}

export interface PornhubRawVideo {
  video_id?: string;
  url?: string;
  title?: string;
  duration?: string | number;
  views?: number | string;
  segment?: string;
  thumb?: string;
  default_thumb?: string;
  thumbs?: Array<{ src?: string }>;
  categories?: Array<{ category?: string }>;
  tags?: Array<{ tag_name?: string }>;
  publish_date?: string;
}

/** Pure parser for Pornhub Webmasters JSON API results. */
export function parsePornhubApiVideos(
  videos: PornhubRawVideo[],
  {
    query = '',
    isGay = false,
    isTrans = false,
    isBi = false,
    isHetero = false,
    duration = 'all',
    maxItems = 18,
  }: {
    query?: string;
    isGay?: boolean;
    isTrans?: boolean;
    isBi?: boolean;
    isHetero?: boolean;
    duration?: VaultDurationFilter;
    maxItems?: number;
  } = {}
): FeedItem[] {
  const items: FeedItem[] = [];
  const seen = new Set<string>();

  for (const v of videos || []) {
    if (items.length >= maxItems) break;
    if (!v?.video_id || !v?.url || seen.has(v.video_id)) continue;
    seen.add(v.video_id);

    const catList = (v.categories || []).map((c) => (c?.category || '').toLowerCase());
    const tagList = (v.tags || []).map((t) => (t?.tag_name || '').toLowerCase());
    if (catList.some((c) => /premium|paid/.test(c))) continue;
    if (isHetero && (v.segment === 'gay' || catList.includes('gay') || catList.includes('transgender'))) {
      continue;
    }
    if (isGay && !isBi && !isTrans) {
      if (v.segment && v.segment !== 'gay') continue;
      if (catList.some((c) => c === 'straight' || c === 'lesbian' || c.endsWith('-lesbian'))) {
        continue;
      }
    }

    const title = decodeHtmlEntities(decodeHtmlEntities(v.title || ''));
    if (!title || isPaidOrPromoContent(title)) continue;
    if (
      !isCleanOrientationMatch(`${title} ${catList.join(' ')} ${tagList.join(' ')}`, {
        isGay,
        isTrans,
        isBi,
        isHetero,
      })
    ) {
      continue;
    }

    const durationSec = parseDurationToSeconds(v.duration);
    if (!matchesVaultDuration(durationSec, duration)) continue;

    const thumb = v.default_thumb || v.thumb || v.thumbs?.[0]?.src || FALLBACK_IMAGES['Bóveda Oscura'];
    items.push({
      id: `ph-${v.video_id}`,
      title,
      description: `Video gratuito de Pornhub (${v.views || 0} vistas).`,
      url: v.url,
      url_origen: v.url,
      embed_url: `https://www.pornhub.com/embed/${v.video_id}`,
      image_url: thumb,
      category: 'Bóveda Oscura',
      sub_category: 'Bóveda Oscura',
      source_name: 'Pornhub',
      badge: durationSec ? formatDurationBadge(durationSec) : '⏱️ Gratis',
      duration_sec: durationSec,
      tags: ['Pornhub', ...(query ? [query] : [])],
      isSensitive: true,
      created_at: v.publish_date || new Date().toISOString(),
    });
  }
  return items;
}

/**
 * Removes Vault items matching any user-blacklisted term, tag, or creator name.
 */
export function filterVaultItemsByBlacklist(
  items: FeedItem[],
  blockedTerms: string[] = []
): FeedItem[] {
  const cleanTerms = blockedTerms
    .map((t) => String(t || '').trim().toLowerCase())
    .filter(Boolean);
  if (cleanTerms.length === 0 || items.length === 0) return items;

  return items.filter((item) => {
    const haystack = [
      item.title || '',
      item.description || '',
      item.source_name || '',
      ...(Array.isArray(item.tags) ? item.tags : []),
    ]
      .join(' ')
      .toLowerCase();
    return !cleanTerms.some((term) => haystack.includes(term));
  });
}

/**
 * Predicts whether a Vault card can play inside the in-app iframe modal or opens
 * its official external portal directly (e.g., xHamster blocks embed playback).
 */
export function getVaultPlaybackMode(
  item: Pick<FeedItem, 'url' | 'url_origen' | 'embed_url' | 'source_name'>
): 'in_app' | 'external_portal' {
  const targetUrl = (item.url || item.url_origen || '').toLowerCase();
  const source = (item.source_name || '').toLowerCase();

  if (targetUrl.includes('xhamster.com') || source.includes('xhamster')) {
    return 'external_portal';
  }
  if (item.embed_url && !item.embed_url.toLowerCase().includes('xhamster.com')) {
    return 'in_app';
  }
  if (
    targetUrl.includes('xvideos.com') ||
    targetUrl.includes('redtube.com') ||
    targetUrl.includes('pornhub.com') ||
    targetUrl.includes('youjizz.com')
  ) {
    return 'in_app';
  }
  return 'external_portal';
}
