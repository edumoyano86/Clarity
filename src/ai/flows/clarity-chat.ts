'use server';

import { ai } from '@/ai/genkit';
import { resilientGenerate } from '@/ai/resilient-generate';
import { db } from '@/firebase/server';
import {
  resolveCategoryMatch,
  resolveWalletMatch,
  simulateDebtPayoffImpact,
  type CopilotActionProposal,
  type CopilotApiResponse,
  type CopilotFinancialSnapshot,
} from '@/lib/copilot-tools';
import { convertNativeToArs, formatNativeMoney, getExchangeRateToArs } from '@/lib/multi-currency';
import { startOfMonth } from 'date-fns';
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

function formatCopilotError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error || '');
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

async function loadServerSnapshot(
  uid: string,
  clientSnapshot: CopilotFinancialSnapshot
): Promise<CopilotFinancialSnapshot> {
  try {
    const userRef = db.collection('users').doc(uid);
    const monthStartMs = startOfMonth(new Date()).getTime();
    const [txSnap, catSnap, accSnap, walletSnap, goalsSnap] = await Promise.all([
      userRef.collection('transactions').limit(250).get(),
      userRef.collection('expenseCategories').limit(100).get(),
      userRef.collection('accounts').where('status', '==', 'pendiente').limit(50).get(),
      userRef.collection('wallets').limit(30).get(),
      userRef.collection('savingsGoals').limit(30).get(),
    ]);

    const txs = txSnap.docs.map((d) => d.data() as { type?: string; amount?: number; date?: number; categoryId?: string });
    const categories = catSnap.docs.map((d) => ({
      id: d.id,
      name: String(d.data()?.name || 'Sin nombre'),
    }));

    let allIngresos = 0;
    let allGastos = 0;
    let monthIngresos = 0;
    let monthGastos = 0;
    const catTotals = new Map<string, number>();

    for (const tx of txs) {
      const amt = Number(tx.amount) || 0;
      const isThisMonth = Number(tx.date || 0) >= monthStartMs;
      if (tx.type === 'ingreso') {
        allIngresos += amt;
        if (isThisMonth) monthIngresos += amt;
      } else if (tx.type === 'gasto' || tx.type === 'pago') {
        allGastos += amt;
        if (isThisMonth) monthGastos += amt;
        if (tx.type === 'gasto' && isThisMonth) {
          const catName = categories.find((c) => c.id === tx.categoryId)?.name || 'Varios';
          catTotals.set(catName, (catTotals.get(catName) || 0) + amt);
        }
      }
    }

    const accounts = accSnap.docs.map((d) => {
      const data = d.data() as { name?: string; amount?: number; paidAmount?: number; dueDate?: number };
      return {
        id: d.id,
        name: String(data.name || 'Cuenta'),
        remaining: Math.max(0, (Number(data.amount) || 0) - (Number(data.paidAmount) || 0)),
        dueDate: typeof data.dueDate === 'number' ? data.dueDate : undefined,
      };
    });

    const wallets = walletSnap.docs.map((d) => {
      const data = d.data() as { name?: string; type?: string; balance?: number; currency?: string };
      return {
        id: d.id,
        name: String(data.name || 'Billetera'),
        type: String(data.type || 'fintech'),
        balance: Number(data.balance) || 0,
        currency: data.currency || 'ARS',
      };
    });

    const savingsGoals = goalsSnap.docs.map((d) => {
      const data = d.data() as { title?: string; currentAmount?: number; targetAmount?: number; currency?: string };
      return {
        id: d.id,
        title: String(data.title || 'Meta'),
        currentAmount: Number(data.currentAmount) || 0,
        targetAmount: Number(data.targetAmount) || 0,
        currency: data.currency || 'ARS',
      };
    });

    const topCategorias = Array.from(catTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, spent]) => ({ name, spent }));

    return {
      balance: allIngresos - allGastos,
      totalIngresos: monthIngresos > 0 ? monthIngresos : clientSnapshot.totalIngresos,
      totalGastos: monthGastos > 0 ? monthGastos : clientSnapshot.totalGastos,
      cuentasPendientes: accounts.reduce((s, a) => s + a.remaining, 0),
      dollarRate: clientSnapshot.dollarRate,
      topCategorias: topCategorias.length > 0 ? topCategorias : clientSnapshot.topCategorias,
      categories: categories.length > 0 ? categories : clientSnapshot.categories,
      wallets: wallets.length > 0 ? wallets : clientSnapshot.wallets,
      accounts: accounts.length > 0 ? accounts : clientSnapshot.accounts,
      savingsGoals: savingsGoals.length > 0 ? savingsGoals : clientSnapshot.savingsGoals,
      installmentsMonthlyTotal: clientSnapshot.installmentsMonthlyTotal,
    };
  } catch {
    return clientSnapshot;
  }
}

export async function runClarityCopilotV2(params: {
  uid: string;
  messages: Array<{ role: 'user' | 'model'; content: string }>;
  snapshot: CopilotFinancialSnapshot;
}): Promise<CopilotApiResponse> {
  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    process.env.GOOGLE_API_KEY;

  if (!apiKey) {
    return {
      reply:
        '⚠️ **Clarity Copilot no está configurado aún:**\n\nFalta agregar `GEMINI_API_KEY` en `.env.local` y reiniciar el servidor.',
      proposedActions: [],
      toolsUsed: [],
    };
  }

  const liveSnapshot = await loadServerSnapshot(params.uid, params.snapshot);
  const proposedActions: CopilotActionProposal[] = [];
  const toolsUsed = new Set<string>();

  const queryFinancesTool = ai.dynamicTool(
    {
      name: 'consultar_finanzas_mes',
      description:
        'Consulta datos financieros reales de Clarity del usuario: resumen de flujo mensual, gastos por categoría, deudas y cuotas pendientes, billeteras y metas de ahorro.',
      inputSchema: z.object({
        scope: z
          .enum(['resumen', 'gastos_por_categoria', 'deudas_y_cuotas', 'billeteras', 'metas'])
          .default('resumen'),
      }),
      outputSchema: z.any(),
    },
    async ({ scope }) => {
      toolsUsed.add('consultar_finanzas_mes');
      if (scope === 'gastos_por_categoria') {
        return {
          topCategorias: liveSnapshot.topCategorias,
          categoriasDisponibles: liveSnapshot.categories.map((c) => c.name),
        };
      }
      if (scope === 'deudas_y_cuotas') {
        return {
          cuentasPendientesTotal: liveSnapshot.cuentasPendientes,
          cuentas: liveSnapshot.accounts,
          cuotasTarjetasMes: liveSnapshot.installmentsMonthlyTotal || 0,
        };
      }
      if (scope === 'billeteras') {
        return {
          dollarRate: liveSnapshot.dollarRate,
          wallets: liveSnapshot.wallets,
        };
      }
      if (scope === 'metas') {
        return { savingsGoals: liveSnapshot.savingsGoals };
      }
      return {
        balanceLiquido: liveSnapshot.balance,
        ingresosPeriodo: liveSnapshot.totalIngresos,
        gastosPeriodo: liveSnapshot.totalGastos,
        cuentasPendientes: liveSnapshot.cuentasPendientes,
        cuotasTarjetasMes: liveSnapshot.installmentsMonthlyTotal || 0,
        dollarRate: liveSnapshot.dollarRate,
        topCategorias: liveSnapshot.topCategorias.slice(0, 4),
      };
    }
  );

  const simulateDebtTool = ai.dynamicTool(
    {
      name: 'simular_pago_deuda',
      description:
        'Simula cuánto se reduce la deuda pendiente si el usuario destina un monto extra este mes bajo estrategia bola de nieve o avalancha.',
      inputSchema: z.object({
        extraPaymentArs: z.number().nonnegative(),
        strategy: z.enum(['avalancha', 'bola_de_nieve']).default('bola_de_nieve'),
        targetAccountName: z.string().optional(),
      }),
      outputSchema: z.any(),
    },
    async (input) => {
      toolsUsed.add('simular_pago_deuda');
      return simulateDebtPayoffImpact(
        liveSnapshot.accounts,
        input.extraPaymentArs,
        input.strategy,
        input.targetAccountName
      );
    }
  );

  const proposeTransactionTool = ai.dynamicTool(
    {
      name: 'proponer_transaccion',
      description:
        'Prepara un borrador de ingreso o gasto para que el usuario lo confirme con un clic en la UI. Nunca guarda sin confirmación.',
      inputSchema: z.object({
        type: z.enum(['ingreso', 'gasto']),
        amount: z.number().positive(),
        currency: z.enum(['ARS', 'USD', 'EUR', 'USDT']).default('ARS'),
        description: z.string().min(1),
        categoryName: z.string().optional(),
        walletName: z.string().optional(),
      }),
      outputSchema: z.any(),
    },
    async (input) => {
      toolsUsed.add('proponer_transaccion');
      const rate = getExchangeRateToArs(input.currency, liveSnapshot.dollarRate);
      const amountArs = convertNativeToArs(input.amount, input.currency, rate);
      const matchedCat =
        input.type === 'gasto'
          ? resolveCategoryMatch(liveSnapshot.categories, input.categoryName)
          : null;
      const matchedWallet = resolveWalletMatch(liveSnapshot.wallets, input.walletName);

      const proposalId = `tx-${Date.now()}-${proposedActions.length + 1}`;
      const summary = `${input.type === 'ingreso' ? 'Ingreso' : 'Gasto'}: ${input.description} · ${formatNativeMoney(input.amount, input.currency)}${input.currency !== 'ARS' ? ` (≈ $${amountArs.toLocaleString('es-AR')} ARS)` : ''}${matchedCat ? ` · Cat: ${matchedCat.name}` : ''}${matchedWallet ? ` · Billetera: ${matchedWallet.name}` : ''}`;

      const proposal: CopilotActionProposal = {
        proposalId,
        kind: 'create_transaction',
        title: input.type === 'ingreso' ? 'Registrar Ingreso' : 'Registrar Gasto',
        summary,
        payload: {
          type: input.type,
          amountArs,
          originalAmount: input.amount,
          currency: input.currency,
          exchangeRate: rate,
          description: input.description.trim().slice(0, 140),
          categoryId: matchedCat?.id,
          categoryName: matchedCat?.name,
          walletId: matchedWallet?.id,
          walletName: matchedWallet?.name,
          date: Date.now(),
        },
      };
      proposedActions.push(proposal);
      return { queuedForConfirmation: true, proposalId, summary };
    }
  );

  const proposeGoalTool = ai.dynamicTool(
    {
      name: 'proponer_meta_ahorro',
      description:
        'Prepara una nueva meta de ahorro para que el usuario la apruebe en la interfaz.',
      inputSchema: z.object({
        title: z.string().min(1),
        targetAmount: z.number().positive(),
        currentAmount: z.number().nonnegative().default(0),
        currency: z.enum(['ARS', 'USD', 'EUR', 'USDT']).default('ARS'),
        deadline: z.string().optional(),
      }),
      outputSchema: z.any(),
    },
    async (input) => {
      toolsUsed.add('proponer_meta_ahorro');
      const proposalId = `goal-${Date.now()}-${proposedActions.length + 1}`;
      const summary = `Meta "${input.title.trim()}": objetivo ${formatNativeMoney(input.targetAmount, input.currency)}${input.deadline ? ` · Plazo: ${input.deadline}` : ''}`;
      const proposal: CopilotActionProposal = {
        proposalId,
        kind: 'create_goal',
        title: 'Crear Meta de Ahorro',
        summary,
        payload: {
          title: input.title.trim().slice(0, 120),
          targetAmount: input.targetAmount,
          currentAmount: input.currentAmount || 0,
          currency: input.currency,
          deadline: input.deadline?.trim() || undefined,
        },
      };
      proposedActions.push(proposal);
      return { queuedForConfirmation: true, proposalId, summary };
    }
  );

  try {
    const systemInstruction = `Eres Clarity AI Copilot v2, asesor financiero personal experto, directo y accionable.
Tienes herramientas reales para consultar las finanzas del usuario, simular cancelación de deudas y proponer cargas de gastos, ingresos o metas de ahorro.

REGLAS ESTRICTAS:
1. Responde siempre en español neutro/rioplatense claro, con viñetas y montos legibles.
2. Cuando el usuario pregunte por su estado, gastos, billeteras o deudas, llama primero a \`consultar_finanzas_mes\` o \`simular_pago_deuda\` antes de responder con números.
3. Cuando el usuario pida cargar/anotar un gasto o ingreso ("Cargá $18.000 en Supermercado") o crear una meta ("Creá una meta de vacaciones por US$ 1500"), invoca \`proponer_transaccion\` o \`proponer_meta_ahorro\`. Luego indica claramente que ya quedó lista la tarjeta de confirmación debajo para que el usuario la apruebe con un clic.
4. Nunca digas que ya guardaste una transacción o meta en la base de datos: aclara siempre que requiere su confirmación en la tarjeta de acción.
5. Fomenta la regla 50/30/20 cuando analices capacidad de gasto o ahorro.`;

    const formattedMessages = params.messages.slice(-12).map((m) => ({
      role: m.role,
      content: [{ text: m.content }],
    }));

    const response = await resilientGenerate({
      system: systemInstruction,
      messages: formattedMessages,
      tools: [queryFinancesTool, simulateDebtTool, proposeTransactionTool, proposeGoalTool],
      maxTurns: 5,
    });

    return {
      reply: response.text || 'Procesé tu solicitud. Revisa el detalle abajo.',
      proposedActions,
      toolsUsed: Array.from(toolsUsed),
    };
  } catch (error) {
    console.error('Error en Clarity Copilot v2:', error);
    return {
      reply: formatCopilotError(error),
      proposedActions: [],
      toolsUsed: Array.from(toolsUsed),
    };
  }
}

export async function askClarityCopilot(input: ClarityChatInput): Promise<string> {
  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    process.env.GOOGLE_API_KEY;

  if (!apiKey) {
    return (
      '⚠️ **Clarity Copilot no está configurado aún:**\n\n' +
      'Falta agregar la variable `GEMINI_API_KEY` en el archivo `.env.local`.'
    );
  }

  try {
    const { messages, context } = input;
    const contextPrompt = context
      ? `\nCONTEXTO FINANCIERO:\n- Balance: $${context.balance ?? 0} ARS\n- Ingresos: $${context.totalIngresos ?? 0} ARS\n- Gastos: $${context.totalGastos ?? 0} ARS\n- Deudas: $${context.cuentasPendientes ?? 0} ARS\n- Top Categorías: ${context.topCategorias?.join(', ') || 'N/D'}\n- Metas: ${context.savingsGoals?.join(', ') || 'N/D'}\n`
      : '';

    const response = await resilientGenerate({
      system: `Eres Clarity AI, un asesor financiero personal experto. Responde en español, directo y claro.${contextPrompt}`,
      messages: messages.map((m) => ({ role: m.role, content: [{ text: m.content }] })),
    });

    return response.text || 'No pude procesar tu consulta en este momento.';
  } catch (error) {
    console.error('Error en Clarity Copilot:', error);
    return formatCopilotError(error);
  }
}
