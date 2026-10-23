import { Transaction, MoneyLeakItem, MoneyLeakCategory } from './definitions';
import { subDays } from 'date-fns';

export interface MoneyLeaksAnalysis {
  totalMonthlyLeakAmount: number;
  totalAnnualProjectedLeak: number;
  savingsPotentialAnnual: number;
  antExpenses: MoneyLeakItem[];
  subscriptions: MoneyLeakItem[];
  topImpactLeak: MoneyLeakItem | null;
}

const SUBSCRIPTION_KEYWORDS = [
  { keyword: 'netflix', title: 'Netflix', icon: 'Tv' },
  { keyword: 'spotify', title: 'Spotify', icon: 'Music' },
  { keyword: 'youtube', title: 'YouTube Premium', icon: 'Play' },
  { keyword: 'disney', title: 'Disney+', icon: 'Film' },
  { keyword: 'prime', title: 'Amazon Prime', icon: 'ShoppingBag' },
  { keyword: 'max', title: 'HBO / Max', icon: 'Tv' },
  { keyword: 'hbo', title: 'HBO', icon: 'Tv' },
  { keyword: 'apple', title: 'Apple Services / iCloud', icon: 'Cloud' },
  { keyword: 'icloud', title: 'iCloud Storage', icon: 'Cloud' },
  { keyword: 'gimnasio', title: 'Gimnasio / Fitness', icon: 'Dumbbell' },
  { keyword: 'gym', title: 'Gimnasio', icon: 'Dumbbell' },
  { keyword: 'chatgpt', title: 'OpenAI ChatGPT', icon: 'Sparkles' },
  { keyword: 'google one', title: 'Google One Almacenamiento', icon: 'Cloud' },
  { keyword: 'star+', title: 'Star+', icon: 'Tv' },
];

const ANT_EXPENSE_PATTERNS: {
  category: MoneyLeakCategory;
  categoryLabel: string;
  icon: string;
  keywords: string[];
  maxAmountThreshold: number; // Monto máximo para considerarse gasto hormiga
  suggestion: string;
}[] = [
  {
    category: 'coffee_cafeteria',
    categoryLabel: 'Café & Panadería al paso',
    icon: 'Coffee',
    keywords: ['café', 'cafe', 'starbucks', 'havanna', 'panaderia', 'panadería', 'medialuna', 'croissant', 'espresso'],
    maxAmountThreshold: 9000,
    suggestion: 'Preparar café en termo 2 o 3 días por semana puede ahorrarte más del 50% de este gasto.',
  },
  {
    category: 'kiosco_snacks',
    categoryLabel: 'Kiosco & Golosinas',
    icon: 'Candy',
    keywords: ['kiosco', 'kiosko', 'golosina', 'alfajor', 'chicle', 'chocolate', 'gaseosa', 'snack', 'cigarrillo', 'tabaco'],
    maxAmountThreshold: 6000,
    suggestion: 'Comprar snacks o bebidas en pack cerrado en el supermercado reduce el costo unitario a la tercera parte.',
  },
  {
    category: 'delivery_fastfood',
    categoryLabel: 'Delivery & PedidosYa',
    icon: 'UtensilsCrossed',
    keywords: ['pedidosya', 'rappi', 'delivery', 'mcdonald', 'burger', 'mostaza', 'empanada', 'pizza al paso'],
    maxAmountThreshold: 22000,
    suggestion: 'Planificar comidas de fin de semana o cocinar porciones extras para congelar evita pedidos de emergencia.',
  },
  {
    category: 'rides_uber',
    categoryLabel: 'Uber & Taxis Cortos',
    icon: 'Car',
    keywords: ['uber', 'cabify', 'didi', 'taxi', 'remis'],
    maxAmountThreshold: 15000,
    suggestion: 'Para distancias menores a 15 cuadras o trayectos combinables con transporte público, caminar ahorra dinero y suma salud.',
  },
  {
    category: 'micro_purchases',
    categoryLabel: 'Microcompras Impulsivas',
    icon: 'ShoppingBag',
    keywords: ['bazar', 'chucheria', 'regalo', 'baratija'],
    maxAmountThreshold: 8000,
    suggestion: 'Aplica la regla de las 48 horas antes de comprar objetos pequeños no esenciales.',
  },
];

/**
 * Analiza transacciones para detectar gastos hormiga repetitivos y suscripciones fijas.
 */
export function analyzeMoneyLeaks(
  transactions: Transaction[],
  daysHorizon: number = 30
): MoneyLeaksAnalysis {
  const cutoff = subDays(new Date(), daysHorizon).getTime();

  // Filtrar gastos dentro del horizonte temporal
  const recentExpenses = transactions.filter(
    (t) => t.type === 'gasto' && t.date >= cutoff
  );

  const detectedSubsMap = new Map<string, {
    keywordConfig: typeof SUBSCRIPTION_KEYWORDS[0];
    txs: Transaction[];
    total: number;
  }>();

  const detectedAntsMap = new Map<MoneyLeakCategory, {
    patternConfig: typeof ANT_EXPENSE_PATTERNS[0];
    txs: Transaction[];
    total: number;
  }>();

  // 1. Clasificar transacciones
  recentExpenses.forEach((tx) => {
    const desc = (tx.description || '').toLowerCase();
    const amount = Number(tx.amount) || 0;
    if (amount <= 0) return;

    // Verificar si es suscripción
    let matchedSub = false;
    for (const sub of SUBSCRIPTION_KEYWORDS) {
      if (desc.includes(sub.keyword)) {
        matchedSub = true;
        const entry = detectedSubsMap.get(sub.keyword) || {
          keywordConfig: sub,
          txs: [],
          total: 0,
        };
        entry.txs.push(tx);
        entry.total += amount;
        detectedSubsMap.set(sub.keyword, entry);
        break;
      }
    }

    if (matchedSub) return;

    // Verificar si es gasto hormiga
    for (const pattern of ANT_EXPENSE_PATTERNS) {
      const matchKeyword = pattern.keywords.some((k) => desc.includes(k));
      if (matchKeyword && amount <= pattern.maxAmountThreshold) {
        const entry = detectedAntsMap.get(pattern.category) || {
          patternConfig: pattern,
          txs: [],
          total: 0,
        };
        entry.txs.push(tx);
        entry.total += amount;
        detectedAntsMap.set(pattern.category, entry);
        break;
      }
    }
  });

  // 2. Construir lista de suscripciones
  const subscriptions: MoneyLeakItem[] = [];
  detectedSubsMap.forEach((entry, keyword) => {
    const monthlyTotal = entry.total;
    const annualProjected = monthlyTotal * 12;

    subscriptions.push({
      id: `sub_${keyword}`,
      title: entry.keywordConfig.title,
      category: 'subscriptions',
      categoryLabel: 'Suscripción / Streaming',
      icon: entry.keywordConfig.icon,
      count30d: entry.txs.length,
      monthlyTotal,
      annualProjected,
      isSubscription: true,
      frequencyDescription: `${entry.txs.length} ${entry.txs.length === 1 ? 'pago' : 'pagos'} en el mes`,
      savingsSuggestion: `Si no utilizas este servicio con frecuencia semanal, considera pausar la suscripción durante los meses de menor uso.`,
      detectedTransactions: entry.txs.map((t) => ({
        description: t.description || entry.keywordConfig.title,
        amount: Number(t.amount) || 0,
        date: t.date,
      })),
    });
  });

  // 3. Construir lista de gastos hormiga
  const antExpenses: MoneyLeakItem[] = [];
  detectedAntsMap.forEach((entry, catKey) => {
    // Solo consideramos fuga si ocurrió al menos 2 veces en el mes o suma más de $5.000
    if (entry.txs.length >= 2 || entry.total >= 5000) {
      const monthlyTotal = entry.total;
      const annualProjected = monthlyTotal * 12;
      const avgPerTx = Math.round(monthlyTotal / entry.txs.length);

      antExpenses.push({
        id: `ant_${catKey}`,
        title: entry.patternConfig.categoryLabel,
        category: catKey,
        categoryLabel: entry.patternConfig.categoryLabel,
        icon: entry.patternConfig.icon,
        count30d: entry.txs.length,
        monthlyTotal,
        annualProjected,
        isSubscription: false,
        frequencyDescription: `${entry.txs.length} compras ($${avgPerTx.toLocaleString('es-AR')} prom/compra)`,
        savingsSuggestion: entry.patternConfig.suggestion,
        detectedTransactions: entry.txs.map((t) => ({
          description: t.description,
          amount: Number(t.amount) || 0,
          date: t.date,
        })),
      });
    }
  });

  // Ordenar de mayor a menor impacto anual
  subscriptions.sort((a, b) => b.monthlyTotal - a.monthlyTotal);
  antExpenses.sort((a, b) => b.monthlyTotal - a.monthlyTotal);

  const totalMonthlySubs = subscriptions.reduce((sum, s) => sum + s.monthlyTotal, 0);
  const totalMonthlyAnts = antExpenses.reduce((sum, a) => sum + a.monthlyTotal, 0);
  const totalMonthlyLeakAmount = totalMonthlySubs + totalMonthlyAnts;
  const totalAnnualProjectedLeak = totalMonthlyLeakAmount * 12;

  // Ahorro potencial si se optimiza el 50% de los gastos hormiga y el 30% de suscripciones
  const savingsPotentialAnnual = Math.round((totalMonthlyAnts * 0.5 + totalMonthlySubs * 0.3) * 12);

  const allLeaks = [...antExpenses, ...subscriptions].sort((a, b) => b.monthlyTotal - a.monthlyTotal);
  const topImpactLeak = allLeaks.length > 0 ? allLeaks[0] : null;

  return {
    totalMonthlyLeakAmount,
    totalAnnualProjectedLeak,
    savingsPotentialAnnual,
    antExpenses,
    subscriptions,
    topImpactLeak,
  };
}

