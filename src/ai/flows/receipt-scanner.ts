'use server';

import { ai } from '@/ai/genkit';
import { resilientGenerate } from '@/ai/resilient-generate';
import { z } from 'genkit';

const ReceiptScanInputSchema = z.object({
  imageBase64: z.string().describe('Data URL base64 de la imagen del ticket o factura.'),
});

export type ReceiptScanInput = z.infer<typeof ReceiptScanInputSchema>;

const ReceiptScanOutputSchema = z.object({
  merchantName: z.string().describe('Nombre del comercio o empresa emisora del ticket.'),
  amount: z.number().describe('Monto total final pagado.'),
  date: z.string().optional().describe('Fecha del ticket en formato YYYY-MM-DD.'),
  suggestedCategory: z.string().optional().describe('Categoría sugerida (ej: Alimentación y Super, Farmacia, etc.).'),
  summary: z.string().optional().describe('Breve descripción de los productos o conceptos principales.'),
});

export type ReceiptScanOutput = z.infer<typeof ReceiptScanOutputSchema>;

export async function scanReceiptWithAI(input: ReceiptScanInput): Promise<ReceiptScanOutput> {
  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    process.env.GOOGLE_API_KEY;

  if (!apiKey) {
    throw new Error(
      'Falta configurar la variable GEMINI_API_KEY en tu archivo .env.local. Agrega tu API key de Gemini para habilitar el escaneo inteligente de tickets.'
    );
  }

  try {
    const { imageBase64 } = input;

    const response = await resilientGenerate({
      tier: 'lite',
      system: `
Eres un asistente especializado en extracción de datos contables de tickets, facturas y comprobantes fiscales (OCR financiero).
Tu tarea es leer la imagen del ticket o factura y extraer con la máxima precisión:
1. El nombre del comercio o empresa.
2. El monto total final pagado (ignora subtotales, IVA discriminado o cambio; busca el TOTAL o IMPORTE FINAL a pagar).
3. La fecha de la transacción (formato YYYY-MM-DD). Si no la encuentras, déjala vacía.
4. La categoría más adecuada (ej: Alimentación y Super, Servicios e Impuestos, Salud y Farmacia, Ocio y Salidas, Transporte).
5. Un resumen breve (ej: "Compra de víveres en Coto", "Cena 2 personas", "Combustible").
`,
      messages: [
        {
          role: 'user',
          content: [
            { media: { url: imageBase64 } },
            { text: 'Extrae los datos de este ticket o factura según el esquema solicitado.' },
          ],
        },
      ],
      output: {
        schema: ReceiptScanOutputSchema,
      },
    });

    if (response.output) {
      return response.output;
    }

    return {
      merchantName: 'Comercio no detectado',
      amount: 0,
      summary: 'No se pudo estructurar el ticket.',
    };
  } catch (error: any) {
    console.error('Error al escanear ticket con IA:', error);
    const msg = error?.message || '';
    if (msg.includes('402') || msg.includes('prepayment credits') || msg.includes('Payment Required')) {
      throw new Error('Tus créditos en ese proyecto de Google están agotados (Error 402). Por favor genera una clave gratuita en un nuevo proyecto en Google AI Studio.');
    }
    if (msg.includes('403') || msg.includes('has not been used') || msg.includes('disabled')) {
      throw new Error('La API de Gemini no está habilitada en este proyecto de Google Cloud (Error 403).');
    }
    if (msg.includes('503') || msg.includes('high demand') || msg.includes('Service Unavailable')) {
      throw new Error('Los servidores de Google AI experimentan alta demanda momentánea (Error 503). Por favor, intenta de nuevo en unos segundos.');
    }
    if (msg.includes('API key') || msg.includes('GEMINI_API_KEY') || msg.includes('FAILED_PRECONDITION')) {
      throw new Error('Falta configurar o validar la variable GEMINI_API_KEY en el archivo .env.local.');
    }
    throw new Error(msg || 'No se pudo procesar la imagen del ticket.');
  }
}

