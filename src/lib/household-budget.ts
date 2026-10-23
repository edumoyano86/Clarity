import { SharedSpace, SharedExpense } from './definitions';

export interface HouseholdContribution {
  uid: string;
  name: string;
  amount: number;
}

export interface HouseholdCategoryBudget {
  category: string;
  allocated: number;
  spent: number;
  icon?: string;
}

export interface HouseholdBudgetSummary {
  totalContributions: number;
  totalExpenses: number;
  remainingPool: number;
  savingsRatePercent: number;
  budgetExecutionPercent: number;
  memberContributions: HouseholdContribution[];
  categoryBreakdown: HouseholdCategoryBudget[];
}

export const DEFAULT_HOUSEHOLD_CATEGORIES = [
  { name: 'Alquiler y Expensas', defaultBudget: 450000, icon: 'Home' },
  { name: 'Supermercado y Alimentos', defaultBudget: 350000, icon: 'ShoppingCart' },
  { name: 'Servicios (Luz, Gas, Agua, Internet)', defaultBudget: 90000, icon: 'Zap' },
  { name: 'Colegio y Educación de Hijos', defaultBudget: 150000, icon: 'GraduationCap' },
  { name: 'Salud y Farmacia Familiar', defaultBudget: 60000, icon: 'HeartPulse' },
  { name: 'Mantenimiento del Hogar', defaultBudget: 50000, icon: 'Wrench' },
];

/**
 * Calcula el resumen consolidado de la economía del hogar
 */
export function calculateHouseholdBudgetSummary(
  space: SharedSpace,
  expenses: SharedExpense[],
  contributions: Record<string, number> = {}
): HouseholdBudgetSummary {
  // 1. Aportes de los miembros
  const memberContributions: HouseholdContribution[] = space.members.map((m) => {
    const amount = Number(contributions[m.uid]) || 0;
    return {
      uid: m.uid,
      name: m.displayName || m.email,
      amount,
    };
  });

  const totalContributions = memberContributions.reduce((sum, c) => sum + c.amount, 0);

  // 2. Gastos compartidos de la casa
  const totalExpenses = expenses.reduce((sum, e) => sum + (Number(e.totalAmount) || 0), 0);

  // 3. Saldo y tasas
  const remainingPool = totalContributions - totalExpenses;
  const savingsRatePercent = totalContributions > 0
    ? Math.max(0, Math.round((remainingPool / totalContributions) * 100))
    : 0;

  const budgetExecutionPercent = totalContributions > 0
    ? Math.min(100, Math.round((totalExpenses / totalContributions) * 100))
    : (totalExpenses > 0 ? 100 : 0);

  // 4. Desglose por categorías del hogar
  const categoryMap: Record<string, number> = {};
  expenses.forEach((e) => {
    // Clasificación heurística o por categoría asignada
    const cat = e.categoryId || categorizeExpenseDescription(e.description);
    categoryMap[cat] = (categoryMap[cat] || 0) + Number(e.totalAmount);
  });

  const categoryBreakdown: HouseholdCategoryBudget[] = DEFAULT_HOUSEHOLD_CATEGORIES.map((c) => {
    const spent = categoryMap[c.name] || 0;
    return {
      category: c.name,
      allocated: c.defaultBudget,
      spent,
      icon: c.icon,
    };
  });

  // Agregar categorías personalizadas que no estén en la lista por defecto
  Object.entries(categoryMap).forEach(([catName, spent]) => {
    const exists = categoryBreakdown.some((c) => c.category.toLowerCase() === catName.toLowerCase());
    if (!exists) {
      categoryBreakdown.push({
        category: catName,
        allocated: spent,
        spent,
        icon: 'Receipt',
      });
    }
  });

  return {
    totalContributions,
    totalExpenses,
    remainingPool,
    savingsRatePercent,
    budgetExecutionPercent,
    memberContributions,
    categoryBreakdown,
  };
}

function categorizeExpenseDescription(desc: string): string {
  const d = desc.toLowerCase();
  if (d.includes('alquiler') || d.includes('expensa') || d.includes('depto') || d.includes('casa')) return 'Alquiler y Expensas';
  if (d.includes('super') || d.includes('coto') || d.includes('carrefour') || d.includes('verduleria') || d.includes('comida') || d.includes('dia')) return 'Supermercado y Alimentos';
  if (d.includes('luz') || d.includes('gas') || d.includes('edenor') || d.includes('metrogas') || d.includes('internet') || d.includes('fibertel') || d.includes('agua') || d.includes('aysa')) return 'Servicios (Luz, Gas, Agua, Internet)';
  if (d.includes('colegio') || d.includes('escuela') || d.includes('jardin') || d.includes('cuota') || d.includes('ingles')) return 'Colegio y Educación de Hijos';
  if (d.includes('farmacia') || d.includes('farmacity') || d.includes('remedio') || d.includes('medico') || d.includes('pediatra')) return 'Salud y Farmacia Familiar';
  return 'Mantenimiento del Hogar';
}

