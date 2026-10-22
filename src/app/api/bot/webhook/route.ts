import { NextRequest, NextResponse } from 'next/server';
import { resilientGenerate } from '@/ai/resilient-generate';
import { z } from 'genkit';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const BotParseOutputSchema = z.object({
  type: z.enum(['gasto', 'ingreso']).describe('Tipo de movimiento.'),
  amount: z.number().describe('Monto numérico exacto.'),
  description: z.string().describe('Comercio o concepto principal.'),
  categorySuggestion: z.string().optional().describe('Categoría financiera sugerida.'),
  paymentMethod: z.string().optional().describe('Método o billetera detectada (ej: Mercado Pago, Galicia, Efectivo).'),
});

function getAdminDb() {
  if (getApps().length === 0) {
    initializeApp({
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'clarity-d5e76',
    });
  }
  return getFirestore();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { message, userId } = body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json(
        { error: 'El campo "message" es requerido y debe ser texto.' },
        { status: 400 }
      );
    }

    if (!userId || typeof userId !== 'string') {
      return NextResponse.json(
        { error: 'El campo "userId" es requerido para asociar la transacción.' },
        { status: 400 }
      );
    }

    // 1. Interpretar lenguaje natural con Gemini AI
    const prompt = `
Eres el procesador contable de Clarity Bot para WhatsApp y Telegram.
Tu misión es interpretar el mensaje del usuario y extraer los datos contables con precisión.

Mensaje del usuario: "${message}"

Reglas:
- Si menciona "gasté", "pagué", "compré", "se debitó": tipo = gasto.
- Si menciona "cobré", "me transfirieron", "ingresó", "sueldo": tipo = ingreso.
- Extrae el monto como número puro (sin símbolos).
- Detecta el comercio o concepto (ej: "Farmacia", "Coto", "Uber", "Sueldo").
- Infiere la categoría más adecuada (Supermercado, Transporte, Salud, Ocio, Servicios, Ahorro).
`;

    const aiRes = await resilientGenerate({
      system: prompt,
      messages: [{ role: 'user', content: [{ text: 'Extrae la transacción financiera de este mensaje.' }] }],
      output: { schema: BotParseOutputSchema },
    });

    const parsed = aiRes.output;
    if (!parsed || !parsed.amount || parsed.amount <= 0) {
      return NextResponse.json({
        success: false,
        reply: '🤔 No pude identificar el monto o el concepto de la transacción. Intenta escribir algo como: *"Gasté $8.500 en súper con débito"*',
      });
    }

    // 2. Guardar en Firestore para el usuario
    const db = getAdminDb();
    const txData = {
      type: parsed.type,
      amount: parsed.amount,
      description: parsed.description || message.slice(0, 40),
      date: Date.now(),
      createdAt: Date.now(),
      source: 'bot_webhook',
    };

    await db.collection('users').doc(userId).collection('transactions').add(txData);

    const formattedAmount = new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      maximumFractionDigits: 0,
    }).format(parsed.amount);

    const reply = `✅ *¡Movimiento registrado con éxito!*

📌 *Tipo:* ${parsed.type === 'gasto' ? 'Gasto 🔴' : 'Ingreso 🟢'}
🏷️ *Concepto:* ${parsed.description}
💵 *Monto:* ${formattedAmount}
📂 *Categoría:* ${parsed.categorySuggestion || 'General'}
${parsed.paymentMethod ? `💳 *Método:* ${parsed.paymentMethod}\n` : ''}
_Registrado automáticamente en tu cuenta de Clarity._`;

    return NextResponse.json({
      success: true,
      transaction: txData,
      reply,
    });
  } catch (error: any) {
    console.error('Error en /api/bot/webhook:', error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'Error al procesar el mensaje con IA.',
        reply: '⚠️ Ocurrió un inconveniente al procesar tu mensaje. Por favor intenta nuevamente.',
      },
      { status: 500 }
    );
  }
}

