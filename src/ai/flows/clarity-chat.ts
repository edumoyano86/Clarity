'use server';

import { ai } from '@/ai/genkit';
import { resilientGenerate } from '@/ai/resilient-generate';
import { z } from 'genkit';

const MessageSchema = z.object({
  role: z.enum(['user', 'model']),
  content: z.string(),
});

const FinancialContextSchema = z.object({
  balance: z.number().optional(),
  totalIngresos: z.number().optional(),
  totalGastos: z.number().optional(),
  cuentasPendientes: z.number().optional(),
  topCategorias: z.array(z.string()).optional(),
  savingsGoals: z.array(z.string()).optional(),
}).optional();

const ClarityChatInputSchema = z.object({
  messages: z.array(MessageSchema),
  context: FinancialContextSchema,
});

export type ClarityChatInput = z.infer<typeof ClarityChatInputSchema>;

export async function askClarityCopilot(input: ClarityChatInput): Promise<string> {
  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    process.env.GOOGLE_API_KEY;

  if (!apiKey) {
    return (
      '⚠️ **Clarity Copilot no está configurado aún:**\n\n' +
      'Falta agregar la variable `GEMINI_API_KEY` en el archivo `.env.local`.\n\n' +
      '1. Ve a [Google AI Studio](https://aistudio.google.com/app/apikey) y crea una clave gratuita.\n' +
      '2. Agrégala en `.env.local`:\n' +
      '```env\n' +
      'GEMINI_API_KEY=tu_clave_aqui\n' +
      '```\n' +
      '3. Reinicia el servidor (`npm run dev`) para que tome los cambios.'
    );
  }

  try {
    const { messages, context } = input;

    const contextPrompt = context
      ? `
CONTEXTO FINANCIERO DEL USUARIO:
- Balance Disponible: $${context.balance ?? 0} ARS
- Ingresos del período: $${context.totalIngresos ?? 0} ARS
- Gastos del período: $${context.totalGastos ?? 0} ARS
- Deudas pendientes por pagar: $${context.cuentasPendientes ?? 0} ARS
- Categorías con mayor gasto: ${context.topCategorias?.join(', ') || 'Sin datos suficientes'}
- Metas de ahorro activas: ${context.savingsGoals?.join(', ') || 'Sin metas activas'}
`
      : '';

    const systemInstruction = `
Eres Clarity AI, un asesor financiero personal experto, empático, altamente analítico y pragmático.
Tu misión es guiar al usuario para que alcance claridad financiera absoluta, elimine deudas, controle sus impulsos de consumo y aumente su patrimonio.

DIRECTRICES CLAVE:
1. Responde siempre en español, con un tono cercano pero profesional.
2. Utiliza números concretos y formatea montos en moneda legible (ej: $150.000).
3. Si el usuario pregunta si puede gastar en algo, analiza su balance, gastos fijos y deudas antes de dar una recomendación clara ("Sí, puedes", "Es prudente esperar" o "Te sugiero postergarlo").
4. Fomenta principios de la regla 50/30/20 (50% Necesidades, 30% Deseos, 20% Ahorro).
5. Sé directo, conciso y estructurado (usa viñetas o negritas). Evita respuestas largas e impersonales.

${contextPrompt}
`;

    const formattedMessages = messages.map((m) => ({
      role: m.role,
      content: [{ text: m.content }],
    }));

    const response = await resilientGenerate({
      system: systemInstruction,
      messages: formattedMessages,
    });

    return response.text || 'No pude procesar tu consulta en este momento.';
  } catch (error: any) {
    console.error('Error en Clarity Copilot:', error);
    const msg = error?.message || '';
    if (msg.includes('402') || msg.includes('prepayment credits') || msg.includes('Payment Required')) {
      return '⚠️ **Créditos agotados (Error 402):** El proyecto de Google al que pertenece tu clave tiene los créditos prepagos en $0. Para solucionarlo gratis, crea una clave en un proyecto nuevo en [Google AI Studio](https://aistudio.google.com/app/apikey).';
    }
    if (msg.includes('403') || msg.includes('has not been used') || msg.includes('disabled')) {
      return '⚠️ **API no habilitada (Error 403):** La API de Gemini no está habilitada en este proyecto de Google Cloud.';
    }
    if (msg.includes('API key') || msg.includes('GEMINI_API_KEY') || msg.includes('FAILED_PRECONDITION')) {
      return '⚠️ La clave `GEMINI_API_KEY` configurada en `.env.local` no es válida o no tiene permisos. Por favor revísala en Google AI Studio.';
    }
    return 'Ocurrió un error al consultar con el asistente de IA. Por favor, intenta de nuevo en unos instantes.';
  }
}

