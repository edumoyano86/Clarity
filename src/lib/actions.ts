'use server';

import { generateSavingsSuggestions } from '@/ai/flows/savings-suggestions';
import { db } from '@/firebase/server';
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

    const [transactionsSnap, categoriesSnap] = await Promise.all([
      db.collection(`users/${userId}/transactions`).get(),
      db.collection(`users/${userId}/expenseCategories`).get(),
    ]);

    const gastos = transactionsSnap.docs.map(doc => doc.data() as Transaction).filter(t => t.type === 'gasto');
    const categorias = categoriesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Categoria));

    if (gastos.length === 0) {
      return { suggestions: ["No tienes suficientes datos de gastos para generar sugerencias."] };
    }
    
    const categoryMap = new Map(categorias.map(c => [c.id, c.name]));

    const spendingData = gastos.reduce((acc, gasto) => {
        if (!gasto.categoryId) return acc;
        const categoryName = categoryMap.get(gasto.categoryId) || 'Desconocido';
        if (!acc[categoryName]) {
            acc[categoryName] = 0;
        }
        acc[categoryName] += gasto.amount;
        return acc;
    }, {} as Record<string, number>);

    const spendingDataString = Object.entries(spendingData)
        .map(([category, amount]) => `${category}: $${amount.toFixed(2)}`)
        .join(', ');

    const totalSpent = gastos.reduce((sum, gasto) => sum + gasto.amount, 0);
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
