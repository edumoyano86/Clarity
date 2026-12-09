import { getAssetNativeCurrency } from './currency';
import type {
  Investment,
  InvestmentDividend,
  InvestmentTrade,
  PriceData,
  PriceHistory,
  RiskProfile,
} from './definitions';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function isFixedIncomeAsset(assetType: Investment['assetType']): boolean {
  return (
    assetType === 'fund' ||
    assetType === 'plazo_fijo' ||
    assetType === 'billetera_remunerada'
  );
}

export interface TnaAccrualResult {
  daysElapsed: number;
  dailyRate: number;
  accruedInterest: number;
  currentValue: number;
  projectedMaturityValue: number | null;
  daysToMaturity: number | null;
}

export function calculateTnaAccrual(
  principal: number,
  tnaPercent?: number,
  purchaseDateMs?: number,
  nowMs = Date.now(),
  maturityDateMs?: number
): TnaAccrualResult {
  const safePrincipal = Math.max(0, Number(principal) || 0);
  const safeTna = Math.max(0, Number(tnaPercent) || 0);
  const safePurchase = Number.isFinite(purchaseDateMs) ? Number(purchaseDateMs) : nowMs;
  const effectiveNow = maturityDateMs && maturityDateMs < nowMs ? maturityDateMs : nowMs;
  const daysElapsed = Math.max(0, Math.floor((effectiveNow - safePurchase) / MS_PER_DAY));
  const dailyRate = safeTna > 0 ? safeTna / 100 / 365 : 0;
  const accruedInterest = Math.round(safePrincipal * dailyRate * daysElapsed * 100) / 100;
  const currentValue = Math.round((safePrincipal + accruedInterest) * 100) / 100;

  let projectedMaturityValue: number | null = null;
  let daysToMaturity: number | null = null;
  if (maturityDateMs && maturityDateMs > safePurchase) {
    const totalTermDays = Math.max(1, Math.ceil((maturityDateMs - safePurchase) / MS_PER_DAY));
    projectedMaturityValue =
      Math.round(safePrincipal * (1 + dailyRate * totalTermDays) * 100) / 100;
    daysToMaturity = Math.ceil((maturityDateMs - nowMs) / MS_PER_DAY);
  }

  return {
    daysElapsed,
    dailyRate,
    accruedInterest,
    currentValue,
    projectedMaturityValue,
    daysToMaturity,
  };
}

export function getInvestmentCurrentValueArs(
  inv: Investment,
  currentPrices: PriceData,
  priceHistory?: PriceHistory,
  nowMs = Date.now()
): number {
  if (isFixedIncomeAsset(inv.assetType)) {
    return calculateTnaAccrual(
      inv.amount,
      inv.tna,
      inv.purchaseDate,
      nowMs,
      inv.maturityDate
    ).currentValue;
  }

  const priceKey = inv.assetType === 'crypto' ? inv.coinGeckoId || inv.id : inv.symbol;
  const ratio = inv.ratio || 1;
  const marketRaw = priceKey ? currentPrices[priceKey]?.price : undefined;
  if (typeof marketRaw === 'number' && Number.isFinite(marketRaw)) {
    return (inv.amount * marketRaw) / ratio;
  }

  if (inv.purchasePrice && inv.purchasePrice > 0) {
    return inv.amount * inv.purchasePrice;
  }

  if (priceKey && priceHistory) {
    const histMap = priceHistory.get(priceKey);
    if (histMap && histMap.size > 0) {
      const latest = Array.from(histMap.values()).pop();
      if (typeof latest === 'number') {
        return (inv.amount * latest) / ratio;
      }
    }
  }

  return 0;
}

export function getInvestmentCostBasisArs(
  inv: Investment,
  priceHistory?: PriceHistory
): number {
  if (isFixedIncomeAsset(inv.assetType)) {
    return Math.max(0, Number(inv.amount) || 0);
  }
  if (inv.purchasePrice && inv.purchasePrice > 0) {
    return inv.amount * inv.purchasePrice;
  }
  const priceKey = inv.assetType === 'crypto' ? inv.coinGeckoId || inv.id : inv.symbol;
  if (priceKey && priceHistory) {
    const dateStr = new Date(inv.purchaseDate).toISOString().split('T')[0];
    const histRaw = priceHistory.get(priceKey)?.get(dateStr);
    if (typeof histRaw === 'number' && histRaw > 0) {
      return (inv.amount * histRaw) / (inv.ratio || 1);
    }
  }
  return 0;
}

export interface PortfolioProSummary {
  totalInvestedArs: number;
  currentMarketValueArs: number;
  unrealizedPnlArs: number;
  realizedPnlArs: number;
  totalDividendsArs: number;
  totalTnaAccruedArs: number;
  totalReturnArs: number;
  totalReturnPct: number;
}

export function calculateRealizedVsUnrealizedSummary(
  investments: Investment[],
  currentPrices: PriceData,
  priceHistory: PriceHistory,
  trades: InvestmentTrade[] = [],
  dividends: InvestmentDividend[] = [],
  nowMs = Date.now()
): PortfolioProSummary {
  let totalInvestedArs = 0;
  let currentMarketValueArs = 0;
  let unrealizedPnlArs = 0;
  let totalTnaAccruedArs = 0;
  let embeddedRealizedFromHoldings = 0;

  for (const inv of investments) {
    if (isFixedIncomeAsset(inv.assetType)) {
      const accrual = calculateTnaAccrual(
        inv.amount,
        inv.tna,
        inv.purchaseDate,
        nowMs,
        inv.maturityDate
      );
      totalInvestedArs += inv.amount;
      currentMarketValueArs += accrual.currentValue;
      totalTnaAccruedArs += accrual.accruedInterest;
      unrealizedPnlArs += accrual.accruedInterest;
    } else {
      const currentVal = getInvestmentCurrentValueArs(inv, currentPrices, priceHistory, nowMs);
      const costBasis = getInvestmentCostBasisArs(inv, priceHistory);
      totalInvestedArs += costBasis;
      currentMarketValueArs += currentVal;
      if (costBasis > 0) {
        unrealizedPnlArs += currentVal - costBasis;
      }
      if (typeof inv.realizedPnlArs === 'number' && Number.isFinite(inv.realizedPnlArs)) {
        embeddedRealizedFromHoldings += inv.realizedPnlArs;
      }
    }
  }

  const tradesRealized = trades.reduce((sum, t) => sum + (Number(t.realizedPnlArs) || 0), 0);
  const realizedPnlArs = trades.length > 0 ? tradesRealized : embeddedRealizedFromHoldings;
  const totalDividendsArs = dividends.reduce((sum, d) => sum + (Number(d.amountArs) || 0), 0);
  const totalReturnArs = unrealizedPnlArs + realizedPnlArs + totalDividendsArs;
  const totalReturnPct = totalInvestedArs > 0 ? (totalReturnArs / totalInvestedArs) * 100 : 0;

  return {
    totalInvestedArs: Math.round(totalInvestedArs * 100) / 100,
    currentMarketValueArs: Math.round(currentMarketValueArs * 100) / 100,
    unrealizedPnlArs: Math.round(unrealizedPnlArs * 100) / 100,
    realizedPnlArs: Math.round(realizedPnlArs * 100) / 100,
    totalDividendsArs: Math.round(totalDividendsArs * 100) / 100,
    totalTnaAccruedArs: Math.round(totalTnaAccruedArs * 100) / 100,
    totalReturnArs: Math.round(totalReturnArs * 100) / 100,
    totalReturnPct: Math.round(totalReturnPct * 100) / 100,
  };
}

export interface PriceTargetAlertItem {
  investmentId: string;
  name: string;
  symbol: string;
  currency: 'ARS' | 'USD';
  currentPrice: number;
  targetPrice: number;
  direction: 'above' | 'below';
  distancePct: number;
  triggered: boolean;
}

export function evaluatePriceTargetAlerts(
  investments: Investment[],
  currentPrices: PriceData,
  dollarRate = 1450
): PriceTargetAlertItem[] {
  const safeDollar = dollarRate > 0 ? dollarRate : 1450;
  const alerts: PriceTargetAlertItem[] = [];

  for (const inv of investments) {
    if (isFixedIncomeAsset(inv.assetType) || !inv.targetPrice || inv.targetPrice <= 0) {
      continue;
    }
    const priceKey = inv.assetType === 'crypto' ? inv.coinGeckoId || inv.id : inv.symbol;
    const rawArs = priceKey ? currentPrices[priceKey]?.price : undefined;
    if (typeof rawArs !== 'number' || !Number.isFinite(rawArs) || rawArs <= 0) continue;

    const unitArs = rawArs / (inv.ratio || 1);
    const nativeCurrency = getAssetNativeCurrency(inv);
    const currentPrice = nativeCurrency === 'USD' ? unitArs / safeDollar : unitArs;
    const direction = inv.alertDirection || 'above';
    const triggered =
      direction === 'above' ? currentPrice >= inv.targetPrice : currentPrice <= inv.targetPrice;
    const distancePct =
      inv.targetPrice > 0 ? ((currentPrice - inv.targetPrice) / inv.targetPrice) * 100 : 0;

    alerts.push({
      investmentId: inv.id,
      name: inv.name,
      symbol: (inv.symbol || inv.name).toUpperCase(),
      currency: nativeCurrency,
      currentPrice: Math.round(currentPrice * 100) / 100,
      targetPrice: inv.targetPrice,
      direction,
      distancePct: Math.round(distancePct * 100) / 100,
      triggered,
    });
  }

  return alerts.sort((a, b) => Number(b.triggered) - Number(a.triggered));
}

export type RebalanceBucketKey = 'renta_fija' | 'acciones_cedears' | 'cripto';

export const RISK_PROFILE_TARGETS: Record<RiskProfile, Record<RebalanceBucketKey, number>> = {
  conservador: { renta_fija: 65, acciones_cedears: 25, cripto: 10 },
  moderado: { renta_fija: 35, acciones_cedears: 45, cripto: 20 },
  agresivo: { renta_fija: 15, acciones_cedears: 50, cripto: 35 },
};

export const REBALANCE_BUCKET_LABELS: Record<RebalanceBucketKey, string> = {
  renta_fija: 'Renta Fija / Fondos / TNA',
  acciones_cedears: 'Acciones & CEDEARs',
  cripto: 'Criptoactivos',
};

export interface RebalanceBucketStatus {
  bucket: RebalanceBucketKey;
  label: string;
  currentValueArs: number;
  currentPct: number;
  targetPct: number;
  driftPct: number;
  suggestedDeltaArs: number;
  action: 'comprar' | 'reducir' | 'equilibrado';
}

export function calculateRebalancingSuggestions(
  investments: Investment[],
  currentPrices: PriceData,
  riskProfile: RiskProfile = 'moderado',
  nowMs = Date.now()
): { totalValueArs: number; buckets: RebalanceBucketStatus[] } {
  const totals: Record<RebalanceBucketKey, number> = {
    renta_fija: 0,
    acciones_cedears: 0,
    cripto: 0,
  };

  for (const inv of investments) {
    const val = getInvestmentCurrentValueArs(inv, currentPrices, undefined, nowMs);
    if (isFixedIncomeAsset(inv.assetType)) {
      totals.renta_fija += val;
    } else if (inv.assetType === 'crypto') {
      totals.cripto += val;
    } else {
      totals.acciones_cedears += val;
    }
  }

  const totalValueArs = totals.renta_fija + totals.acciones_cedears + totals.cripto;
  const targets = RISK_PROFILE_TARGETS[riskProfile] || RISK_PROFILE_TARGETS.moderado;

  const buckets = (['renta_fija', 'acciones_cedears', 'cripto'] as RebalanceBucketKey[]).map(
    (bucket) => {
      const currentValueArs = totals[bucket];
      const currentPct = totalValueArs > 0 ? (currentValueArs / totalValueArs) * 100 : 0;
      const targetPct = targets[bucket];
      const driftPct = currentPct - targetPct;
      const targetArs = (totalValueArs * targetPct) / 100;
      const suggestedDeltaArs = Math.round(targetArs - currentValueArs);

      let action: 'comprar' | 'reducir' | 'equilibrado' = 'equilibrado';
      if (totalValueArs > 0 && driftPct <= -5) action = 'comprar';
      else if (totalValueArs > 0 && driftPct >= 5) action = 'reducir';

      return {
        bucket,
        label: REBALANCE_BUCKET_LABELS[bucket],
        currentValueArs: Math.round(currentValueArs * 100) / 100,
        currentPct: Math.round(currentPct * 10) / 10,
        targetPct,
        driftPct: Math.round(driftPct * 10) / 10,
        suggestedDeltaArs,
        action,
      };
    }
  );

  return { totalValueArs: Math.round(totalValueArs * 100) / 100, buckets };
}
