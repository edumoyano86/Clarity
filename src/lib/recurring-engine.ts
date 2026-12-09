import { addDays, addMonths, addYears } from 'date-fns';
import {
  collection,
  doc,
  runTransaction,
  type Firestore,
} from 'firebase/firestore';
import type { RecurringTransaction } from './definitions';

export type RecurringCadence = RecurringTransaction['cadence'];

export const CADENCE_LABELS: Record<RecurringCadence, string> = {
  semanal: 'Semanal',
  quincenal: 'Quincenal',
  mensual: 'Mensual',
  bimestral: 'Bimestral',
  anual: 'Anual',
};

export interface AppliedRecurringRecord {
  recurringId: string;
  transactionId: string;
  previousNextDate: number;
  walletId?: string;
  delta: number;
  description: string;
}

export function computeNextRecurringDate(
  currentDateMs: number,
  cadence: RecurringCadence
): number {
  const base = new Date(Number.isFinite(currentDateMs) ? currentDateMs : Date.now());
  switch (cadence) {
    case 'semanal':
      return addDays(base, 7).getTime();
    case 'quincenal':
      return addDays(base, 14).getTime();
    case 'bimestral':
      return addMonths(base, 2).getTime();
    case 'anual':
      return addYears(base, 1).getTime();
    case 'mensual':
    default:
      return addMonths(base, 1).getTime();
  }
}

/**
 * Processes due recurring transactions atomically using Firestore transactions so
 * concurrent tabs never double-apply the same cycle, updating linked wallets if present.
 */
export async function processDueRecurringTransactions(
  firestore: Firestore,
  userId: string,
  items: RecurringTransaction[],
  nowMs: number = Date.now()
): Promise<AppliedRecurringRecord[]> {
  const applied: AppliedRecurringRecord[] = [];
  const dueItems = items.filter(
    (item) => item.active !== false && Number(item.nextDate) <= nowMs && Number(item.amount) >= 0
  );

  for (const item of dueItems) {
    const recRef = doc(firestore, 'users', userId, 'recurringTransactions', item.id);
    const newTxRef = doc(collection(firestore, 'users', userId, 'transactions'));

    try {
      const record = await runTransaction<AppliedRecurringRecord | null>(
        firestore,
        async (tx) => {
          const recSnap = await tx.get(recRef);
          if (!recSnap.exists()) return null;

          const live = recSnap.data() as Omit<RecurringTransaction, 'id'>;
          if (live.active === false || Number(live.nextDate) > nowMs) {
            return null;
          }

          const amount = Math.max(0, Number(live.amount) || 0);
          const previousNextDate = Number(live.nextDate) || nowMs;
          const nextDate = computeNextRecurringDate(previousNextDate, live.cadence || 'mensual');
          const delta = live.type === 'ingreso' ? amount : -amount;
          const cleanWalletId =
            typeof live.walletId === 'string' && live.walletId.trim() ? live.walletId.trim() : undefined;

          if (cleanWalletId) {
            const walletRef = doc(firestore, 'users', userId, 'wallets', cleanWalletId);
            const walletSnap = await tx.get(walletRef);
            if (walletSnap.exists()) {
              const currentBalance = Number(walletSnap.data().balance) || 0;
              tx.update(walletRef, { balance: currentBalance + delta });
            }
          }

          const desc = `${String(live.description || 'Movimiento').slice(0, 480)} (Recurrente)`;
          const createdNow = Date.now();
          // Strictly aligned with firestore.rules `isValidTransaction`
          tx.set(newTxRef, {
            type: live.type === 'ingreso' ? 'ingreso' : 'gasto',
            amount,
            description: desc,
            date: previousNextDate,
            ...(live.type === 'gasto' && live.categoryId ? { categoryId: live.categoryId } : {}),
            ...(cleanWalletId ? { walletId: cleanWalletId } : {}),
            userId,
            createdAt: createdNow,
            source: 'recurring-auto',
          });

          tx.update(recRef, { nextDate });

          return {
            recurringId: item.id,
            transactionId: newTxRef.id,
            previousNextDate,
            walletId: cleanWalletId,
            delta,
            description: live.description,
          };
        }
      );

      if (record) {
        applied.push(record);
      }
    } catch (err) {
      console.warn(`Error aplicando recurrencia "${item.description}":`, err);
    }
  }

  return applied;
}

/**
 * Reverts a batch of automatically applied recurring transactions and restores
 * wallet balances & `nextDate`.
 */
export async function undoAppliedRecurringRecords(
  firestore: Firestore,
  userId: string,
  records: AppliedRecurringRecord[]
): Promise<number> {
  let reverted = 0;

  for (const rec of records) {
    try {
      await runTransaction(firestore, async (tx) => {
        const recRef = doc(firestore, 'users', userId, 'recurringTransactions', rec.recurringId);
        const txRef = doc(firestore, 'users', userId, 'transactions', rec.transactionId);

        const [recSnap, txSnap] = await Promise.all([tx.get(recRef), tx.get(txRef)]);

        if (rec.walletId) {
          const walletRef = doc(firestore, 'users', userId, 'wallets', rec.walletId);
          const walletSnap = await tx.get(walletRef);
          if (walletSnap.exists() && txSnap.exists()) {
            const currentBalance = Number(walletSnap.data().balance) || 0;
            tx.update(walletRef, { balance: currentBalance - rec.delta });
          }
        }

        if (txSnap.exists()) {
          tx.delete(txRef);
        }
        if (recSnap.exists()) {
          tx.update(recRef, { nextDate: rec.previousNextDate });
        }
      });
      reverted++;
    } catch (err) {
      console.warn(`No se pudo revertir la recurrencia ${rec.recurringId}:`, err);
    }
  }

  return reverted;
}
