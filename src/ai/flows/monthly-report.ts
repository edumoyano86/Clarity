'use server';

import { resilientGenerate } from '@/ai/resilient-generate';
import {
  classifyAiError,
  computeAiCacheFingerprint,
  getCachedAiResult,
  setCachedAiResult,
} from '@/lib/ai-governance';
import { z } from 'genkit';

const MonthlyReportInputSchema = z.object({
  monthName: z.string(),
  totalIngresos: z.number(),
  totalGastos: z.number(),
  savingsAmount: z.number(),
  savingsRate: z.number(),
  needsAmount: z.number(),
  wantsAmount: z.number(),
  topCategories: z.array(z.object({ name: z.string(), amount: z.number() })),
  forceRefresh: z.boolean().optional(),
});

export type MonthlyReportInput = z.infer<typeof MonthlyReportInputSchema>;

const MonthlyReportOutputSchema = z.object({
  executiveSummary: z.string().describe('Resumen ejecutivo de 2 párrafos analizando el mes financiero.'),
  keyWins: z.array(z.string()).describe('Lista de 2 a 3 logros financieros destacados del período.'),
  criticalRecommendation: z.string().describe('La recomendación más importante para el próximo mes.'),
});

export type MonthlyReportOutput = z.infer<typeof MonthlyReportOutputSchema> & {
  cached?: boolean;
  quotaWarning?: string;
  fingerprint?: string;
};

export async function generateMonthlyExecutiveReport(
  input: MonthlyReportInput
): Promise<MonthlyReportOutput> {
  const { forceRefresh, ...metricPayload } = input;
  const fingerprint = computeAiCacheFingerprint('monthly-report', metricPayload);

  if (!forceRefresh) {
    const cached = getCachedAiResult<MonthlyReportOutput>(fingerprint);
    if (cached) {
      return { ...cached, cached: true, fingerprint };
    }
  }

  try {
    const prompt = `
Eres el Director Financiero Personal de Clarity. 
Tu tarea es redactar un informe ejecutivo mensual para el usuario correspondiente al período: ${input.monthName}.

DATOS DEL PERÍODO:
- Ingresos Totales: $${input.totalIngresos.toLocaleString('es-AR')} ARS
- Gastos Totales: $${input.totalGastos.toLocaleString('es-AR')} ARS
- Ahorro Neto Logrado: $${input.savingsAmount.toLocaleString('es-AR')} ARS (Tasa de ahorro: ${input.savingsRate.toFixed(1)}%)
- Gastos en Necesidades (50% ideal): $${input.needsAmount.toLocaleString('es-AR')} ARS
- Gastos en Deseos (30% ideal): $${input.wantsAmount.toLocaleString('es-AR')} ARS
- Principales Categorías de Gasto: ${input.topCategories.map((c) => `${c.name}: $${c.amount.toLocaleString('es-AR')}`).join(', ')}

DIRECTRICES:
1. Resumen ejecutivo: En 2 párrafos concisos, profesionales y empáticos, evalúa si el usuario mantuvo una salud financiera sólida, qué hábitos destacaron y dónde hubo desvíos.
2. Logros: Menciona 2 o 3 victorias concretas (ej: control de compras por impulso, alta tasa de ahorro, o disciplina en gastos fijos).
3. Recomendación: Da una acción táctica precisa para el mes que inicia.
`;

    const res = await resilientGenerate({
      tier: 'standard',
      system: prompt,
      messages: [{ role: 'user', content: [{ text: 'Genera el informe ejecutivo en español.' }] }],
      output: { schema: MonthlyReportOutputSchema },
    });

    if (res.output) {
      const result: MonthlyReportOutput = {
        ...res.output,
        cached: false,
        fingerprint,
      };
      setCachedAiResult(fingerprint, result, 6 * 60 * 60 * 1000);
      return result;
    }

    return {
      executiveSummary:
        'Tu balance financiero del mes demuestra consistencia en el control de gastos. Mantener el registro activo es el primer paso hacia la libertad financiera.',
      keyWins: ['Control de gastos operativos', 'Seguimiento sistemático en Clarity'],
      criticalRecommendation:
        'Monitorea tus gastos discrecionales para maximizar tu capacidad de ahorro en el próximo ciclo.',
      cached: false,
      fingerprint,
    };
  } catch (err: unknown) {
    console.error('Error al generar informe ejecutivo con IA:', err);
    const classified = classifyAiError(err);
    return {
      executiveSummary:
        'Durante este período mantuviste tus registros financieros al día. Cumplir con la regla 50/30/20 y sostener un fondo de emergencia continúan siendo tus prioridades clave.',
      keyWins: ['Registro ordenado de transacciones', 'Mayor claridad patrimonial'],
      criticalRecommendation:
        'Continúa destinando al menos el 20% de tus ingresos netos a tus metas de ahorro.',
      cached: false,
      fingerprint,
      quotaWarning: classified.isQuotaWarning ? classified.userMessage : undefined,
    };
  }
}
