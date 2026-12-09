/**
 * Utility to fetch and cache the live USD/ARS exchange rate from DolarApi
 * across supported Argentine market rates (Blue, MEP, CCL, Oficial, Cripto).
 */

export type DollarType = 'blue' | 'mep' | 'ccl' | 'oficial' | 'crypto';
export type PreferredCurrency = 'ARS' | 'USD' | 'EUR' | 'MXN' | 'CLP';

export const DOLLAR_TYPE_LABELS: Record<DollarType, string> = {
  blue: 'Dólar Blue',
  mep: 'Dólar MEP',
  ccl: 'Dólar CCL',
  oficial: 'Dólar Oficial',
  crypto: 'Dólar Cripto',
};

const DOLARAPI_ENDPOINTS: Record<DollarType, string> = {
  blue: 'https://dolarapi.com/v1/dolares/blue',
  mep: 'https://dolarapi.com/v1/dolares/bolsa',
  ccl: 'https://dolarapi.com/v1/dolares/contadoconliqui',
  oficial: 'https://dolarapi.com/v1/dolares/oficial',
  crypto: 'https://dolarapi.com/v1/dolares/cripto',
};

const CACHE_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_FALLBACK_RATE = 1450;

const rateCache = new Map<DollarType, { rate: number; timestamp: number }>();

export function normalizeDollarType(raw?: string | null): DollarType {
  const key = (raw || '').trim().toLowerCase();
  if (key === 'mep' || key === 'bolsa') return 'mep';
  if (key === 'ccl' || key === 'contadoconliqui') return 'ccl';
  if (key === 'oficial') return 'oficial';
  if (key === 'crypto' || key === 'cripto' || key === 'usdt') return 'crypto';
  return 'blue';
}

export function getDolarApiEndpoint(dollarType: DollarType): string {
  return DOLARAPI_ENDPOINTS[dollarType] || DOLARAPI_ENDPOINTS.blue;
}

export async function fetchDollarRate(dollarType: DollarType = 'blue'): Promise<number> {
  const normalizedType = normalizeDollarType(dollarType);
  const now = Date.now();
  const cached = rateCache.get(normalizedType);

  if (cached && now - cached.timestamp < CACHE_DURATION_MS) {
    return cached.rate;
  }

  try {
    const res = await fetch(getDolarApiEndpoint(normalizedType), {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      const rate = data.venta || data.compra;
      if (typeof rate === 'number' && rate > 0) {
        rateCache.set(normalizedType, { rate, timestamp: now });
        return rate;
      }
    }
  } catch (error) {
    console.warn(`Error al consultar DolarApi (${normalizedType}), usando cotización de respaldo:`, error);
  }

  return cached?.rate || DEFAULT_FALLBACK_RATE;
}
