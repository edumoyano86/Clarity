import { type Firestore, collection, getDocs, addDoc } from 'firebase/firestore';
import { Categoria } from './definitions';

export const DEFAULT_CATEGORIES: Omit<Categoria, 'id'>[] = [
  {
    name: 'Alimentación y Super',
    icono: 'Utensils',
    classification: 'necesidad',
    budget: 150000,
  },
  {
    name: 'Vivienda y Alquiler',
    icono: 'Home',
    classification: 'necesidad',
    budget: 250000,
  },
  {
    name: 'Servicios e Impuestos',
    icono: 'Landmark',
    classification: 'necesidad',
    budget: 60000,
  },
  {
    name: 'Transporte y Nafta',
    icono: 'Car',
    classification: 'necesidad',
    budget: 45000,
  },
  {
    name: 'Salud y Farmacia',
    icono: 'HeartPulse',
    classification: 'necesidad',
    budget: 35000,
  },
  {
    name: 'Ocio y Salidas',
    icono: 'Film',
    classification: 'deseo',
    budget: 50000,
  },
  {
    name: 'Compras y Gustos',
    icono: 'ShoppingBag',
    classification: 'deseo',
    budget: 40000,
  },
  {
    name: 'Ahorro e Inversión',
    icono: 'PiggyBank',
    classification: 'ahorro',
    budget: 80000,
  },
];

/**
 * Checks if the user already has categories. If not, seeds the default recommended ones.
 */
export async function seedDefaultCategoriesIfEmpty(firestore: Firestore, userId: string): Promise<boolean> {
  try {
    const colRef = collection(firestore, 'users', userId, 'expenseCategories');
    const snap = await getDocs(colRef);
    if (snap.empty) {
      const promises = DEFAULT_CATEGORIES.map((cat) => addDoc(colRef, cat));
      await Promise.all(promises);
      return true;
    }
    return false;
  } catch (error) {
    console.error('Error al inicializar categorías por defecto:', error);
    return false;
  }
}

