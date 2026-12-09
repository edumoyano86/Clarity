import { addMonths, endOfMonth, setDate } from 'date-fns';
import type { CreditCard, InstallmentPlan, ScheduledInstallment } from './definitions';

export function computeInstallmentAmount(
  totalAmount: number,
  installmentsCount: number,
  interestRatePercent = 0
): { totalWithInterest: number; installmentAmount: number } {
  const safeTotal = Math.max(0, Number(totalAmount) || 0);
  const safeCount = Math.max(1, Math.floor(Number(installmentsCount) || 1));
  const safeInterest = Math.max(0, Number(interestRatePercent) || 0);

  const totalWithInterest = Math.round(safeTotal * (1 + safeInterest / 100) * 100) / 100;
  const installmentAmount = Math.round((totalWithInterest / safeCount) * 100) / 100;
  return { totalWithInterest, installmentAmount };
}

/**
 * Computes the first payment due timestamp based on Argentine credit card cycle rules:
 * - If purchaseDay <= closingDay: enters current cycle. Due is this month if dueDay > closingDay, else next month.
 * - If purchaseDay > closingDay: enters next cycle (adds 1 extra month).
 */
export function computeFirstCardDueDate(
  purchaseDate: Date,
  closingDay: number,
  dueDay: number
): number {
  const safeClosing = Math.min(28, Math.max(1, Math.floor(closingDay || 25)));
  const safeDue = Math.min(28, Math.max(1, Math.floor(dueDay || 10)));

  let monthsToAdd = purchaseDate.getDate() <= safeClosing ? 0 : 1;
  if (safeDue <= safeClosing) {
    monthsToAdd += 1;
  }

  const dueMonthBase = addMonths(
    new Date(purchaseDate.getFullYear(), purchaseDate.getMonth(), 1, 12, 0, 0, 0),
    monthsToAdd
  );
  return setDate(dueMonthBase, safeDue).getTime();
}

export function generateInstallmentSchedule(
  plans: InstallmentPlan[],
  cards: CreditCard[]
): ScheduledInstallment[] {
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const items: ScheduledInstallment[] = [];

  for (const plan of plans) {
    const count = Math.max(1, Math.floor(Number(plan.installmentsCount) || 1));
    const paid = Math.max(0, Math.floor(Number(plan.paidInstallments) || 0));
    const { installmentAmount } = computeInstallmentAmount(
      plan.totalAmount,
      count,
      plan.interestRatePercent || 0
    );
    const card = cardMap.get(plan.cardId);
    const cardName = card ? card.name : 'Tarjeta';
    const firstDue = new Date(plan.firstDueDate);

    for (let idx = 0; idx < count; idx++) {
      items.push({
        planId: plan.id,
        cardId: plan.cardId,
        cardName,
        description: plan.description,
        installmentNumber: idx + 1,
        totalInstallments: count,
        amount: installmentAmount,
        dueDate: addMonths(firstDue, idx).getTime(),
        isPaid: idx < paid,
      });
    }
  }

  return items.sort((a, b) => a.dueDate - b.dueDate);
}

export function calculateCardUtilization(
  card: CreditCard,
  plans: InstallmentPlan[],
  now: Date = new Date()
): {
  committedTotal: number;
  availableLimit: number;
  utilizationPercent: number;
  currentMonthStatementTotal: number;
  pendingCurrentCyclePlans: Array<{ plan: InstallmentPlan; installmentAmount: number }>;
} {
  const monthEndTs = endOfMonth(now).getTime();
  const cardPlans = plans.filter((p) => p.cardId === card.id);

  let committedTotal = 0;
  let currentMonthStatementTotal = 0;
  const pendingCurrentCyclePlans: Array<{ plan: InstallmentPlan; installmentAmount: number }> = [];

  for (const plan of cardPlans) {
    const count = Math.max(1, Math.floor(Number(plan.installmentsCount) || 1));
    const paid = Math.max(0, Math.floor(Number(plan.paidInstallments) || 0));
    const remainingCount = Math.max(0, count - paid);
    if (remainingCount === 0) continue;

    const { installmentAmount } = computeInstallmentAmount(
      plan.totalAmount,
      count,
      plan.interestRatePercent || 0
    );
    committedTotal += Math.round(installmentAmount * remainingCount * 100) / 100;

    // Next unpaid installment due date = addMonths(firstDueDate, paid)
    const nextDueTs = addMonths(new Date(plan.firstDueDate), paid).getTime();
    if (nextDueTs <= monthEndTs) {
      currentMonthStatementTotal += installmentAmount;
      pendingCurrentCyclePlans.push({ plan, installmentAmount });
    }
  }

  committedTotal = Math.round(committedTotal * 100) / 100;
  currentMonthStatementTotal = Math.round(currentMonthStatementTotal * 100) / 100;
  const limit = Math.max(0, Number(card.creditLimit) || 0);
  const availableLimit = Math.max(0, Math.round((limit - committedTotal) * 100) / 100);
  const utilizationPercent =
    limit > 0 ? Math.min(100, Math.round((committedTotal / limit) * 1000) / 10) : 0;

  return {
    committedTotal,
    availableLimit,
    utilizationPercent,
    currentMonthStatementTotal,
    pendingCurrentCyclePlans,
  };
}
