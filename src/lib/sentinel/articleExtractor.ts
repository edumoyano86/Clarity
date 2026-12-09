/**
 * Sentinel Smart Reader Extractor
 * Fetches allowed target URLs through `/api/proxy` and extracts recipe ingredients,
 * instructions, or multi-paragraph article content via Schema.org JSON-LD first,
 * falling back to cleaned DOM extraction.
 */

import {
  decodeHtmlEntities,
  extractJsonLdFromHtml,
  parseIsoDuration,
} from './articleParsers';
import { fetchWithFirebaseAuth } from './authFetch';

export interface ExtractedArticleDetails {
  title: string;
  image: string;
  ingredients: string[];
  steps: string[];
  time: string;
  servings: string;
  baseServings: number;
  difficulty: string;
  url: string;
  source: string;
  description?: string;
  blockedReason?: string;
  extractorMethod?: 'json-ld' | 'dom' | 'blocked';
}

const LOCAL_PROXY = '/api/proxy?url=';

const BOILERPLATE_TEXT_RE =
  /^(?:acepta(?:r|mos)? (?:las )?cookies|configurar cookies|pol[ií]tica de (?:cookies|privacidad)|suscr[ií]bete|ya tienes cuenta\??|inicia sesi[oó]n|reg[ií]strate|leer m[aá]s:|lee tambi[eé]n:|te puede interesar:|contenido patrocinado|publicidad|todos los derechos reservados|derechos de autor|descarga nuestra app|compartir en)/i;

const BOT_GATE_RE =
  /(?:cf-browser-verification|attention required!\s*\|\s*cloudflare|<title>\s*just a moment\.\.\.\s*<\/title>|enable javascript and cookies to continue|access denied\s*<\/title>)/i;

const CONTAINER_NOISE_SELECTOR =
  'script, style, noscript, svg, iframe, nav, aside, footer, form, button, [role="navigation"], [role="banner"], [class*="cookie"], [id*="cookie"], [class*="newsletter"], [class*="subscribe"], [class*="related"], [class*="recommend"], [class*="comments"], [id*="comments"], [class*="share"], [class*="social"], [class*="promo"]';

function safeHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
}

function collectCleanParagraphsFromContainer(
  root: Element,
  maxParagraphs = 25,
  minLength = 28
): string[] {
  const clone = root.cloneNode(true) as Element;
  clone.querySelectorAll(CONTAINER_NOISE_SELECTOR).forEach((el) => el.remove());

  const seen = new Set<string>();
  const out: string[] = [];
  const blocks = clone.querySelectorAll('p, h2, h3, blockquote, li');

  for (const node of Array.from(blocks)) {
    const text = decodeHtmlEntities(node.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length < minLength || BOILERPLATE_TEXT_RE.test(text)) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= maxParagraphs) break;
  }

  return out;
}

function extractMultiBlockParagraphs(
  doc: Document,
  selector: string,
  maxParagraphs = 25,
  minLength = 25
): string[] {
  const nodes = doc.querySelectorAll(selector);
  if (nodes.length === 0) return [];

  const seen = new Set<string>();
  const out: string[] = [];
  for (const node of Array.from(nodes)) {
    const text = decodeHtmlEntities(node.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length < minLength || BOILERPLATE_TEXT_RE.test(text)) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= maxParagraphs) break;
  }
  return out;
}

export async function extractArticleDetails(
  url: string
): Promise<ExtractedArticleDetails | null> {
  const source = safeHostname(url);
  if (!url || !url.startsWith('http')) {
    return {
      title: '',
      image: '',
      ingredients: [],
      steps: [],
      time: '',
      servings: '',
      baseServings: 4,
      difficulty: '',
      url,
      source,
      blockedReason: 'URL del artículo inválida o no disponible.',
      extractorMethod: 'blocked',
    };
  }

  try {
    const res = await fetchWithFirebaseAuth(`${LOCAL_PROXY}${encodeURIComponent(url)}`);
    if (!res.ok) {
      let proxyError = '';
      try {
        const errPayload = (await res.json()) as { error?: string };
        proxyError = errPayload?.error || '';
      } catch {
        // Response wasn't JSON
      }

      const reason =
        res.status === 401 && /token|sesi[oó]n inv[aá]lida/i.test(proxyError)
          ? 'Inicia sesión en Clarity para usar el lector inteligente.'
          : res.status === 429
            ? 'Alcanzaste el límite temporal de lecturas. Intenta en unos segundos.'
            : res.status === 403
              ? proxyError && proxyError.toLowerCase().includes('allowlist')
                ? 'Este portal no está habilitado para extracción directa en el lector.'
                : 'El sitio de origen bloquea la lectura remota directa (HTTP 403).'
              : res.status === 401
                ? `El sitio restringió temporalmente las solicitudes automáticas (HTTP ${res.status}).`
                : `No se pudo descargar la página completa (HTTP ${res.status}).`;

      return {
        title: '',
        image: '',
        ingredients: [],
        steps: [],
        time: '',
        servings: '',
        baseServings: 4,
        difficulty: '',
        url,
        source,
        blockedReason: reason,
        extractorMethod: 'blocked',
      };
    }

    const html = await res.text();
    const jsonLd = extractJsonLdFromHtml(html);

    if (typeof window === 'undefined') {
      return {
        title: jsonLd.title,
        image: jsonLd.image,
        ingredients: jsonLd.ingredients,
        steps: jsonLd.steps,
        time: jsonLd.time,
        servings: jsonLd.servings,
        baseServings: jsonLd.baseServings || 4,
        difficulty: jsonLd.difficulty,
        description: jsonLd.description,
        url,
        source,
        extractorMethod: jsonLd.steps.length > 0 || jsonLd.ingredients.length > 0 ? 'json-ld' : undefined,
      };
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    let title = jsonLd.title;
    if (!title) {
      title = decodeHtmlEntities(
        doc.querySelector('meta[property="og:title"]')?.getAttribute('content') ||
          doc.querySelector('h1')?.textContent ||
          doc.title ||
          ''
      ).trim();
    }

    let image = jsonLd.image;
    if (!image) {
      image =
        doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
        doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content') ||
        '';
    }

    let ingredients = [...jsonLd.ingredients];
    if (ingredients.length === 0) {
      const ingNodes = doc.querySelectorAll(
        '[itemprop="recipeIngredient"], [data-ingredient], [class*="ingredient"] li, [class*="ingredients"] li, [class*="recipe-ingredients"] li'
      );
      const ingSeen = new Set<string>();
      for (const el of Array.from(ingNodes)) {
        const text = decodeHtmlEntities(el.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();
        if (text.length < 3 || text.length > 180) continue;
        const key = text.toLowerCase();
        if (ingSeen.has(key)) continue;
        ingSeen.add(key);
        ingredients.push(text);
      }

      if (ingredients.length === 0) {
        const lists = doc.querySelectorAll('ul');
        for (const ul of Array.from(lists)) {
          if (ul.closest(CONTAINER_NOISE_SELECTOR)) continue;
          const items = Array.from(ul.querySelectorAll('li'))
            .map((li) => decodeHtmlEntities(li.textContent || '').replace(/\s+/g, ' ').trim())
            .filter((t) => t.length >= 3 && t.length <= 160);
          const hasMeasurements = items.some((t) =>
            /\d+\s*(g|gr|kg|ml|l|cc|taza|cucharad|huev|pizca|oz|cup|unidad|cda|cdta)/i.test(t)
          );
          if (items.length >= 3 && hasMeasurements) {
            ingredients = items;
            break;
          }
        }
      }
    }

    let steps = [...jsonLd.steps];
    let usedDom = false;

    // For recipes or when JSON-LD didn't provide a multi-paragraph body, check DOM body selectors
    if (steps.length === 0 || (jsonLd.type !== 'recipe' && steps.length < 3)) {
      const domCandidates: string[] = [];

      // 1. Recipe steps or split-block articles (e.g. BBC Mundo data-component="text-block")
      const splitBlocks = extractMultiBlockParagraphs(
        doc,
        '[itemprop="recipeInstructions"] p, [itemprop="recipeInstructions"] li, [data-component="text-block"] p',
        25,
        22
      );
      if (splitBlocks.length > domCandidates.length) {
        domCandidates.splice(0, domCandidates.length, ...splitBlocks);
      }

      // 2. Unified editorial containers
      if (domCandidates.length < 2) {
        const containerSelectors = [
          '[itemprop="articleBody"]',
          '[class*="article-body"]',
          '[class*="story-body"]',
          '[class*="post-content"]',
          '[class*="entry-content"]',
          '[class*="nota-body"]',
          '[class*="cuerpo"]',
          'article',
          'main',
          '[role="main"]',
        ];

        for (const selector of containerSelectors) {
          const el = doc.querySelector(selector);
          if (!el) continue;
          const extracted = collectCleanParagraphsFromContainer(el, 25, 28);
          if (extracted.length > domCandidates.length) {
            domCandidates.splice(0, domCandidates.length, ...extracted);
          }
          if (domCandidates.length >= 5) break;
        }
      }

      // 3. Last-resort full body paragraph scan
      if (domCandidates.length === 0 && doc.body) {
        const bodyParagraphs = collectCleanParagraphsFromContainer(doc.body, 20, 45);
        domCandidates.push(...bodyParagraphs);
      }

      if (domCandidates.length > steps.length) {
        steps = domCandidates;
        usedDom = true;
      }
    }

    let time = jsonLd.time;
    if (!time) {
      const timeAttr =
        doc.querySelector('[itemprop="totalTime"], [itemprop="cookTime"]')?.getAttribute('datetime') ||
        doc.querySelector('[itemprop="totalTime"], [itemprop="cookTime"]')?.textContent ||
        '';
      time = parseIsoDuration(timeAttr);
      if (!time) {
        const bodyText = doc.body?.innerText || '';
        const timeMatch = bodyText.match(/(?:tiempo\s*(?:total|de preparaci[oó]n)?|time)\s*:?\s*(\d+\s*(?:min|minutos|h|horas))/i);
        if (timeMatch) time = timeMatch[1];
      }
    }

    let servings = jsonLd.servings;
    let baseServings = jsonLd.baseServings || 4;
    if (!servings) {
      const yieldText =
        doc.querySelector('[itemprop="recipeYield"]')?.textContent?.trim() || '';
      if (yieldText) {
        servings = yieldText;
        const num = yieldText.match(/(\d+)/);
        if (num) baseServings = Math.max(1, Math.min(200, Number.parseInt(num[1], 10)));
      } else {
        const bodyText = doc.body?.innerText || '';
        const match = bodyText.match(/para\s*(\d+)\s*(personas|porciones|unidades|raciones)/i);
        if (match) {
          baseServings = Math.max(1, Math.min(200, Number.parseInt(match[1], 10)));
          servings = `${match[1]} ${match[2]}`;
        }
      }
    }

    let blockedReason: string | undefined;
    if (steps.length === 0 && ingredients.length === 0 && BOT_GATE_RE.test(html)) {
      blockedReason = 'El sitio utiliza verificación anti-bot o paywall que impide la lectura automática.';
    }

    const extractorMethod: ExtractedArticleDetails['extractorMethod'] = blockedReason
      ? 'blocked'
      : usedDom
        ? 'dom'
        : steps.length > 0 || ingredients.length > 0
          ? 'json-ld'
          : undefined;

    return {
      title,
      image,
      ingredients,
      steps,
      time,
      servings,
      baseServings,
      difficulty: jsonLd.difficulty,
      description: jsonLd.description || undefined,
      url,
      source,
      blockedReason,
      extractorMethod,
    };
  } catch (err) {
    console.warn('[Article Extractor Error]:', err);
    return {
      title: '',
      image: '',
      ingredients: [],
      steps: [],
      time: '',
      servings: '',
      baseServings: 4,
      difficulty: '',
      url,
      source,
      blockedReason: 'No se pudo conectar con el servidor de origen.',
      extractorMethod: 'blocked',
    };
  }
}
