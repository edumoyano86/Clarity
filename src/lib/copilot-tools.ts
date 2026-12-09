import type { Account, Categoria, WalletAccount } from './definitions';

export type CopilotActionProposal =
  | {
      proposalId: string;
      kind: 'create_transaction';
      title: string;
      summary: string;
      payload: {
        type: 'ingreso' | 'gasto';
        amountArs: number;
        originalAmount: number;
        currency: 'ARS' | 'USD' | 'EUR' | 'USDT';
        exchangeRate: number;
        description: string;
        categoryId?: string;
        categoryName?: string;
        walletId?: string;
        walletName?: string;
        date: number;
      };
    }
  | {
      proposalId: string;
      kind: 'create_goal';
      title: string;
      summary: string;
      payload: {
        title: string;
        targetAmount: number;
        currentAmount: number;
        currency: 'ARS' | 'USD' | 'EUR' | 'USDT';
        deadline?: string;
      };
    };

export interface CopilotFinancialSnapshot {
  balance: number;
  totalIngresos: number;
  totalGastos: number;
  cuentasPendientes: number;
  dollarRate: number;
  topCategorias: Array<{ id?: string; name: string; spent: number }>;
  categories: Array<{ id: string; name: string }>;
  wallets: Array<{ id: string; name: string; type: string; balance: number; currency?: string }>;
  accounts: Array<{ id: string; name: string; remaining: number; dueDate?: number }>;
  savingsGoals: Array<{ id?: string; title: string; currentAmount: number; targetAmount: number; currency?: string }>;
  installmentsMonthlyTotal?: number;
}

export interface CopilotApiResponse {
  reply: string;
  proposedActions: CopilotActionProposal[];
  toolsUsed: string[];
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function resolveCategoryMatch(
  categories: Array<Pick<Categoria, 'id' | 'name'>>,
  queryName?: string
): { id: string; name: string } | null {
  if (!queryName || !categories.length) return null;
  const q = normalizeText(queryName);
  if (!q) return null;

  const exact = categories.find((c) => normalizeText(c.name) === q);
  if (exact) return { id: exact.id, name: exact.name };

  const partial = categories.find((c) => {
    const cname = normalizeText(c.name);
    return cname.includes(q) || q.includes(cname);
  });
  return partial ? { id: partial.id, name: partial.name } : null;
}

export function resolveWalletMatch(
  wallets: Array<Pick<WalletAccount, 'id' | 'name'>>,
  queryName?: string
): { id: string; name: string } | null {
  if (!queryName || !wallets.length) return null;
  const q = normalizeText(queryName);
  if (!q) return null;

  const exact = wallets.find((w) => normalizeText(w.name) === q);
  if (exact) return { id: exact.id, name: exact.name };

  const partial = wallets.find((w) => {
    const wname = normalizeText(w.name);
    return wname.includes(q) || q.includes(wname);
  });
  return partial ? { id: partial.id, name: partial.name } : null;
}

export interface DebtSimulationAllocation {
  id: string;
  name: string;
  remainingBefore: number;
  allocatedPayment: number;
  remainingAfter: number;
  fullyPaid: boolean;
}

export interface DebtSimulationResult {
  strategy: 'avalancha' | 'bola_de_nieve';
  availableBudget: number;
  totalDebtBefore: number;
  totalDebtAfter: number;
  debtsClearedCount: number;
  allocations: DebtSimulationAllocation[];
  recommendation: string;
}

export function simulateDebtPayoffImpact(
  accounts: Array<Pick<Account, 'id' | 'name'> & { remaining?: number; amount?: number; paidAmount?: number; dueDate?: number }>,
  extraPaymentArs: number,
  strategy: 'avalancha' | 'bola_de_nieve' = 'bola_de_nieve',
  targetAccountName?: string
): DebtSimulationResult {
  const budget = Math.max(0, Number(extraPaymentArs) || 0);
  const normalizedAccounts = accounts
    .map((acc) => {
      const rem =
        typeof acc.remaining === 'number'
          ? Math.max(0, acc.remaining)
          : Math.max(0, (Number(acc.amount) || 0) - (Number(acc.paidAmount) || 0));
      return {
        id: acc.id,
        name: acc.name,
        remaining: rem,
        dueDate: acc.dueDate || Number.MAX_SAFE_INTEGER,
      };
    })
    .filter((a) => a.remaining > 0);

  const totalDebtBefore = normalizedAccounts.reduce((s, a) => s + a.remaining, 0);
  if (normalizedAccounts.length === 0) {
    return {
      strategy,
      availableBudget: budget,
      totalDebtBefore: 0,
      totalDebtAfter: 0,
      debtsClearedCount: 0,
      allocations: [],
      recommendation: 'No tienes deudas pendientes registradas en Clarity en este momento.',
    };
  }

  const targetNorm = targetAccountName ? normalizeText(targetAccountName) : '';
  const ordered = [...normalizedAccounts].sort((a, b) => {
    if (targetNorm) {
      const aMatch = normalizeText(a.name).includes(targetNorm) ? 1 : 0;
      const bMatch = normalizeText(b.name).includes(targetNorm) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
    }
    if (strategy === 'avalancha') {
      // Sin tasa explícita por cuenta, priorizamos mayor monto + vencimiento próximo
      return b.remaining - a.remaining || a.dueDate - b.dueDate;
    }
    // Bola de nieve: menor saldo primero para liberar flujo rápido
    return a.remaining - b.remaining || a.dueDate - b.dueDate;
  });

  let remainingBudget = budget;
  const allocations: DebtSimulationAllocation[] = [];

  for (const debt of ordered) {
    const pay = Math.min(debt.remaining, remainingBudget);
    remainingBudget = Math.max(0, remainingBudget - pay);
    const remainingAfter = Math.max(0, Math.round((debt.remaining - pay) * 100) / 100);
    allocations.push({
      id: debt.id,
      name: debt.name,
      remainingBefore: debt.remaining,
      allocatedPayment: Math.round(pay * 100) / 100,
      remainingAfter,
      fullyPaid: remainingAfter <= 0,
    });
  }

  const totalDebtAfter = allocations.reduce((s, a) => s + a.remainingAfter, 0);
  const debtsClearedCount = allocations.filter((a) => a.fullyPaid).length;
  const firstPaid = allocations.find((a) => a.allocatedPayment > 0);

  const recommendation =
    budget <= 0
      ? `Deuda total pendiente: $${totalDebtBefore.toLocaleString('es-AR')}. Prioriza "${ordered[0].name}" ($${ordered[0].remaining.toLocaleString('es-AR')}).`
      : debtsClearedCount > 0
        ? `Con $${budget.toLocaleString('es-AR')} bajo estrategia ${strategy === 'bola_de_nieve' ? 'Bola de Nieve' : 'Avalancha'} cancelas por completo ${debtsClearedCount} deuda(s) (empezando por "${firstPaid?.name}") y bajas tu deuda a $${totalDebtAfter.toLocaleString('es-AR')}.`
        : `Aplicando $${budget.toLocaleString('es-AR')} a "${firstPaid?.name}" reduces su saldo a $${firstPaid?.remainingAfter.toLocaleString('es-AR')} y tu pasivo total baja a $${totalDebtAfter.toLocaleString('es-AR')}.`;

  return {
    strategy,
    availableBudget: budget,
    totalDebtBefore: Math.round(totalDebtBefore * 100) / 100,
    totalDebtAfter: Math.round(totalDebtAfter * 100) / 100,
    debtsClearedCount,
    allocations,
    recommendation,
  };
}
