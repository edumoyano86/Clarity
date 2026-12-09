import { NextRequest, NextResponse } from 'next/server';
import { resilientGenerate } from '@/ai/resilient-generate';
import { z } from 'genkit';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
  checkRateLimit,
  extractBearerToken,
  verifyFirebaseIdToken,
  verifyWebhookSecret,
} from '@/lib/sentinel/apiAuth';
import {
  normalizeInboundBotPayload,
  verifyMetaHubSignature256,
  verifyTelegramSecretToken,
} from '@/lib/bot-security';
import { buildMerchantLearningIndex, suggestCategoryAndWallet } from '@/lib/auto-categorizer';
import type { Categoria, Transaction, WalletAccount } from '@/lib/definitions';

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
    const rawBody = await req.text();
    const providedSecret = req.headers.get('x-webhook-secret');
    const configuredSecret = process.env.BOT_WEBHOOK_SECRET;
    const telegramHeader = req.headers.get('x-telegram-bot-api-secret-token');
    const metaSignatureHeader = req.headers.get('x-hub-signature-256');

    const hasValidSecret = verifyWebhookSecret(providedSecret, configuredSecret);
    const hasValidTelegramSig = verifyTelegramSecretToken(
      telegramHeader,
      process.env.TELEGRAM_WEBHOOK_SECRET
    );
    const hasValidMetaSig = verifyMetaHubSignature256(
      rawBody,
      metaSignatureHeader,
      process.env.META_APP_SECRET
    );

    let verifiedUid: string | null = null;
    if (!hasValidSecret && !hasValidTelegramSig && !hasValidMetaSig) {
      const token = extractBearerToken(req);
      if (!token) {
        return NextResponse.json(
          { error: 'No autenticado: se requiere token Firebase Bearer o firma de webhook válida.' },
          { status: 401 }
        );
      }
      try {
        const verified = await verifyFirebaseIdToken(token);
        verifiedUid = verified.uid;
      } catch (err: unknown) {
        return NextResponse.json(
          { error: err instanceof Error ? err.message : 'Token inválido' },
          { status: 401 }
        );
      }
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
    }

    const inbound = normalizeInboundBotPayload(parsedJson);
    if (verifiedUid && inbound.userId && inbound.userId !== verifiedUid) {
      return NextResponse.json(
        { error: 'No autorizado para registrar transacciones en otra cuenta.' },
        { status: 403 }
      );
    }

    const userId = verifiedUid || inbound.userId;
    const hasMedia = Boolean(inbound.imageBase64 || inbound.audioBase64);
    if ((!inbound.message && !hasMedia) || inbound.message.length > 500) {
      return NextResponse.json(
        { error: 'Se requiere "message", imagen de ticket o nota de voz (máximo 500 caracteres).' },
        { status: 400 }
      );
    }

    if (!userId) {
      return NextResponse.json(
        { error: 'El campo "userId" es requerido para asociar la transacción.' },
        { status: 400 }
      );
    }

    const rate = checkRateLimit(`bot-webhook:${userId}`, {
      maxRequests: 30,
      windowMs: 60_000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Límite de solicitudes del bot excedido. Intenta en unos segundos.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
      );
    }

    const prompt = `
Eres el procesador contable de Clarity Bot v2 para WhatsApp y Telegram.
Interpreta texto, fotos de tickets o notas de voz y extrae la transacción contable con precisión.
${inbound.message ? `Mensaje del usuario: "${inbound.message}"` : 'Analiza el archivo adjunto.'}
`;

    const userContentParts: Array<{ text: string } | { media: { url: string; contentType?: string } }> = [];
    if (inbound.imageBase64) {
      const mime = inbound.mimeType || 'image/jpeg';
      const dataUrl = inbound.imageBase64.startsWith('data:')
        ? inbound.imageBase64
        : `data:${mime};base64,${inbound.imageBase64}`;
      userContentParts.push({ media: { url: dataUrl, contentType: mime } });
    }
    if (inbound.audioBase64) {
      const mime = inbound.mimeType || 'audio/webm';
      const dataUrl = inbound.audioBase64.startsWith('data:')
        ? inbound.audioBase64
        : `data:${mime};base64,${inbound.audioBase64}`;
      userContentParts.push({ media: { url: dataUrl, contentType: mime } });
    }
    userContentParts.push({
      text: inbound.message
        ? `Extrae tipo, monto, comercio/concepto, categoría y billetera: "${inbound.message}"`
        : 'Extrae la transacción financiera del ticket o audio adjunto.',
    });

    const aiRes = await resilientGenerate({
      tier: 'lite',
      system: prompt,
      messages: [{ role: 'user', content: userContentParts }],
      output: { schema: BotParseOutputSchema },
    });

    const parsed = aiRes.output;
    if (!parsed || !parsed.amount || parsed.amount <= 0) {
      return NextResponse.json({
        success: false,
        reply:
          '🤔 No pude identificar el monto o el concepto. Prueba escribiendo: *"Gasté $8.500 en Coto con Mercado Pago"* o adjunta una foto clara del ticket.',
      });
    }

    const db = getAdminDb();
    const userRef = db.collection('users').doc(userId);
    const [catSnap, walletSnap, recentTxSnap] = await Promise.all([
      userRef.collection('expenseCategories').limit(60).get(),
      userRef.collection('wallets').limit(30).get(),
      userRef.collection('transactions').orderBy('date', 'desc').limit(120).get(),
    ]);

    const categories = catSnap.docs.map((d) => ({ ...(d.data() as Omit<Categoria, 'id'>), id: d.id }));
    const wallets = walletSnap.docs.map((d) => ({ ...(d.data() as Omit<WalletAccount, 'id'>), id: d.id }));
    const recentTxs = recentTxSnap.docs.map((d) => ({ ...(d.data() as Omit<Transaction, 'id'>), id: d.id }));

    const description = (parsed.description || inbound.message || 'Movimiento Bot').slice(0, 140);
    const merchantIndex = buildMerchantLearningIndex(recentTxs);
    const learned =
      parsed.type === 'gasto'
        ? suggestCategoryAndWallet(description, merchantIndex, categories, wallets)
        : null;

    const fallbackCat =
      parsed.type === 'gasto' && parsed.categorySuggestion
        ? categories.find((c) =>
            c.name.toLowerCase().includes(parsed.categorySuggestion!.toLowerCase())
          )
        : undefined;
    const explicitWallet = parsed.paymentMethod
      ? wallets.find((w) =>
          w.name.toLowerCase().includes(parsed.paymentMethod!.toLowerCase())
        )
      : undefined;

    const chosenCategoryId = learned?.categoryId || fallbackCat?.id;
    const chosenWalletId = explicitWallet?.id || learned?.walletId;

    const txData: Record<string, unknown> = {
      type: parsed.type,
      amount: parsed.amount,
      currency: 'ARS',
      description,
      date: Date.now(),
      createdAt: Date.now(),
      source: inbound.source === 'clarity_simulator' ? 'bot_webhook' : inbound.source,
    };
    if (chosenCategoryId) txData.categoryId = chosenCategoryId;
    if (chosenWalletId) txData.walletId = chosenWalletId;

    await userRef.collection('transactions').add(txData);

    const formattedAmount = new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      maximumFractionDigits: 0,
    }).format(parsed.amount);

    const matchedCategoryName =
      categories.find((c) => c.id === chosenCategoryId)?.name ||
      parsed.categorySuggestion ||
      'General';
    const matchedWalletName =
      wallets.find((w) => w.id === chosenWalletId)?.name || parsed.paymentMethod;

    const reply = `✅ *¡Movimiento registrado con éxito!*

📌 *Tipo:* ${parsed.type === 'gasto' ? 'Gasto 🔴' : 'Ingreso 🟢'}
🏷️ *Concepto:* ${description}
💵 *Monto:* ${formattedAmount}
📂 *Categoría:* ${matchedCategoryName}${learned?.source === 'history' ? ' *(aprendida)*' : ''}
${matchedWalletName ? `💳 *Billetera:* ${matchedWalletName}\n` : ''}
_Registrado automáticamente en Clarity._`;

    return NextResponse.json({
      success: true,
      transaction: txData,
      reply,
    });
  } catch (error: unknown) {
    console.error('Error en /api/bot/webhook:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Error al procesar el mensaje con IA.',
        reply: '⚠️ Ocurrió un inconveniente al procesar tu mensaje. Por favor intenta nuevamente.',
      },
      { status: 500 }
    );
  }
}
