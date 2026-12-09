import { NextRequest, NextResponse } from 'next/server';
import { runClarityCopilotV2 } from '@/ai/flows/clarity-chat';
import type { CopilotFinancialSnapshot } from '@/lib/copilot-tools';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'clarity-copilot',
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  let body: {
    messages?: Array<{ role?: string; content?: string }>;
    snapshot?: Partial<CopilotFinancialSnapshot>;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
  }

  const messages = Array.isArray(body.messages)
    ? body.messages
        .filter((m) => (m.role === 'user' || m.role === 'model') && typeof m.content === 'string')
        .map((m) => ({
          role: m.role as 'user' | 'model',
          content: String(m.content || '').slice(0, 4000),
        }))
        .filter((m) => m.content.trim().length > 0)
    : [];

  if (messages.length === 0) {
    return NextResponse.json({ error: 'Se requiere al menos un mensaje.' }, { status: 400 });
  }

  const rawSnap = body.snapshot || {};
  const snapshot: CopilotFinancialSnapshot = {
    balance: Number(rawSnap.balance) || 0,
    totalIngresos: Number(rawSnap.totalIngresos) || 0,
    totalGastos: Number(rawSnap.totalGastos) || 0,
    cuentasPendientes: Number(rawSnap.cuentasPendientes) || 0,
    dollarRate: Number(rawSnap.dollarRate) > 0 ? Number(rawSnap.dollarRate) : 1450,
    topCategorias: Array.isArray(rawSnap.topCategorias) ? rawSnap.topCategorias : [],
    categories: Array.isArray(rawSnap.categories) ? rawSnap.categories : [],
    wallets: Array.isArray(rawSnap.wallets) ? rawSnap.wallets : [],
    accounts: Array.isArray(rawSnap.accounts) ? rawSnap.accounts : [],
    savingsGoals: Array.isArray(rawSnap.savingsGoals) ? rawSnap.savingsGoals : [],
    installmentsMonthlyTotal: Number(rawSnap.installmentsMonthlyTotal) || 0,
  };

  const result = await runClarityCopilotV2({
    uid: auth.uid,
    messages,
    snapshot,
  });

  return NextResponse.json(result);
}
