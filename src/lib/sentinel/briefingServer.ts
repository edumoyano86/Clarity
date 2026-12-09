import { z } from 'genkit';
import { resilientGenerate } from '@/ai/resilient-generate';
import {
  fetchNewsFeedServer,
  fetchPastryServer,
  fetchSportsFeedServer,
} from './feedServer';
import type { FeedItem } from './types';

export type MorningBriefingSlot = 'news' | 'pastry' | 'sports';

export interface MorningBriefingCard {
  slot: MorningBriefingSlot;
  badge: string;
  meta: string;
  title: string;
  summary: string;
  categoryTarget: string;
  item?: FeedItem;
}

export interface MorningBriefingPayload {
  dateKey: string;
  headline: string;
  aiGenerated: boolean;
  cards: MorningBriefingCard[];
}

const BriefingAiSchema = z.object({
  headline: z.string().describe('Titular breve del resumen del día en español (máximo 90 caracteres).'),
  newsSummary: z.string().optional().describe('Resumen claro en 1 frase de la noticia destacada.'),
  pastrySummary: z.string().optional().describe('Resumen tentador en 1 frase de la receta destacada.'),
  sportsSummary: z.string().optional().describe('Resumen claro en 1 frase de la nota deportiva.'),
});

export function getArgentinaDateKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function summarizeFeedItem(item: FeedItem, fallbackText: string): string {
  const raw = (item.description || item.content_paragraphs?.[0] || '').replace(/\s+/g, ' ').trim();
  if (!raw) return fallbackText;
  if (raw.length <= 145) return raw;
  return `${raw.slice(0, 142).trim()}...`;
}

/**
 * Builds a deterministic, real-feed Morning Briefing without requiring AI.
 * Used both directly as fallback and as grounded input before AI summarization.
 */
export function buildFallbackMorningBriefing({
  dateKey,
  newsItems,
  pastryItems,
  sportsItems,
}: {
  dateKey: string;
  newsItems: FeedItem[];
  pastryItems: FeedItem[];
  sportsItems: FeedItem[];
}): MorningBriefingPayload {
  const cards: MorningBriefingCard[] = [];

  const topNews = newsItems.find((i) => i?.title && i?.url);
  if (topNews) {
    cards.push({
      slot: 'news',
      badge: '💻 TENDENCIA DIGITAL',
      meta: topNews.source_name || 'Noticias',
      title: topNews.title,
      summary: summarizeFeedItem(
        topNews,
        `Lectura destacada del día en ${topNews.source_name || 'Noticias'}.`
      ),
      categoryTarget: 'Noticias',
      item: topNews,
    });
  }

  const getNumericRating = (val: string | number | undefined): number => {
    const parsed = typeof val === 'number' ? val : Number(val);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const topPastry =
    pastryItems.find((i) => i?.title && i?.url && getNumericRating(i.rating) >= 4.5) ||
    pastryItems.find((i) => i?.title && i?.url);
  if (topPastry) {
    const pastryRating = getNumericRating(topPastry.rating);
    cards.push({
      slot: 'pastry',
      badge: '🧁 RECETA DEL DÍA',
      meta:
        pastryRating > 0
          ? `⭐ ${pastryRating.toFixed(1)} • ${topPastry.source_name || 'Pastelería'}`
          : topPastry.source_name || 'Pastelería',
      title: topPastry.title,
      summary: summarizeFeedItem(
        topPastry,
        'Ingredientes escalables y modo lectura paso a paso in-app.'
      ),
      categoryTarget: 'Laboratorio (Pastelería)',
      item: topPastry,
    });
  }

  const topSports = sportsItems.find((i) => i?.title && i?.url);
  if (topSports) {
    cards.push({
      slot: 'sports',
      badge: '🚵 RADAR DEPORTIVO',
      meta: topSports.source_name || 'Deportes',
      title: topSports.title,
      summary: summarizeFeedItem(
        topSports,
        `Cobertura actualizada en ${topSports.source_name || 'Deportes'}.`
      ),
      categoryTarget: 'Deportes',
      item: topSports,
    });
  }

  return {
    dateKey,
    headline: 'Lo imprescindible del día: Tecnología, Repostería y Deportes',
    aiGenerated: false,
    cards,
  };
}

export async function buildDailyMorningBriefingServer(
  signal?: AbortSignal
): Promise<MorningBriefingPayload> {
  const dateKey = getArgentinaDateKey();

  const [newsRes, pastryRes, sportsRes] = await Promise.all([
    fetchNewsFeedServer(
      { country: 'mundial', topic: 'general', sort: 'interesting', language: 'es' },
      signal
    ).catch(() => ({ items: [] as FeedItem[] })),
    fetchPastryServer({ searchTerm: '', mode: 'name' }, signal).catch(() => ({
      items: [] as FeedItem[],
    })),
    fetchSportsFeedServer({ discipline: 'mtb', language: 'es' }, signal).catch(() => ({
      items: [] as FeedItem[],
    })),
  ]);

  const base = buildFallbackMorningBriefing({
    dateKey,
    newsItems: newsRes.items || [],
    pastryItems: pastryRes.items || [],
    sportsItems: sportsRes.items || [],
  });

  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    process.env.GOOGLE_API_KEY;

  if (!apiKey || base.cards.length === 0) {
    return base;
  }

  try {
    const contextLines = base.cards
      .map((c) => `- [${c.slot}] (${c.meta}) "${c.title}": ${c.summary}`)
      .join('\n');

    const aiPromise = resilientGenerate({
      system:
        'Eres el editor matutino de Sentinel. Redacta resúmenes fieles, breves y atractivos en español rioplatense neutro basándote exclusivamente en los ítems reales entregados. No inventes datos.',
      messages: [
        {
          role: 'user',
          content: [
            {
              text: `Resume este briefing del día (${dateKey}) con un titular general corto y un resumen de 1 oración por cada bloque:\n${contextLines}`,
            },
          ],
        },
      ],
      output: { schema: BriefingAiSchema },
    });

    const aiResult = await Promise.race([
      aiPromise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Briefing AI timeout')), 12_000)
      ),
    ]);

    const parsed = aiResult.output;
    if (!parsed) {
      return base;
    }

    return {
      dateKey,
      headline: parsed.headline?.trim() || base.headline,
      aiGenerated: true,
      cards: base.cards.map((card) => {
        if (card.slot === 'news' && parsed.newsSummary?.trim()) {
          return { ...card, summary: parsed.newsSummary.trim() };
        }
        if (card.slot === 'pastry' && parsed.pastrySummary?.trim()) {
          return { ...card, summary: parsed.pastrySummary.trim() };
        }
        if (card.slot === 'sports' && parsed.sportsSummary?.trim()) {
          return { ...card, summary: parsed.sportsSummary.trim() };
        }
        return card;
      }),
    };
  } catch (err) {
    console.warn('Morning Briefing AI fallback a feeds reales:', err);
    return base;
  }
}
