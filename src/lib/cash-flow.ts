import {
  Transaction,
  Account,
  RecurringTransaction,
  CreditCard,
  InstallmentPlan,
  CashFlowForecast,
  CashFlowStatus,
} from './definitions';
import { generateInstallmentSchedule } from './credit-cards';
import { endOfMonth, differenceInCalendarDays, startOfMonth } from 'date-fns';

export interface CalculateCashFlowOptions {
  transactions: Transaction[];
  accounts: Account[];
  recurring: RecurringTransaction[];
  creditCards?: CreditCard[];
  installmentPlans?: InstallmentPlan[];
  now?: Date;
  targetSavingsPercent?: number; // e.g. 0.20 for 20%
}

/**
 * Calcula la proyección de flujo de caja hasta el final del mes actual
 * y determina el límite de gasto diario seguro para no caer en déficit ni incumplir compromisos.
 */
export function calculateCashFlowForecast({
  transactions,
  accounts,
  recurring,
  creditCards = [],
  installmentPlans = [],
  now = new Date(),
  targetSavingsPercent = 0.20,
}: CalculateCashFlowOptions): CashFlowForecast {
  const currentMonthStart = startOfMonth(now);
  const currentMonthEnd = endOfMonth(now);
  const nowTimestamp = now.getTime();
  const endOfMonthTimestamp = currentMonthEnd.getTime();

  // 1. Balance Líquido Real Actual (todo el historial hasta hoy)
  const totalIngresos = transactions
    .filter(t => t.type === 'ingreso')
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const totalGastosYPagos = transactions
    .filter(t => t.type === 'gasto' || t.type === 'pago')
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const currentLiquidBalance = totalIngresos - totalGastosYPagos;

  // 2. Días restantes en el mes (incluyendo el día de hoy)
  const daysDiff = differenceInCalendarDays(currentMonthEnd, now);
  const daysRemainingInMonth = Math.max(1, daysDiff + 1);

  // 3. Cuentas y deudas pendientes con vencimiento en este mes o ya vencidas
  const pendingAccountsThisMonth = accounts.filter(acc => {
    if (acc.status === 'pagada') return false;
    // Cuentas vencidas o que vencen hasta fin de mes
    return acc.dueDate <= endOfMonthTimestamp;
  });

  const remainingCommittedBills = pendingAccountsThisMonth.reduce((sum, acc) => {
    const pendingAmount = Math.max(0, (Number(acc.amount) || 0) - (Number(acc.paidAmount) || 0));
    return sum + pendingAmount;
  }, 0);

  // 4. Transacciones recurrentes programadas que vencen entre hoy y fin de mes
  let remainingRecurringExpenses = 0;
  let expectedRemainingIncomes = 0;

  recurring.forEach(rec => {
    if (rec.active === false) return;
    const nextDate = Number(rec.nextDate) || 0;
    // Si la fecha cae dentro de lo que resta del mes (o venció recientemente y no se ejecutó)
    if (nextDate >= currentMonthStart.getTime() && nextDate <= endOfMonthTimestamp) {
      if (rec.type === 'gasto') {
        remainingRecurringExpenses += Number(rec.amount) || 0;
      } else if (rec.type === 'ingreso') {
        expectedRemainingIncomes += Number(rec.amount) || 0;
      }
    }
  });

  // 4b. Cuotas de tarjeta de crédito impagas que vencen hasta fin del mes en curso
  const scheduledInstallments =
    installmentPlans.length > 0
      ? generateInstallmentSchedule(installmentPlans, creditCards)
      : [];
  const remainingCardInstallments = scheduledInstallments
    .filter((inst) => !inst.isPaid && inst.dueDate <= endOfMonthTimestamp)
    .reduce((sum, inst) => sum + (Number(inst.amount) || 0), 0);

  const totalCommittedObligations =
    remainingCommittedBills + remainingRecurringExpenses + remainingCardInstallments;

  // 5. Ingresos del mes actual para estimar la meta de ahorro
  const currentMonthIncomes = transactions
    .filter(t => t.type === 'ingreso' && t.date >= currentMonthStart.getTime() && t.date <= endOfMonthTimestamp)
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const estimatedTotalMonthlyIncome = currentMonthIncomes + expectedRemainingIncomes;
  const targetSavings = Math.round(estimatedTotalMonthlyIncome * targetSavingsPercent);

  // 6. Saldo proyectado a fin de mes
  const projectedMonthEndBalance = currentLiquidBalance + expectedRemainingIncomes - totalCommittedObligations;
  const isProjectedDeficit = projectedMonthEndBalance < 0;

  // 7. Gasto diario seguro
  // Si contemplando la meta de ahorro sobra dinero, calculamos con colchón.
  // Si no, calculamos el límite estricto para no quedar en negativo (saldo $0).
  const availableWithSavings = projectedMonthEndBalance - targetSavings;
  let safeDailySpend = 0;

  if (availableWithSavings > 0) {
    safeDailySpend = Math.max(0, Math.floor(availableWithSavings / daysRemainingInMonth));
  } else if (projectedMonthEndBalance > 0) {
    safeDailySpend = Math.max(0, Math.floor(projectedMonthEndBalance / daysRemainingInMonth));
  } else {
    safeDailySpend = 0;
  }

  // 8. Determinar Estado y Diagnóstico
  let status: CashFlowStatus = 'surplus';
  let statusMessage = '';

  if (isProjectedDeficit) {
    status = 'danger';
    statusMessage = `Alerta de Déficit: Tus cuentas y débitos pendientes ($${totalCommittedObligations.toLocaleString('es-AR')}) superan tus fondos previstos. Te faltarán aprox. $${Math.abs(projectedMonthEndBalance).toLocaleString('es-AR')} al cierre del mes.`;
  } else if (projectedMonthEndBalance < targetSavings || safeDailySpend < 5000) {
    status = 'tight';
    statusMessage = `Presupuesto Ajustado: Llegarás a fin de mes cubriendo tus cuentas, pero con poco margen para ahorro. Tu límite seguro es de $${safeDailySpend.toLocaleString('es-AR')} por día.`;
  } else {
    status = 'surplus';
    statusMessage = `Flujo Saludable: Cubres todos tus compromisos del mes y puedes gastar hasta $${safeDailySpend.toLocaleString('es-AR')} por día manteniendo tu meta de ahorro.`;
  }

  return {
    currentLiquidBalance,
    expectedRemainingIncomes,
    remainingCommittedBills,
    remainingRecurringExpenses,
    remainingCardInstallments,
    totalCommittedObligations,
    projectedMonthEndBalance,
    daysRemainingInMonth,
    safeDailySpend,
    status,
    statusMessage,
    targetSavings,
    isProjectedDeficit,
  };
}

