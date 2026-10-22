import { ai } from '@/ai/genkit';

const RESILIENT_MODELS = [
  'googleai/gemini-3.5-flash',
  'googleai/gemini-3.5-flash-lite',
  'googleai/gemini-3.1-flash-lite',
  'googleai/gemini-3-flash-preview',
];

/**
 * Invoca la IA con reintentos y tolerancia a fallos automática entre modelos.
 * Si un modelo de Google experimenta alta demanda momentánea (HTTP 503 o 429),
 * conmuta instantáneamente al siguiente modelo disponible de forma transparente.
 */
export async function resilientGenerate<O = any, CustomOptions = any>(
  params: Parameters<typeof ai.generate>[0]
) {
  let lastError: any = null;

  for (const model of RESILIENT_MODELS) {
    // Intentar hasta 2 veces por cada modelo antes de saltar al siguiente
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await ai.generate({
          ...params,
          model,
        });
      } catch (err: any) {
        lastError = err;
        const msg = err?.message || '';
        const isTransient =
          msg.includes('503') ||
          msg.includes('high demand') ||
          msg.includes('Service Unavailable') ||
          msg.includes('RESOURCE_EXHAUSTED');

        if (isTransient) {
          console.warn(
            `[Clarity AI] Modelo ${model} (intento ${attempt}/2) con alta demanda temporal (503). Reintentando...`
          );
          await new Promise((resolve) => setTimeout(resolve, attempt * 600));
          continue;
        }

        // Si no es un error temporal de demanda, no seguir intentando
        throw err;
      }
    }
  }

  const lastMsg = lastError?.message || '';
  if (
    lastMsg.includes('503') ||
    lastMsg.includes('high demand') ||
    lastMsg.includes('Service Unavailable')
  ) {
    throw new Error(
      'Los servidores de Google AI están experimentando un pico momentáneo de alta demanda (Error 503). Por favor, reintenta en unos instantes.'
    );
  }

  throw lastError;
}

