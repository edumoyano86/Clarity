import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'genkit';
import { resilientGenerate } from '@/ai/resilient-generate';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';
import { getOrSetServerCache } from '@/lib/sentinel/serverCache';

export const dynamic = 'force-dynamic';

const PASTRY_AI_TTL_MS = 24 * 60 * 60 * 1000;

type DietaryProfile = 'sin_tacc' | 'sin_lactosa' | 'vegano' | 'bajo_azucar';

const PastryAdaptOutputSchema = z.object({
  summary: z.string().describe('Resumen claro de los reemplazos y ajustes clave de técnica/horneado.'),
  adaptedIngredients: z.array(z.string()).describe('Lista completa de ingredientes ya adaptada manteniendo cantidades coherentes.'),
  bakingTips: z.array(z.string()).describe('Entre 2 y 3 consejos prácticos de horneado o textura para esta adaptación.'),
});

interface PastryAdaptPayload {
  summary: string;
  adaptedIngredients: string[];
  bakingTips: string[];
  aiGenerated: boolean;
}

const DETERMINISTIC_SUBSTITUTES: Array<{ match: RegExp; replace: string; tip: string }> = [
  {
    match: /\b(?:manteca|mantequilla)\b/i,
    replace: 'igual peso de aceite neutro (80%) o margarina vegetal 1:1',
    tip: 'Si usas aceite líquido en lugar de manteca, reduce un 15% el peso respecto de la manteca.',
  },
  {
    match: /\b(?:crema de leche|nata)\b/i,
    replace: 'leche evaporada o crema vegetal batible / leche + 25% manteca derretida',
    tip: 'Enfría el bowl 15 minutos antes de batir si usas crema vegetal.',
  },
  {
    match: /\bhuevo(?:s)?\b/i,
    replace: '1 huevo = 1 cda lino molido + 3 cdas agua (reposar 10 min) o 60g puré de manzana',
    tip: 'Para bizcochuelos aireados con sustituto de huevo, agrega ½ cdta extra de polvo de hornear.',
  },
  {
    match: /\bharina 0000?\b|\bharina de trigo\b/i,
    replace: 'premezcla sin TACC (40% almidón maíz, 30% harina arroz, 30% fécula mandioca + 1 cdta goma xántica)',
    tip: 'Hidrata la masa sin TACC 15 minutos antes de hornear para evitar textura arenosa.',
  },
  {
    match: /\bazúcar\b/i,
    replace: 'eritritol o xilitol (1:1) o sucralosa en polvo (ajustar peso según envase)',
    tip: 'El azúcar aporta humedad y dorado; vigila el horno 5 minutos antes si usas edulcorantes.',
  },
  {
    match: /\bleche\b/i,
    replace: 'bebida vegetal (almendras, soja o avena sin azúcar) 1:1',
    tip: 'La bebida de soja aporta mejor emulsión en cremas pasteleras y ganaches.',
  },
];

function buildDeterministicFallback(
  mode: 'substitute' | 'dietary',
  ingredients: string[],
  missingIngredient: string,
  dietaryProfile: DietaryProfile
): PastryAdaptPayload {
  if (mode === 'substitute' && missingIngredient) {
    const matchedRule = DETERMINISTIC_SUBSTITUTES.find((r) => r.match.test(missingIngredient));
    const adaptedIngredients = ingredients.map((line) =>
      line.toLowerCase().includes(missingIngredient.toLowerCase())
        ? `${line} → [Reemplazo sugerido: ${matchedRule?.replace || 'consultar proporción 1:1 equivalente'}]`
        : line
    );
    return {
      summary: matchedRule
        ? `Reemplazo sugerido para "${missingIngredient}": ${matchedRule.replace}.`
        : `Sugerencia base para sustituir "${missingIngredient}" manteniendo hidratación y estructura.`,
      adaptedIngredients,
      bakingTips: [
        matchedRule?.tip || 'Ajusta líquidos de a cucharadas para conservar la densidad original de la masa.',
        'Controla la cocción con palillo 5 minutos antes del tiempo indicado.',
      ],
      aiGenerated: false,
    };
  }

  const profileLabels: Record<DietaryProfile, string> = {
    sin_tacc: 'Versión Sin TACC (libre de gluten)',
    sin_lactosa: 'Versión Sin Lactosa',
    vegano: 'Versión 100% Vegana',
    bajo_azucar: 'Versión Reducida en Azúcar',
  };

  const adaptedIngredients = ingredients.map((line) => {
    if (dietaryProfile === 'sin_tacc' && /harina|avena|sémola/i.test(line)) {
      return `${line} → Premezcla sin TACC equivalente`;
    }
    if (dietaryProfile === 'sin_lactosa' && /leche|crema|nata|manteca|mantequilla|queso/i.test(line)) {
      return `${line} → Equivalente deslactosado o vegetal`;
    }
    if (dietaryProfile === 'vegano') {
      if (/huevo/i.test(line)) return `${line} → Huevo de lino (1 cda + 3 cdas agua c/u) o aquafaba`;
      if (/leche|crema|manteca|mantequilla|miel/i.test(line)) {
        return `${line} → Alternativa 100% vegetal`;
      }
    }
    if (dietaryProfile === 'bajo_azucar' && /azúcar|azucar|miel|glucosa/i.test(line)) {
      return `${line} → Eritritol / alulosa o reducción del 40%`;
    }
    return line;
  });

  return {
    summary: `Adaptación automática a ${profileLabels[dietaryProfile]}.`,
    adaptedIngredients,
    bakingTips: [
      'Verifica que polvo de hornear, esencias y chocolates estén certificados según tu perfil.',
      'Revisa el horneado unos minutos antes al variar grasas o harinas.',
    ],
    aiGenerated: false,
  };
}

export async function POST(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'sentinel-pastry-ai',
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  let body: {
    mode?: string;
    title?: string;
    ingredients?: unknown;
    missingIngredient?: string;
    dietaryProfile?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
  }

  const mode: 'substitute' | 'dietary' = body.mode === 'substitute' ? 'substitute' : 'dietary';
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 300) : 'Receta';
  const missingIngredient =
    typeof body.missingIngredient === 'string' ? body.missingIngredient.trim().slice(0, 120) : '';
  const dietaryProfile = (['sin_tacc', 'sin_lactosa', 'vegano', 'bajo_azucar'].includes(
    body.dietaryProfile || ''
  )
    ? body.dietaryProfile
    : 'sin_tacc') as DietaryProfile;

  const ingredients = Array.isArray(body.ingredients)
    ? body.ingredients
        .filter((i): i is string => typeof i === 'string')
        .map((i) => i.trim().slice(0, 300))
        .filter(Boolean)
        .slice(0, 40)
    : [];

  if (ingredients.length === 0) {
    return NextResponse.json({ error: 'Se requiere la lista de ingredientes para adaptar.' }, { status: 400 });
  }

  const hash = createHash('sha256')
    .update(`${mode}|${dietaryProfile}|${missingIngredient}|${title}|${ingredients.join('|')}`)
    .digest('hex')
    .slice(0, 32);
  const cacheKey = `pastry-ai:v1:${hash}`;

  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    process.env.GOOGLE_API_KEY;

  const cached = await getOrSetServerCache<PastryAdaptPayload>(
    cacheKey,
    PASTRY_AI_TTL_MS,
    async () => {
      const fallback = buildDeterministicFallback(mode, ingredients, missingIngredient, dietaryProfile);
      if (!apiKey) return fallback;

      const profileInstructions: Record<DietaryProfile, string> = {
        sin_tacc: 'versión SIN TACC / libre de gluten (reemplazar harina de trigo y derivados manteniendo proporción de hidratación y goma xántica si aplica)',
        sin_lactosa: 'versión SIN LACTOSA (leches, cremas, quesos y mantecas vegetales o deslactosados)',
        vegano: 'versión 100% VEGANA (sin huevo, lácteos ni miel; usar aquafaba/lino, grasas vegetales y leches vegetales)',
        bajo_azucar: 'versión REDUCIDA EN AZÚCAR manteniendo estructura y humedad de pastelería',
      };

      const taskPrompt =
        mode === 'substitute'
          ? `El usuario NO tiene "${missingIngredient}". Reemplázalo químicamente en la receta "${title}" conservando textura y peso equivalente.`
          : `Convierte la receta "${title}" a ${profileInstructions[dietaryProfile]}.`;

      try {
        const res = await Promise.race([
          resilientGenerate({
            system:
              'Eres un maestro pastelero experto en química culinaria. Adapta fórmulas de pastelería en español con gramos/cantidades exactas y sin relleno.',
            messages: [
              {
                role: 'user',
                content: [
                  {
                    text: `${taskPrompt}\n\nINGREDIENTES ACTUALES:\n${ingredients.map((i) => `- ${i}`).join('\n')}`,
                  },
                ],
              },
            ],
            output: { schema: PastryAdaptOutputSchema },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Pastry AI timeout')), 14_000)
          ),
        ]);

        const out = res.output;
        if (!out || !Array.isArray(out.adaptedIngredients) || out.adaptedIngredients.length === 0) {
          return fallback;
        }
        return {
          summary: out.summary?.trim() || fallback.summary,
          adaptedIngredients: out.adaptedIngredients
            .filter((i: unknown): i is string => typeof i === 'string')
            .map((i: string) => i.trim())
            .filter(Boolean),
          bakingTips: Array.isArray(out.bakingTips)
            ? out.bakingTips.filter((t: unknown): t is string => typeof t === 'string').slice(0, 3)
            : fallback.bakingTips,
          aiGenerated: true,
        };
      } catch (err) {
        console.warn('Pastry AI fallback determinístico:', err);
        return fallback;
      }
    },
    {
      persistL2Collection: 'sentinelCache',
      shouldCache: (val) => val.adaptedIngredients.length > 0,
    }
  );

  return NextResponse.json({ ...cached.value, cached: cached.cached });
}
