import { format, startOfMonth, subMonths } from 'date-fns';
import { es } from 'date-fns/locale';
import type { NativeCurrency, Transaction } from './definitions';

export const NATIVE_CURRENCIES: readonly NativeCurrency[] = ['ARS', 'USD', 'EUR', 'USDT'];

export const NATIVE_CURRENCY_LABELS: Record<NativeCurrency, string> = {
  ARS: 'ARS ($)',
  USD: 'USD (US$)',
  EUR: 'EUR (€)',
  USDT: 'USDT (Tether)',
};

export type ComparisonLensMode = 'nominal' | 'ipc_adjusted' | 'constant_usd';

const VALID_NATIVE_CURRENCIES = new Set<NativeCurrency>(NATIVE_CURRENCIES);
const FX_PREFIX_REGEX = /^\s*\[FX:([0-9]+(?:[.,][0-9]+)?)\s+(ARS|USD|EUR|USDT)\s*@\s*([0-9]+(?:[.,][0-9]+)?)\]\s*/i;

/**
 * Índice IPC de referencia mensual Argentina (base 2024-01 = 100) y tipo de cambio histórico
 * orientativo para la vista comparativa (solo lectura; nunca altera valores guardados).
 */
export const AR_IPC_MONTHLY_SERIES: Record<string, { cpiIndex: number; usdRate: number }> = {
  '2024-01': { cpiIndex: 100.0, usdRate: 1190 },
  '2024-02': { cpiIndex: 113.2, usdRate: 1085 },
  '2024-03': { cpiIndex: 125.7, usdRate: 1015 },
  '2024-04': { cpiIndex: 136.7, usdRate: 1040 },
  '2024-05': { cpiIndex: 142.4, usdRate: 1215 },
  '2024-06': { cpiIndex: 149.0, usdRate: 1350 },
  '2024-07': { cpiIndex: 155.0, usdRate: 1370 },
  '2024-08': { cpiIndex: 161.5, usdRate: 1315 },
  '2024-09': { cpiIndex: 167.2, usdRate: 1235 },
  '2024-10': { cpiIndex: 171.7, usdRate: 1190 },
  '2024-11': { cpiIndex: 175.8, usdRate: 1120 },
  '2024-12': { cpiIndex: 180.5, usdRate: 1185 },
  '2025-01': { cpiIndex: 184.5, usdRate: 1220 },
  '2025-02': { cpiIndex: 188.9, usdRate: 1230 },
  '2025-03': { cpiIndex: 195.8, usdRate: 1300 },
  '2025-04': { cpiIndex: 201.3, usdRate: 1210 },
  '2025-05': { cpiIndex: 204.3, usdRate: 1170 },
  '2025-06': { cpiIndex: 207.6, usdRate: 1215 },
  '2025-07': { cpiIndex: 211.5, usdRate: 1295 },
  '2025-08': { cpiIndex: 215.5, usdRate: 1345 },
  '2025-09': { cpiIndex: 220.0, usdRate: 1390 },
  '2025-10': { cpiIndex: 224.8, usdRate: 1410 },
  '2025-11': { cpiIndex: 229.5, usdRate: 1430 },
  '2025-12': { cpiIndex: 234.6, usdRate: 1445 },
  '2026-01': { cpiIndex: 239.3, usdRate: 1450 },
  '2026-02': { cpiIndex: 244.1, usdRate: 1450 },
  '2026-03': { cpiIndex: 249.0, usdRate: 1450 },
  '2026-04': { cpiIndex: 253.8, usdRate: 1450 },
  '2026-05': { cpiIndex: 258.5, usdRate: 1450 },
  '2026-06': { cpiIndex: 263.2, usdRate: 1450 },
  '2026-07': { cpiIndex: 267.9, usdRate: 1450 },
  '2026-08': { cpiIndex: 272.4, usdRate: 1450 },
  '2026-09': { cpiIndex: 277.0, usdRate: 1450 },
  '2026-10': { cpiIndex: 281.6, usdRate: 1450 },
  '2026-11': { cpiIndex: 286.1, usdRate: 1450 },
  '2026-12': { cpiIndex: 290.7, usdRate: 1450 },
};

const SORTED_SERIES_KEYS = Object.keys(AR_IPC_MONTHLY_SERIES).sort();

export function normalizeNativeCurrency(raw?: string | null): NativeCurrency {
  const upper = (raw || '').trim().toUpperCase() as NativeCurrency;
  return VALID_NATIVE_CURRENCIES.has(upper) ? upper : 'ARS';
}

export function getExchangeRateToArs(currency: NativeCurrency, dollarRate: number): number {
  const safeDollar = Number.isFinite(dollarRate) && dollarRate > 0 ? dollarRate : 1450;
  switch (currency) {
    case 'USD':
    case 'USDT':
      return Math.round(safeDollar * 100) / 100;
    case 'EUR':
      return Math.round(safeDollar * 1.08 * 100) / 100;
    case 'ARS':
    default:
      return 1;
  }
}

export function convertNativeToArs(
  originalAmount: number,
  currency: NativeCurrency,
  exchangeRate: number
): number {
  const safeAmount = Number.isFinite(originalAmount) ? originalAmount : 0;
  if (currency === 'ARS') return Math.round(safeAmount * 100) / 100;
  const safeRate = Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 1450;
  return Math.round(safeAmount * safeRate * 100) / 100;
}

export function formatNativeMoney(amount: number, currency: NativeCurrency = 'ARS'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'USDT') {
    const formatted = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
    return `USDT ${formatted}`;
  }
  const locale = currency === 'ARS' ? 'es-AR' : currency === 'EUR' ? 'es-ES' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

/**
 * Codifica moneda nativa y tipo de cambio dentro del campo `notes` permitido por `firestore.rules`
 * (`isValidTransaction` permite `currency` y `notes`, evitando campos extra rechazados por las reglas).
 */
export function encodeTransactionFxNotes(
  originalAmount: number,
  currency: NativeCurrency,
  exchangeRate: number,
  userNotes?: string
): string | undefined {
  const cleanNotes = (userNotes || '').replace(FX_PREFIX_REGEX, '').trim();
  if (currency === 'ARS') {
    return cleanNotes || undefined;
  }
  const safeOrig = Math.round((Number(originalAmount) || 0) * 10000) / 10000;
  const safeRate = Math.round((Number(exchangeRate) || 1) * 100) / 100;
  const prefix = `[FX:${safeOrig} ${currency} @ ${safeRate}]`;
  return cleanNotes ? `${prefix} ${cleanNotes}`.slice(0, 990) : prefix;
}

export interface ParsedTransactionFxMeta {
  currency: NativeCurrency;
  originalAmount: number;
  exchangeRate: number;
  cleanNotes: string;
  isForeign: boolean;
}

export function parseTransactionFxMeta(
  tx: Pick<Transaction, 'amount' | 'currency' | 'notes'>
): ParsedTransactionFxMeta {
  const rawNotes = typeof tx.notes === 'string' ? tx.notes : '';
  const match = rawNotes.match(FX_PREFIX_REGEX);
  const declaredCurrency = normalizeNativeCurrency(tx.currency);

  if (match) {
    const originalAmount = parseFloat(match[1].replace(',', '.'));
    const parsedCurrency = normalizeNativeCurrency(match[2]);
    const exchangeRate = parseFloat(match[3].replace(',', '.'));
    const cleanNotes = rawNotes.replace(FX_PREFIX_REGEX, '').trim();
    const isForeign =
      parsedCurrency !== 'ARS' &&
      Number.isFinite(originalAmount) &&
      originalAmount > 0 &&
      Number.isFinite(exchangeRate) &&
      exchangeRate > 0;
    return {
      currency: isForeign ? parsedCurrency : 'ARS',
      originalAmount: isForeign ? originalAmount : tx.amount,
      exchangeRate: isForeign ? exchangeRate : 1,
      cleanNotes,
      isForeign,
    };
  }

  return {
    currency: declaredCurrency,
    originalAmount: tx.amount,
    exchangeRate: 1,
    cleanNotes: rawNotes.trim(),
    isForeign: false,
  };
}

export function getMonthMacroReference(
  monthKey: string,
  currentDollarRate = 1450
): { cpiIndex: number; usdRate: number } {
  const exact = AR_IPC_MONTHLY_SERIES[monthKey];
  if (exact) return exact;

  const firstKey = SORTED_SERIES_KEYS[0];
  const lastKey = SORTED_SERIES_KEYS[SORTED_SERIES_KEYS.length - 1];
  if (monthKey < firstKey) {
    return AR_IPC_MONTHLY_SERIES[firstKey];
  }

  const lastEntry = AR_IPC_MONTHLY_SERIES[lastKey];
  const [lastYear, lastMonth] = lastKey.split('-').map(Number);
  const [targetYear, targetMonth] = monthKey.split('-').map(Number);
  const diffMonths = Math.max(0, (targetYear - lastYear) * 12 + (targetMonth - lastMonth));
  // Extrapolate moderately (+1.6% monthly) for future dates beyond 2026-12
  return {
    cpiIndex: Math.round(lastEntry.cpiIndex * Math.pow(1.016, diffMonths) * 10) / 10,
    usdRate: Number.isFinite(currentDollarRate) && currentDollarRate > 0 ? currentDollarRate : lastEntry.usdRate,
  };
}

export interface MonthlyComparisonPoint {
  monthKey: string;
  label: string;
  nominalIngresos: number;
  nominalGastos: number;
  nominalNeto: number;
  displayIngresos: number;
  displayGastos: number;
  displayNeto: number;
  adjustmentFactor: number;
  referenceRate: number;
}

/**
 * Construye una serie histórica comparativa de solo lectura (últimos N meses).
 * Nunca modifica ni reescribe transacciones reales: en `nominal` factor = 1;
 * en `ipc_adjusted` expresa meses anteriores a poder adquisitivo del mes actual;
 * en `constant_usd` expresa cada mes en USD al tipo de cambio histórico del mes.
 */
export function buildMonthlyComparisonSeries(
  transactions: Transaction[],
  options: {
    monthsBack?: number;
    lens?: ComparisonLensMode;
    currentDollarRate?: number;
    now?: Date;
  } = {}
): MonthlyComparisonPoint[] {
  const monthsBack = Math.max(2, Math.min(24, options.monthsBack ?? 6));
  const lens: ComparisonLensMode = options.lens ?? 'nominal';
  const currentDollarRate =
    Number.isFinite(options.currentDollarRate) && (options.currentDollarRate || 0) > 0
      ? Number(options.currentDollarRate)
      : 1450;
  const anchorDate = startOfMonth(options.now ?? new Date());
  const currentMonthKey = format(anchorDate, 'yyyy-MM');
  const currentMacro = getMonthMacroReference(currentMonthKey, currentDollarRate);

  const buckets = new Map<string, { ingresos: number; gastos: number; label: string }>();
  const orderedKeys: string[] = [];

  for (let i = monthsBack - 1; i >= 0; i--) {
    const monthDate = subMonths(anchorDate, i);
    const key = format(monthDate, 'yyyy-MM');
    orderedKeys.push(key);
    buckets.set(key, {
      ingresos: 0,
      gastos: 0,
      label: format(monthDate, 'MMM yy', { locale: es }),
    });
  }

  for (const tx of transactions) {
    if (!tx || !Number.isFinite(tx.date)) continue;
    const key = format(new Date(tx.date), 'yyyy-MM');
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (tx.type === 'ingreso') {
      bucket.ingresos += Number(tx.amount) || 0;
    } else if (tx.type === 'gasto' || tx.type === 'pago') {
      bucket.gastos += Number(tx.amount) || 0;
    }
  }

  return orderedKeys.map((key, idx) => {
    const bucket = buckets.get(key)!;
    const macro = getMonthMacroReference(key, currentDollarRate);
    const isLatestMonth = idx === orderedKeys.length - 1;
    const effectiveRate = isLatestMonth ? currentDollarRate : macro.usdRate;

    let adjustmentFactor = 1;
    let displayIngresos = bucket.ingresos;
    let displayGastos = bucket.gastos;

    if (lens === 'ipc_adjusted') {
      adjustmentFactor = currentMacro.cpiIndex / Math.max(1, macro.cpiIndex);
      displayIngresos = Math.round(bucket.ingresos * adjustmentFactor);
      displayGastos = Math.round(bucket.gastos * adjustmentFactor);
    } else if (lens === 'constant_usd') {
      adjustmentFactor = 1 / Math.max(1, effectiveRate);
      displayIngresos = Math.round((bucket.ingresos / Math.max(1, effectiveRate)) * 100) / 100;
      displayGastos = Math.round((bucket.gastos / Math.max(1, effectiveRate)) * 100) / 100;
    }

    return {
      monthKey: key,
      label: bucket.label,
      nominalIngresos: Math.round(bucket.ingresos * 100) / 100,
      nominalGastos: Math.round(bucket.gastos * 100) / 100,
      nominalNeto: Math.round((bucket.ingresos - bucket.gastos) * 100) / 100,
      displayIngresos,
      displayGastos,
      displayNeto: Math.round((displayIngresos - displayGastos) * 100) / 100,
      adjustmentFactor: Math.round(adjustmentFactor * 1000) / 1000,
      referenceRate: effectiveRate,
    };
  });
}
