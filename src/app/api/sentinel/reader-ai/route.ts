import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'genkit';
import { resilientGenerate } from '@/ai/resilient-generate';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';
import { getOrSetServerCache } from '@/lib/sentinel/serverCache';

export const dynamic = 'force-dynamic';

const READER_AI_TTL_MS = 24 * 60 * 60 * 1000;

const SummarizeOutputSchema = z.object({
  headline: z.string().describe('Titular claro y conciso en español.'),
  bullets: z.array(z.string()).describe('Exactamente 3 puntos clave concretos del artículo.'),
  takeaway: z.string().describe('Conclusión práctica en 1 oración.'),
});

const TranslateOutputSchema = z.object({
  translatedTitle: z.string().describe('Título traducido al español natural.'),
  translatedParagraphs: z.array(z.string()).describe('Párrafos traducidos al español manteniendo el orden.'),
});

interface SummaryPayload {
  headline: string;
  bullets: string[];
  takeaway: string;
  aiGenerated: boolean;
}

interface TranslationPayload {
  translatedTitle: string;
  translatedParagraphs: string[];
  aiGenerated: boolean;
  error?: string;
}

function buildExtractiveFallback(title: string, paragraphs: string[]): SummaryPayload {
  const cleanParas = paragraphs
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 20);
  const bullets = cleanParas.slice(0, 3).map((p) =>
    p.length > 180 ? `${p.slice(0, 177).trim()}...` : p
  );
  if (bullets.length === 0) {
    bullets.push(title);
  }
  return {
    headline: title,
    bullets,
    takeaway: 'Resumen extractivo automático basado en los párrafos principales del artículo.',
    aiGenerated: false,
  };
}

export async function POST(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'sentinel-reader-ai',
    maxRequests: 25,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  let body: { mode?: string; title?: string; paragraphs?: unknown; url?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
  }

  const mode = body.mode === 'translate' ? 'translate' : 'summarize';
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 400) : '';
  const url = typeof body.url === 'string' ? body.url.trim().slice(0, 500) : '';
  const paragraphs = Array.isArray(body.paragraphs)
    ? body.paragraphs
        .filter((p): p is string => typeof p === 'string')
        .map((p) => p.trim().slice(0, 2000))
        .filter(Boolean)
        .slice(0, 18)
    : [];

  if (!title && paragraphs.length === 0) {
    return NextResponse.json(
      { error: 'Se requiere título o texto para procesar con IA.' },
      { status: 400 }
    );
  }

  const contentHash = createHash('sha256')
    .update(`${mode}|${url}|${title}|${paragraphs.slice(0, 8).join('\n')}`)
    .digest('hex')
    .slice(0, 32);
  const cacheKey = `reader-ai:v1:${mode}:${contentHash}`;

  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    process.env.GOOGLE_API_KEY;

  if (mode === 'summarize') {
    const cached = await getOrSetServerCache<SummaryPayload>(
      cacheKey,
      READER_AI_TTL_MS,
      async () => {
        const fallback = buildExtractiveFallback(title, paragraphs);
        if (!apiKey) return fallback;

        try {
          const sourceText = `TÍTULO: ${title}\n\nCONTENIDO:\n${paragraphs.slice(0, 12).join('\n\n')}`;
          const res = await Promise.race([
            resilientGenerate({
              tier: 'lite',
              system:
                'Eres el asistente de lectura de Sentinel. Resume artículos en español claro, fiel al texto original y sin inventar información.',
              messages: [
                {
                  role: 'user',
                  content: [
                    {
                      text: `Genera un titular en español, exactamente 3 puntos clave concretos y 1 conclusión breve para este artículo:\n\n${sourceText}`,
                    },
                  ],
                },
              ],
              output: { schema: SummarizeOutputSchema },
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Reader summarize timeout')), 12_000)
            ),
          ]);

          const out = res.output;
          if (!out || !Array.isArray(out.bullets) || out.bullets.length === 0) {
            return fallback;
          }

          return {
            headline: out.headline?.trim() || title,
            bullets: out.bullets.slice(0, 3),
            takeaway: out.takeaway?.trim() || fallback.takeaway,
            aiGenerated: true,
          };
        } catch (err) {
          console.warn('Reader summarize fallback extractivo:', err);
          return fallback;
        }
      },
      {
        persistL2Collection: 'sentinelCache',
        shouldCache: (val) => val.bullets.length > 0,
      }
    );

    return NextResponse.json({ ...cached.value, cached: cached.cached });
  }

  // Translation mode
  if (!apiKey) {
    return NextResponse.json(
      {
        translatedTitle: '',
        translatedParagraphs: [],
        aiGenerated: false,
        error: 'Falta configurar GEMINI_API_KEY para traducir artículos con IA.',
      },
      { status: 503 }
    );
  }

  const cached = await getOrSetServerCache<TranslationPayload>(
    cacheKey,
    READER_AI_TTL_MS,
    async () => {
      try {
        const numbered = paragraphs.map((p, idx) => `[${idx + 1}] ${p}`).join('\n\n');
        const res = await Promise.race([
          resilientGenerate({
            tier: 'lite',
            system:
              'Eres un traductor editorial profesional al español neutro. Traduce fielmente manteniendo números, nombres propios y términos técnicos relevantes.',
            messages: [
              {
                role: 'user',
                content: [
                  {
                    text: `Traduce al español este título y sus ${paragraphs.length} párrafos devolviendo exactamente ${paragraphs.length} elementos en translatedParagraphs:\n\nTÍTULO: ${title}\n\n${numbered}`,
                  },
                ],
              },
            ],
            output: { schema: TranslateOutputSchema },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Reader translate timeout')), 15_000)
          ),
        ]);

        const out = res.output;
        if (!out || !out.translatedTitle) {
          return {
            translatedTitle: '',
            translatedParagraphs: [],
            aiGenerated: false,
            error: 'La IA no pudo completar la traducción en este intento.',
          };
        }

        return {
          translatedTitle: out.translatedTitle.trim(),
          translatedParagraphs: Array.isArray(out.translatedParagraphs)
            ? out.translatedParagraphs
                .filter((p: unknown): p is string => typeof p === 'string')
                .map((p: string) => p.trim())
                .filter(Boolean)
            : [],
          aiGenerated: true,
        };
      } catch (err) {
        console.warn('Reader translation error:', err);
        return {
          translatedTitle: '',
          translatedParagraphs: [],
          aiGenerated: false,
          error: 'No se pudo traducir en este momento. Intenta nuevamente en unos instantes.',
        };
      }
    },
    {
      persistL2Collection: 'sentinelCache',
      shouldCache: (val) => val.aiGenerated,
    }
  );

  if (!cached.value.aiGenerated) {
    return NextResponse.json(cached.value, { status: 502 });
  }

  return NextResponse.json({ ...cached.value, cached: cached.cached });
}
