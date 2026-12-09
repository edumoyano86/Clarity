import { NextRequest, NextResponse } from 'next/server';
import { z } from 'genkit';
import { resilientGenerate } from '@/ai/resilient-generate';
import { parseBankAlertEmailText, type ImportedBankMovement } from '@/lib/open-banking-real';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';

export const dynamic = 'force-dynamic';

const StatementImportSchema = z.object({
  movements: z.array(
    z.object({
      description: z.string(),
      amount: z.number().positive(),
      type: z.enum(['ingreso', 'gasto']),
      dateStr: z.string().optional().describe('Fecha ISO YYYY-MM-DD si aparece.'),
      currency: z.enum(['ARS', 'USD', 'EUR', 'USDT']).default('ARS'),
    })
  ),
});

export async function POST(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'open-banking-statement-import',
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  let body: {
    mode?: string;
    fileBase64?: string;
    mimeType?: string;
    rawText?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
  }

  const mode = body.mode === 'email_alert' ? 'email_alert' : 'pdf_or_image';

  if (mode === 'email_alert') {
    const rawText = typeof body.rawText === 'string' ? body.rawText.trim().slice(0, 12_000) : '';
    if (!rawText) {
      return NextResponse.json({ error: 'Ingresa el texto del comprobante o email bancario.' }, { status: 400 });
    }

    const parsedLocal = parseBankAlertEmailText(rawText);
    if (parsedLocal.length > 0) {
      return NextResponse.json({
        movements: parsedLocal,
        sourceType: 'bank_email',
        aiUsed: false,
      });
    }

    try {
      const aiRes = await resilientGenerate({
        tier: 'lite',
        system:
          'Extrae movimientos financieros (gastos o ingresos) desde alertas bancarias o emails de billeteras argentinas.',
        messages: [
          {
            role: 'user',
            content: [{ text: `Extrae cada movimiento de este texto:\n\n${rawText}` }],
          },
        ],
        output: { schema: StatementImportSchema },
      });

      const now = Date.now();
      const movements: ImportedBankMovement[] = (aiRes.output?.movements || []).map(
        (m: { description: string; amount: number; type: 'ingreso' | 'gasto'; dateStr?: string; currency: 'ARS' | 'USD' | 'EUR' | 'USDT' }, idx: number) => {
          const parsedDate = m.dateStr ? Date.parse(m.dateStr) : now;
          const dateMs = Number.isFinite(parsedDate) ? parsedDate : now;
          return {
            id: `email-ai-${idx}-${now}`,
            description: m.description.slice(0, 140),
            amount: Math.round(m.amount * 100) / 100,
            type: m.type,
            date: dateMs,
            currency: m.currency || 'ARS',
            externalId: `email_${Math.round(m.amount)}_${idx}_${dateMs}`,
          };
        }
      );

      return NextResponse.json({ movements, sourceType: 'bank_email', aiUsed: true });
    } catch (err) {
      console.error('Error extrayendo email bancario con IA:', err);
      return NextResponse.json(
        { error: 'No se pudieron detectar movimientos válidos en el texto.' },
        { status: 422 }
      );
    }
  }

  // PDF or Receipt Image upload using Gemini Multimodal
  const fileBase64 = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'application/pdf';
  if (!fileBase64) {
    return NextResponse.json({ error: 'Se requiere el archivo en base64.' }, { status: 400 });
  }
  if (!/^(application\/pdf|image\/(jpeg|jpg|png|webp))$/i.test(mimeType)) {
    return NextResponse.json({ error: 'Formato no soportado. Usa PDF, JPG, PNG o WebP.' }, { status: 400 });
  }

  const dataUri = fileBase64.startsWith('data:')
    ? fileBase64
    : `data:${mimeType};base64,${fileBase64}`;

  try {
    const aiRes = await resilientGenerate({
      tier: 'lite',
      system:
        'Eres un auditor contable experto en resúmenes bancarios y tarjetas de crédito de Argentina y LATAM. Extrae consumos, débitos y acreditaciones evitando duplicar encabezados o totales finales.',
      messages: [
        {
          role: 'user',
          content: [
            { media: { url: dataUri, contentType: mimeType } },
            {
              text: 'Extrae cada movimiento individual del resumen o comprobante (sin incluir líneas de "Saldo total", "Pago mínimo" o "Subtotal").',
            },
          ],
        },
      ],
      output: { schema: StatementImportSchema },
    });

    const now = Date.now();
    const movements: ImportedBankMovement[] = (aiRes.output?.movements || []).map(
      (m: { description: string; amount: number; type: 'ingreso' | 'gasto'; dateStr?: string; currency: 'ARS' | 'USD' | 'EUR' | 'USDT' }, idx: number) => {
        const parsedDate = m.dateStr ? Date.parse(m.dateStr) : now;
        const dateMs = Number.isFinite(parsedDate) ? parsedDate : now;
        return {
          id: `pdf-ai-${idx}-${now}`,
          description: m.description.slice(0, 140),
          amount: Math.round(m.amount * 100) / 100,
          type: m.type,
          date: dateMs,
          currency: m.currency || 'ARS',
          externalId: `pdf_${Math.round(m.amount)}_${idx}_${dateMs}`,
        };
      }
    );

    return NextResponse.json({
      movements,
      sourceType: 'open_banking_pdf',
      aiUsed: true,
    });
  } catch (err) {
    console.error('Error procesando resumen PDF con Gemini:', err);
    return NextResponse.json(
      { error: 'No se pudo analizar el resumen. Verifica GEMINI_API_KEY o la legibilidad del archivo.' },
      { status: 500 }
    );
  }
}
