import { Transaction, Account, SavingsGoal } from './definitions';

export interface ClarityScorePillar {
  name: string;
  score: number;
  maxScore: number;
  status: 'excellent' | 'good' | 'fair' | 'needs_work';
  description: string;
}

export interface ClarityScoreResult {
  totalScore: number; // 0 - 1000
  tierName: string;
  tierBadge: string;
  tierColor: string;
  pillars: {
    emergencyFund: ClarityScorePillar;
    debtControl: ClarityScorePillar;
    budgetDiscipline: ClarityScorePillar;
    consistency: ClarityScorePillar;
  };
  recommendations: string[];
}

export function calculateClarityScore(params: {
  balance: number;
  totalIngresos: number;
  totalGastos: number;
  pendingDebt: number;
  savingsGoalsCount: number;
  transactionsCount: number;
}): ClarityScoreResult {
  const {
    balance,
    totalIngresos,
    totalGastos,
    pendingDebt,
    savingsGoalsCount,
    transactionsCount,
  } = params;

  // 1. Pilar: Fondo de Emergencia (250 pts máx)
  // Ideal: 3 a 6 meses de gastos cubiertos en liquidez
  const monthlyExpenses = Math.max(totalGastos, 10000);
  const monthsCovered = balance > 0 ? balance / monthlyExpenses : 0;
  let emergencyScore = 0;
  if (monthsCovered >= 3) emergencyScore = 250;
  else if (monthsCovered >= 1.5) emergencyScore = 180;
  else if (monthsCovered >= 0.5) emergencyScore = 100;
  else if (balance > 0) emergencyScore = 50;

  // 2. Pilar: Control de Endeudamiento (250 pts máx)
  let debtScore = 0;
  if (pendingDebt <= 0) {
    debtScore = 250;
  } else {
    const debtRatio = totalIngresos > 0 ? pendingDebt / totalIngresos : 1;
    if (debtRatio <= 0.2) debtScore = 200;
    else if (debtRatio <= 0.5) debtScore = 140;
    else if (debtRatio <= 1.0) debtScore = 80;
    else debtScore = 30;
  }

  // 3. Pilar: Disciplina Presupuestaria y Ahorro (250 pts máx)
  let budgetScore = 0;
  const savingsAmount = Math.max(0, totalIngresos - totalGastos);
  const savingsRate = totalIngresos > 0 ? (savingsAmount / totalIngresos) * 100 : 0;
  if (savingsRate >= 20) budgetScore += 150;
  else if (savingsRate >= 10) budgetScore += 90;
  else if (savingsRate > 0) budgetScore += 50;

  if (totalGastos <= totalIngresos && totalIngresos > 0) {
    budgetScore += 100; // Superávit mensual
  }

  // 4. Pilar: Constancia y Registro Activo (250 pts máx)
  let consistencyScore = 0;
  if (transactionsCount >= 15) consistencyScore += 150;
  else if (transactionsCount >= 5) consistencyScore += 90;
  else if (transactionsCount > 0) consistencyScore += 40;

  if (savingsGoalsCount > 0) consistencyScore += 100; // Tiene metas activas definidas

  // Total consolidado
  const totalScore = Math.min(
    1000,
    Math.round(emergencyScore + debtScore + budgetScore + consistencyScore)
  );

  // Tiers
  let tierName = 'Iniciador Financiero';
  let tierBadge = '🥉 Bronce';
  let tierColor = '#CD7F32';

  if (totalScore >= 850) {
    tierName = 'Maestro de la Libertad';
    tierBadge = '💎 Diamante';
    tierColor = '#00B4D8';
  } else if (totalScore >= 650) {
    tierName = 'Estratega Financiero';
    tierBadge = '🥇 Oro';
    tierColor = '#FFB703';
  } else if (totalScore >= 400) {
    tierName = 'Ahorrador en Construcción';
    tierBadge = '🥈 Plata';
    tierColor = '#A8DADC';
  }

  // Recomendaciones accionables
  const recommendations: string[] = [];
  if (emergencyScore < 180) {
    recommendations.push(
      'Construye tu fondo de emergencia: intenta reservar al menos 3 meses de tus gastos fijos.'
    );
  }
  if (debtScore < 200) {
    recommendations.push(
      'Aplica el método Bola de Nieve en Cuentas para liquidar primero tus pasivos de menor saldo.'
    );
  }
  if (budgetScore < 180) {
    recommendations.push(
      'Aumenta tu tasa de ahorro hacia el 20% recortando gastos en la categoría de Deseos.'
    );
  }
  if (savingsGoalsCount === 0) {
    recommendations.push(
      'Define al menos 1 meta de ahorro en tu panel para darle un propósito claro a tu dinero.'
    );
  }

  if (recommendations.length === 0) {
    recommendations.push(
      '¡Tu salud financiera es sobresaliente! Es un excelente momento para diversificar en Inversiones.'
    );
  }

  return {
    totalScore,
    tierName,
    tierBadge,
    tierColor,
    pillars: {
      emergencyFund: {
        name: 'Fondo de Emergencia',
        score: emergencyScore,
        maxScore: 250,
        status: emergencyScore >= 200 ? 'excellent' : emergencyScore >= 120 ? 'good' : 'fair',
        description: `${monthsCovered.toFixed(1)} meses de gastos cubiertos`,
      },
      debtControl: {
        name: 'Control de Deudas',
        score: debtScore,
        maxScore: 250,
        status: debtScore >= 200 ? 'excellent' : debtScore >= 120 ? 'good' : 'fair',
        description: pendingDebt === 0 ? 'Sin deudas activas' : `Deuda pendiente: $${pendingDebt.toLocaleString('es-AR')}`,
      },
      budgetDiscipline: {
        name: 'Regla 50/30/20 y Ahorro',
        score: budgetScore,
        maxScore: 250,
        status: budgetScore >= 200 ? 'excellent' : budgetScore >= 120 ? 'good' : 'fair',
        description: `Tasa de ahorro actual: ${savingsRate.toFixed(1)}%`,
      },
      consistency: {
        name: 'Constancia y Metas',
        score: consistencyScore,
        maxScore: 250,
        status: consistencyScore >= 200 ? 'excellent' : consistencyScore >= 120 ? 'good' : 'fair',
        description: `${transactionsCount} movimientos y ${savingsGoalsCount} metas activas`,
      },
    },
    recommendations,
  };
}

