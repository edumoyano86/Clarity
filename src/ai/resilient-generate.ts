import { ai } from '@/ai/genkit';
import {
  type AIModelTier,
  classifyAiError,
  getModelsForTier,
} from '@/lib/ai-governance';

export type ResilientGenerateParams = Parameters<typeof ai.generate>[0] & {
  tier?: AIModelTier;
};

/**
 * Invoca la IA con reintentos, enrutamiento por complejidad (`lite` vs `standard`)
 * y tolerancia a fallos automática entre modelos.
 */
export async function resilientGenerate<O = any, CustomOptions = any>(
  params: ResilientGenerateParams
) {
  const { tier = 'standard', ...generateParams } = params;
  const models = getModelsForTier(tier);
  let lastError: unknown = null;

  for (const model of models) {
    // Intentar hasta 2 veces por cada modelo ante picos temporales antes de saltar al siguiente
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await ai.generate({
          ...generateParams,
          model,
        });
      } catch (err: unknown) {
        lastError = err;
        const classified = classifyAiError(err);

        // No quemar cuota reintentando ante 402 o errores no transitorios
        if (classified.code === 'quota_402' || !classified.retryable) {
          throw err;
        }

        console.warn(
          `[Clarity AI:${tier}] Modelo ${model} (intento ${attempt}/2) falló (${classified.code}). Reintentando...`
        );
        await new Promise((resolve) => setTimeout(resolve, attempt * 600));
      }
    }
  }

  const classified = classifyAiError(lastError);
  if (classified.code === 'quota_402' || classified.code === 'rate_limit_429' || classified.code === 'transient_503') {
    throw new Error(classified.userMessage);
  }

  throw lastError;
}
