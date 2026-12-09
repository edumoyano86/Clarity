import { format, startOfMonth, startOfYear, subMonths } from 'date-fns';
import { doc, setDoc, type Firestore } from 'firebase/firestore';
import type { Transaction } from './definitions';

export type TransactionPeriodFilter =
  | 'mes_actual'
  | 'ultimos_3_meses'
  | 'ano_actual'
  | 'todos';

export const TRANSACTION_PERIOD_LABELS: Record<TransactionPeriodFilter, string> = {
  mes_actual: 'Este mes',
  ultimos_3_meses: 'Últimos 3 meses',
  ano_actual: 'Este año',
  todos: 'Histórico completo',
};

export interface MonthlySummaryDoc {
  monthKey: string;
  totalIngresos: number;
  totalGastos: number;
  totalPagos: number;
  txCount: number;
  byCategory: Record<string, number>;
  updatedAt: number;
}

export function getPeriodDateRange(
  period: TransactionPeriodFilter,
  now = new Date()
): { startMs: number | null; endMs: number | null } {
  switch (period) {
    case 'mes_actual':
      return { startMs: startOfMonth(now).getTime(), endMs: null };
    case 'ultimos_3_meses':
      return { startMs: startOfMonth(subMonths(now, 2)).getTime(), endMs: null };
    case 'ano_actual':
      return { startMs: startOfYear(now).getTime(), endMs: null };
    case 'todos':
    default:
      return { startMs: null, endMs: null };
  }
}

export function computeMonthlySummariesFromTransactions(
  transactions: Transaction[],
  nowMs = Date.now()
): MonthlySummaryDoc[] {
  const map = new Map<string, MonthlySummaryDoc>();

  for (const tx of transactions) {
    if (!tx || !Number.isFinite(tx.date)) continue;
    const monthKey = format(new Date(tx.date), 'yyyy-MM');
    let entry = map.get(monthKey);
    if (!entry) {
      entry = {
        monthKey,
        totalIngresos: 0,
        totalGastos: 0,
        totalPagos: 0,
        txCount: 0,
        byCategory: {},
        updatedAt: nowMs,
      };
      map.set(monthKey, entry);
    }

    const amount = Number(tx.amount) || 0;
    entry.txCount += 1;
    if (tx.type === 'ingreso') {
      entry.totalIngresos = Math.round((entry.totalIngresos + amount) * 100) / 100;
    } else if (tx.type === 'pago') {
      entry.totalPagos = Math.round((entry.totalPagos + amount) * 100) / 100;
    } else {
      entry.totalGastos = Math.round((entry.totalGastos + amount) * 100) / 100;
      const catKey = tx.categoryId || '__sin_categoria__';
      entry.byCategory[catKey] =
        Math.round(((entry.byCategory[catKey] || 0) + amount) * 100) / 100;
    }
  }

  return Array.from(map.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
}

export async function syncMonthlySummaryDoc(
  firestore: Firestore,
  userId: string,
  summary: MonthlySummaryDoc
): Promise<void> {
  if (!firestore || !userId || !summary.monthKey) return;
  await setDoc(
    doc(firestore, 'users', userId, 'monthlySummaries', summary.monthKey),
    summary,
    { merge: true }
  );
}
