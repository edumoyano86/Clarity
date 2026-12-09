import { NextRequest, NextResponse } from 'next/server';
import { z } from 'genkit';
import { resilientGenerate } from '@/ai/resilient-generate';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';
import type { NativeCurrency } from '@/lib/definitions';

export const dynamic = 'force-dynamic';

const VoiceParseOutputSchema = z.object({
  amount: z.number().nullable().describe('Monto numérico mencionado, o null si no se mencionó.'),
  description: z.string().describe('Descripción corta y clara del gasto o ingreso.'),
  currency: z.enum(['ARS', 'USD', 'EUR', 'USDT']).describe('Moneda detectada.'),
  type: z.enum(['gasto', 'ingreso']).describe('Tipo de movimiento.'),
  suggestedCategoryName: z.string().optional().describe('Nombre de la categoría más adecuada de la lista.'),
  dateIso: z.string().optional().describe('Fecha YYYY-MM-DD si mencionó ayer/hoy/una fecha; omitir si es hoy.'),
});

export interface VoiceParsedTransaction {
  amount: number | null;
  description: string;
  currency: NativeCurrency;
  type: 'gasto' | 'ingreso';
  suggestedCategoryName?: string;
  dateIso?: string;
  usedFallback?: boolean;
}

function deterministicVoiceFallback(
  transcript: string,
  categories: string[],
  defaultTab: 'gasto' | 'ingreso'
): VoiceParsedTransaction {
  const clean = transcript.replace(/\s+/g, ' ').trim();
  const lower = clean.toLowerCase();

  let currency: NativeCurrency = 'ARS';
  if (/\b(usdt|tether)\b/i.test(lower)) currency = 'USDT';
  else if (/\b(usd|d[oó]lar(?:es)?|u\$s|verdes?)\b/i.test(lower)) currency = 'USD';
  else if (/\b(eur|euros?)\b/i.test(lower)) currency = 'EUR';

  const type: 'gasto' | 'ingreso' = /\b(cobr[eé]|ingres[eé]|sueldo|venta|me pagaron|recib[ií])\b/i.test(lower)
    ? 'ingreso'
    : defaultTab;

  // Detect amounts such as "15.500", "15500", "25,50", "12 mil"
  let amount: number | null = null;
  const milMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*mil\b/i);
  if (milMatch) {
    const base = parseFloat(milMatch[1].replace(',', '.'));
    if (Number.isFinite(base) && base > 0) amount = Math.round(base * 1000);
  } else {
    const numMatch = clean.match(/\$?\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
    if (numMatch) {
      let rawNum = numMatch[1];
      if (rawNum.includes('.') && rawNum.includes(',')) {
        rawNum = rawNum.replace(/\./g, '').replace(',', '.');
      } else if (/^\d{1,3}(?:\.\d{3})+$/.test(rawNum)) {
        rawNum = rawNum.replace(/\./g, '');
      } else {
        rawNum = rawNum.replace(',', '.');
      }
      const parsed = parseFloat(rawNum);
      if (Number.isFinite(parsed) && parsed > 0) amount = parsed;
    }
  }

  let suggestedCategoryName: string | undefined;
  for (const cat of categories) {
    if (lower.includes(cat.toLowerCase())) {
      suggestedCategoryName = cat;
      break;
    }
  }
  if (!suggestedCategoryName && categories.length > 0) {
    if (/\b(super|supermercado|verduler|carne|almac[eé]n|comida|cena|almuerzo|caf[eé]|cafeteria)\b/i.test(lower)) {
      suggestedCategoryName = categories.find((c) => /aliment|super|comida|mercado/i.test(c)) || categories[0];
    } else if (/\b(uber|cabify|nafta|subte|colectivo|combustible|taxi|peaje)\b/i.test(lower)) {
      suggestedCategoryName = categories.find((c) => /transporte|auto|movilidad|viaje/i.test(c));
    } else if (/\b(farmacia|m[eé]dico|remedio|salud|obra social)\b/i.test(lower)) {
      suggestedCategoryName = categories.find((c) => /salud|farmacia/i.test(c));
    }
  }

  let dateIso: string | undefined;
  if (/\bayer\b/i.test(lower)) {
    const d = new Date(Date.now() - 24 * 60 * 60 * 1000);
    dateIso = d.toISOString().slice(0, 10);
  }

  const description = clean
    .replace(/\$?\s*\d{1,3}(?:\.\d{3})*(?:[.,]\d{1,2})?\s*(?:mil|pesos|ars|usd|dolares|dólares|euros|eur|usdt)?/gi, '')
    .replace(/\b(gast[eé]|pagu[eé]|cobr[eé]|ayer|hoy|en|de|por|con)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    amount,
    description: description ? description.charAt(0).toUpperCase() + description.slice(1) : clean.slice(0, 80),
    currency,
    type,
    suggestedCategoryName,
    dateIso,
    usedFallback: true,
  };
}

export async function POST(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'voice-parse',
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  let body: { transcript?: unknown; categories?: unknown; activeTab?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
  }

  const transcript = typeof body.transcript === 'string' ? body.transcript.trim().slice(0, 400) : '';
  if (!transcript) {
    return NextResponse.json({ error: 'Se requiere texto dictado.' }, { status: 400 });
  }

  const categories = Array.isArray(body.categories)
    ? body.categories.filter((c): c is string => typeof c === 'string').slice(0, 30)
    : [];
  const defaultTab: 'gasto' | 'ingreso' = body.activeTab === 'ingreso' ? 'ingreso' : 'gasto';

  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    process.env.GOOGLE_API_KEY;

  if (!apiKey) {
    return NextResponse.json(deterministicVoiceFallback(transcript, categories, defaultTab), {
      status: 200,
      headers: { ...auth.rateLimitHeaders, 'Cache-Control': 'no-store' },
    });
  }

  try {
    const todayIso = new Date().toISOString().slice(0, 10);
    const aiRes = await resilientGenerate({
      tier: 'lite',
      system:
        `Eres un parser de dictado por voz para finanzas personales en español (Argentina). ` +
        `Fecha actual de referencia: ${todayIso}. ` +
        `Categorías disponibles del usuario: ${categories.join(', ') || 'General'}. ` +
        `Extrae monto numérico, moneda (ARS por defecto salvo mención explícita de USD/dólares/EUR/USDT), descripción limpia (sin la palabra "gasté" ni el monto), tipo (${defaultTab} por defecto) y categoría sugerida.`,
      messages: [
        {
          role: 'user',
          content: [{ text: `Dictado del usuario: "${transcript}"` }],
        },
      ],
      output: { schema: VoiceParseOutputSchema },
    });

    if (aiRes.output) {
      return NextResponse.json(
        {
          amount: aiRes.output.amount,
          description: aiRes.output.description || transcript,
          currency: aiRes.output.currency || 'ARS',
          type: aiRes.output.type || defaultTab,
          suggestedCategoryName: aiRes.output.suggestedCategoryName,
          dateIso: aiRes.output.dateIso,
          usedFallback: false,
        } satisfies VoiceParsedTransaction,
        {
          status: 200,
          headers: { ...auth.rateLimitHeaders, 'Cache-Control': 'no-store' },
        }
      );
    }
  } catch (err) {
    console.warn('[voice-parse] Fallback determinístico tras error IA:', err);
  }

  return NextResponse.json(deterministicVoiceFallback(transcript, categories, defaultTab), {
    status: 200,
    headers: { ...auth.rateLimitHeaders, 'Cache-Control': 'no-store' },
  });
}
