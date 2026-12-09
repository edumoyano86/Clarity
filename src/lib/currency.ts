import type { Investment } from './definitions';
import type { PreferredCurrency } from './dollar-rate';

export type AssetNativeCurrency = 'ARS' | 'USD';
export type PortfolioCurrencyMode = 'native' | 'ARS' | 'USD';

const VALID_PREFERRED_CURRENCIES = new Set<PreferredCurrency>([
  'ARS',
  'USD',
  'EUR',
  'MXN',
  'CLP',
]);

const CURRENCY_LOCALES: Record<PreferredCurrency | AssetNativeCurrency, string> = {
  ARS: 'es-AR',
  USD: 'en-US',
  EUR: 'es-ES',
  MXN: 'es-MX',
  CLP: 'es-CL',
};

const SAFE_DEFAULT_DOLLAR_RATE = 1450;

export function normalizePreferredCurrency(raw?: string | null): PreferredCurrency {
  const upper = (raw || '').trim().toUpperCase() as PreferredCurrency;
  return VALID_PREFERRED_CURRENCIES.has(upper) ? upper : 'ARS';
}

/**
 * Resolves the natural trading/display currency for an investment:
 * - Crypto & direct US stocks -> USD
 * - CEDEARs (ratio > 1), Argentine tickers (.BA), and local funds -> ARS
 */
export function getAssetNativeCurrency(
  investment: Pick<Investment, 'assetType' | 'ratio' | 'symbol'>
): AssetNativeCurrency {
  if (investment.assetType === 'crypto') return 'USD';
  if (
    investment.assetType === 'fund' ||
    investment.assetType === 'plazo_fijo' ||
    investment.assetType === 'billetera_remunerada'
  ) {
    return 'ARS';
  }
  const symbolUpper = (investment.symbol || '').trim().toUpperCase();
  if ((investment.ratio && investment.ratio > 1) || symbolUpper.endsWith('.BA')) {
    return 'ARS';
  }
  return 'USD';
}

export function convertFromArs(
  amountArs: number,
  targetCurrency: PreferredCurrency,
  dollarRate: number
): number {
  const safeAmount = Number.isFinite(amountArs) ? amountArs : 0;
  const safeRate =
    Number.isFinite(dollarRate) && dollarRate > 0 ? dollarRate : SAFE_DEFAULT_DOLLAR_RATE;

  switch (targetCurrency) {
    case 'USD':
      return safeAmount / safeRate;
    case 'EUR':
      return safeAmount / (safeRate * 1.08);
    case 'MXN':
      return (safeAmount / safeRate) * 20;
    case 'CLP':
      return (safeAmount / safeRate) * 950;
    case 'ARS':
    default:
      return safeAmount;
  }
}

export function formatMoney(
  amount: number,
  currency: PreferredCurrency | AssetNativeCurrency = 'ARS',
  opts?: Intl.NumberFormatOptions
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const locale = CURRENCY_LOCALES[currency] || 'es-AR';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    ...opts,
  }).format(safeAmount);
}

export function formatArsInPreferred(
  amountArs: number,
  preferredCurrency: PreferredCurrency,
  dollarRate: number
): string {
  const converted = convertFromArs(amountArs, preferredCurrency, dollarRate);
  return formatMoney(converted, preferredCurrency);
}

export function formatAssetAmount(
  amountArs: number,
  asset: Pick<Investment, 'assetType' | 'ratio' | 'symbol'>,
  mode: PortfolioCurrencyMode,
  dollarRate: number
): { primary: string; secondary?: string; currency: AssetNativeCurrency } {
  const safeAmount = Number.isFinite(amountArs) ? amountArs : 0;
  const safeRate =
    Number.isFinite(dollarRate) && dollarRate > 0 ? dollarRate : SAFE_DEFAULT_DOLLAR_RATE;

  if (mode === 'ARS') {
    return {
      primary: formatMoney(safeAmount, 'ARS'),
      currency: 'ARS',
    };
  }

  if (mode === 'USD') {
    return {
      primary: formatMoney(safeAmount / safeRate, 'USD'),
      currency: 'USD',
    };
  }

  const nativeCurrency = getAssetNativeCurrency(asset);
  if (nativeCurrency === 'USD') {
    return {
      primary: formatMoney(safeAmount / safeRate, 'USD'),
      secondary: formatMoney(safeAmount, 'ARS'),
      currency: 'USD',
    };
  }

  return {
    primary: formatMoney(safeAmount, 'ARS'),
    secondary: formatMoney(safeAmount / safeRate, 'USD'),
    currency: 'ARS',
  };
}
