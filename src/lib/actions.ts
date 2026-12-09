'use server';

import { subDays } from 'date-fns';
import { generateSavingsSuggestions } from '@/ai/flows/savings-suggestions';
import { db } from '@/firebase/server';
import type { MonthlySummaryDoc } from '@/lib/monthly-summaries';
import { verifyFirebaseIdToken } from '@/lib/sentinel/apiAuth';
import type { Categoria, Transaction } from './definitions';

export async function getSavingsSuggestionsAction(userId: string, idToken?: string) {
  try {
    if (!userId || typeof userId !== 'string' || userId.trim() === '') {
      return { suggestions: ["Identificador de usuario inválido."] };
    }

    if (!idToken || typeof idToken !== 'string') {
      return { suggestions: ["Sesión no autenticada. Inicia sesión nuevamente."] };
    }

    const decoded = await verifyFirebaseIdToken(idToken).catch(() => null);
    if (!decoded || decoded.uid !== userId) {
      return { suggestions: ["Acceso no autorizado para este usuario."] };
    }

    const ninetyDaysAgoMs = subDays(new Date(), 90).getTime();
    const [summariesSnap, categoriesSnap] = await Promise.all([
      db.collection(`users/${userId}/monthlySummaries`).limit(6).get(),
      db.collection(`users/${userId}/expenseCategories`).get(),
    ]);

    const categorias = categoriesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Categoria));
    const categoryMap = new Map(categorias.map(c => [c.id, c.name]));
    const spendingData: Record<string, number> = {};
    let totalSpent = 0;

    if (!summariesSnap.empty) {
      const recentSummaries = summariesSnap.docs
        .map((d) => ({ monthKey: d.id, ...(d.data() as Partial<MonthlySummaryDoc>) }))
        .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
        .slice(0, 3);

      for (const summary of recentSummaries) {
        totalSpent += Number(summary.totalGastos) || 0;
        const byCat = summary.byCategory || {};
        for (const [catId, amount] of Object.entries(byCat)) {
          const catName =
            catId === '__sin_categoria__'
              ? 'Varios'
              : categoryMap.get(catId) || 'Desconocido';
          spendingData[catName] = (spendingData[catName] || 0) + (Number(amount) || 0);
        }
      }
    } else {
      const transactionsSnap = await db
        .collection(`users/${userId}/transactions`)
        .where('date', '>=', ninetyDaysAgoMs)
        .limit(300)
        .get();

      const gastos = transactionsSnap.docs
        .map((doc) => doc.data() as Transaction)
        .filter((t) => t.type === 'gasto');

      for (const gasto of gastos) {
        totalSpent += gasto.amount;
        if (!gasto.categoryId) continue;
        const categoryName = categoryMap.get(gasto.categoryId) || 'Desconocido';
        spendingData[categoryName] = (spendingData[categoryName] || 0) + gasto.amount;
      }
    }

    if (totalSpent <= 0 && Object.keys(spendingData).length === 0) {
      return { suggestions: ["No tienes suficientes datos de gastos para generar sugerencias."] };
    }

    const spendingDataString = Object.entries(spendingData)
        .map(([category, amount]) => `${category}: $${amount.toFixed(2)}`)
        .join(', ');

    const topCategories = Object.entries(spendingData)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([category]) => category);

    const result = await generateSavingsSuggestions({
      spendingData: spendingDataString,
      totalSpent,
      topCategories,
    });
    
    return result;
  } catch (error) {
    console.error('Error generating savings suggestions:', error);
    return { suggestions: ["Hubo un error al generar sugerencias. Inténtalo de nuevo."] };
  }
}
