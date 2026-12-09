import type { Categoria, Transaction, WalletAccount } from './definitions';

export interface MerchantLearnedEntry {
  categoryCounts: Record<string, number>;
  walletCounts: Record<string, number>;
  totalHits: number;
}

export type MerchantLearningIndex = Record<string, MerchantLearnedEntry>;

export interface AutoCategorizationSuggestion {
  categoryId: string;
  categoryName: string;
  walletId?: string;
  walletName?: string;
  source: 'history' | 'heuristic';
  confidence: number;
}

const NOISE_PREFIXES =
  /^(?:pago\s+en|compra\s+en|debito\s+automatico|transferencia\s+a|consumo|mercado\s*pago\s*-?|galicia\s*-?|santander\s*-?|brubank\s*-?|uala\s*-?)\s*/gi;

const HEURISTIC_RULES: Array<{
  pattern: RegExp;
  categoryKeywords: string[];
}> = [
  {
    pattern: /\b(coto|carrefour|jumbo|disco|vea|dia|changomas|walmart|supermercado|verduleria|carniceria|panaderia|almacen)\b/i,
    categoryKeywords: ['supermercado', 'alimentos', 'comida', 'hogar'],
  },
  {
    pattern: /\b(uber|cabify|didi|sube|nafta|ypf|shell|axion|peaje|colectivo|tren|estacionamiento|transporte)\b/i,
    categoryKeywords: ['transporte', 'movilidad', 'auto', 'combustible'],
  },
  {
    pattern: /\b(farmacity|farmacia|osde|swiss medical|galeno|clinica|medico|hospital|odontolog|salud)\b/i,
    categoryKeywords: ['salud', 'farmacia', 'bienestar'],
  },
  {
    pattern: /\b(edenor|edesur|metrogas|aysa|fibertel|personal|movistar|claro|telecentro|luz|gas|agua|internet|expensas|alquiler)\b/i,
    categoryKeywords: ['servicios', 'hogar', 'alquiler', 'vivienda'],
  },
  {
    pattern: /\b(rappi|pedidosya|pedidos ya|mcdonalds|burger|starbucks|cafe|cafeteria|restaurante|bar|delivery|pizza|helado)\b/i,
    categoryKeywords: ['ocio', 'salidas', 'restaurantes', 'comida', 'delivery'],
  },
  {
    pattern: /\b(netflix|spotify|youtube|disney|hbo|max|prime|steam|apple|google|openai|chatgpt|chatgpt|suscripcion)\b/i,
    categoryKeywords: ['suscripciones', 'entretenimiento', 'ocio', 'digital'],
  },
];

export function normalizeMerchantKey(description: string): string {
  const cleaned = (description || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(NOISE_PREFIXES, '')
    .replace(/\b\d+\b/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';
  return cleaned.split(' ').filter((w) => w.length >= 2).slice(0, 3).join(' ');
}

function pickTopKey(counts: Record<string, number>): { key: string; hits: number } | null {
  let bestKey = '';
  let bestHits = 0;
  for (const [k, v] of Object.entries(counts)) {
    if (v > bestHits) {
      bestKey = k;
      bestHits = v;
    }
  }
  return bestKey ? { key: bestKey, hits: bestHits } : null;
}

export function buildMerchantLearningIndex(
  transactions: Transaction[]
): MerchantLearningIndex {
  const index: MerchantLearningIndex = {};

  for (const tx of transactions) {
    if (!tx || tx.type !== 'gasto') continue;
    const key = normalizeMerchantKey(tx.description);
    if (!key) continue;
    if (!tx.categoryId && !tx.walletId) continue;

    if (!index[key]) {
      index[key] = { categoryCounts: {}, walletCounts: {}, totalHits: 0 };
    }
    const entry = index[key];
    entry.totalHits += 1;
    if (tx.categoryId) {
      entry.categoryCounts[tx.categoryId] = (entry.categoryCounts[tx.categoryId] || 0) + 1;
    }
    if (tx.walletId) {
      entry.walletCounts[tx.walletId] = (entry.walletCounts[tx.walletId] || 0) + 1;
    }
  }

  return index;
}

export function suggestCategoryAndWallet(
  description: string,
  index: MerchantLearningIndex,
  categories: Categoria[],
  wallets: WalletAccount[] = []
): AutoCategorizationSuggestion | null {
  if (!description || !categories.length) return null;
  const normalized = normalizeMerchantKey(description);
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));

  // 1. Exact or prefix/partial match from user's historical transactions
  if (normalized) {
    let matchedEntry = index[normalized];
    let exactMatch = Boolean(matchedEntry);

    if (!matchedEntry) {
      const candidateKey = Object.keys(index).find(
        (k) =>
          (normalized.includes(k) || k.includes(normalized)) &&
          Math.min(k.length, normalized.length) >= 4
      );
      if (candidateKey) {
        matchedEntry = index[candidateKey];
        exactMatch = false;
      }
    }

    if (matchedEntry) {
      const topCat = pickTopKey(matchedEntry.categoryCounts);
      const cat = topCat ? categoryMap.get(topCat.key) : undefined;
      const topWallet = pickTopKey(matchedEntry.walletCounts);
      const wallet = topWallet ? walletMap.get(topWallet.key) : undefined;

      if (cat) {
        return {
          categoryId: cat.id,
          categoryName: cat.name,
          walletId: wallet?.id,
          walletName: wallet?.name,
          source: 'history',
          confidence: Math.min(0.98, (exactMatch ? 0.72 : 0.6) + topCat!.hits * 0.08),
        };
      }
    }
  }

  // 2. Fallback to curated Argentine merchant heuristics
  for (const rule of HEURISTIC_RULES) {
    if (!rule.pattern.test(description)) continue;
    const matchedCat = categories.find((cat) => {
      const cname = cat.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return rule.categoryKeywords.some((kw) => cname.includes(kw));
    });
    if (matchedCat) {
      return {
        categoryId: matchedCat.id,
        categoryName: matchedCat.name,
        source: 'heuristic',
        confidence: 0.65,
      };
    }
  }

  return null;
}
