import type { Investment, PriceData, WalletAccount } from './definitions';
import { calculateTnaAccrual, isFixedIncomeAsset } from './investments-pro';

export interface AssetHoldingDetail {
  id: string;
  name: string;
  symbol: string;
  assetType: 'crypto' | 'stock' | 'fund' | 'wallet';
  amount: number;
  currentValueARS: number;
  currentValueUSD: number;
  sharePercent: number;
  riskTier: string;
  badgeColor: string;
  expectedReturnRate: number;
  volatilitySpread: number;
  explanation: string;
}

export type HorizonType = 'smart' | '20' | '25' | '30';

export function getAssetFinancialProfile(
  name: string,
  symbol: string,
  assetType: string
) {
  const text = `${name} ${symbol}`.toLowerCase();

  if (
    assetType === 'crypto' ||
    text.includes('btc') ||
    text.includes('bitcoin') ||
    text.includes('eth') ||
    text.includes('crypto')
  ) {
    return {
      riskTier: 'Alto Riesgo (Ciclos Halving)',
      badgeColor: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
      expectedReturnRate: 8.5,
      volatilitySpread: 0.35,
      explanation:
        'Bitcoin opera con ciclos de 4 años (subidas fuertes y correcciones de mercado). Retorno maduro anualizado prudente de 8.5%.',
    };
  }

  if (
    text.includes('vig') ||
    text.includes('dividend') ||
    text.includes('vym') ||
    text.includes('schd') ||
    text.includes('ko') ||
    text.includes('jnj')
  ) {
    return {
      riskTier: 'Moderado (Dividendos / Defensivo)',
      badgeColor: 'bg-blue-500/10 text-blue-600 border-blue-500/20',
      expectedReturnRate: 6.5,
      volatilitySpread: 0.18,
      explanation:
        'VIG invierte en empresas sólidas de dividendos crecientes. Enfoque defensivo con retorno histórico realista de 6.5% anual.',
    };
  }

  if (assetType === 'stock') {
    return {
      riskTier: 'Moderado (Renta Variable S&P 500)',
      badgeColor: 'bg-blue-500/10 text-blue-600 border-blue-500/20',
      expectedReturnRate: 8.0,
      volatilitySpread: 0.22,
      explanation:
        'Acciones de crecimiento diversificado con rendimiento histórico del 8.0% anual.',
    };
  }

  return {
    riskTier: 'Bajo Riesgo (Liquidez / Preservación)',
    badgeColor: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20',
    expectedReturnRate: 4.5,
    volatilitySpread: 0.08,
    explanation:
      'Instrumentos de liquidez inmediata enfocados en preservar capital (4.5% anual real).',
  };
}

export interface PortfolioCompositionSummary {
  totalRealValueARS: number;
  totalRealValueUSD: number;
  cryptoShare: number;
  stockShare: number;
  cashShare: number;
  weightedRate: number;
  portfolioVolatilityMultiplier: number;
  riskTier: string;
  riskBadgeColor: string;
  riskExplanation: string;
  holdings: AssetHoldingDetail[];
}

export function computePortfolioHoldings(
  investments: Investment[] | null | undefined,
  wallets: WalletAccount[] | null | undefined,
  currentPrices: PriceData,
  dollarRate: number,
  nowMs = Date.now()
): PortfolioCompositionSummary {
  let cryptoValARS = 0;
  let stockValARS = 0;
  let fundsValARS = 0;
  let walletsValARS = 0;
  const holdings: AssetHoldingDetail[] = [];
  const rate = dollarRate > 0 ? dollarRate : 1450;

  if (investments) {
    for (const inv of investments) {
      let valARS = 0;
      const profile = getAssetFinancialProfile(inv.name, inv.symbol || '', inv.assetType);

      if (isFixedIncomeAsset(inv.assetType)) {
        valARS = calculateTnaAccrual(
          inv.amount || 0,
          inv.tna,
          inv.purchaseDate,
          nowMs,
          inv.maturityDate
        ).currentValue;
        fundsValARS += valARS;
      } else if (inv.assetType === 'crypto') {
        const priceKey = inv.coinGeckoId || '';
        const currentPrice = currentPrices[priceKey]?.price;
        const unitPrice =
          typeof currentPrice === 'number' && currentPrice > 0
            ? currentPrice
            : inv.purchasePrice || 0;
        valARS = (inv.amount || 0) * unitPrice;
        cryptoValARS += valARS;
      } else if (inv.assetType === 'stock') {
        const symbolKey = inv.symbol || '';
        const ratio = inv.ratio || 1;
        const currentStockPrice = currentPrices[symbolKey]?.price;
        const unitPrice =
          typeof currentStockPrice === 'number' && currentStockPrice > 0
            ? currentStockPrice / ratio
            : inv.purchasePrice || 0;
        valARS = (inv.amount || 0) * unitPrice;
        stockValARS += valARS;
      }

      if (valARS > 0) {
        holdings.push({
          id: inv.id,
          name: inv.name,
          symbol: inv.symbol || inv.name,
          assetType:
            inv.assetType === 'crypto'
              ? 'crypto'
              : inv.assetType === 'stock'
                ? 'stock'
                : 'fund',
          amount: inv.amount,
          currentValueARS: Math.round(valARS),
          currentValueUSD: Math.round((valARS / rate) * 10) / 10,
          sharePercent: 0,
          riskTier: profile.riskTier,
          badgeColor: profile.badgeColor,
          expectedReturnRate: profile.expectedReturnRate,
          volatilitySpread: profile.volatilitySpread,
          explanation: profile.explanation,
        });
      }
    }
  }

  if (wallets) {
    for (const w of wallets) {
      const bal = w.balance || 0;
      if (bal > 0) {
        walletsValARS += bal;
        const profile = getAssetFinancialProfile(w.name, w.type, 'fund');
        holdings.push({
          id: w.id,
          name: w.name,
          symbol: w.type.toUpperCase(),
          assetType: 'wallet',
          amount: bal,
          currentValueARS: Math.round(bal),
          currentValueUSD: Math.round((bal / rate) * 10) / 10,
          sharePercent: 0,
          riskTier: profile.riskTier,
          badgeColor: profile.badgeColor,
          expectedReturnRate: profile.expectedReturnRate,
          volatilitySpread: profile.volatilitySpread,
          explanation: profile.explanation,
        });
      }
    }
  }

  const totalRealValueARS = Math.round(
    cryptoValARS + stockValARS + fundsValARS + walletsValARS
  );
  const totalRealValueUSD = Math.round(totalRealValueARS / rate);

  holdings.forEach((h) => {
    h.sharePercent =
      totalRealValueARS > 0 ? Math.round((h.currentValueARS / totalRealValueARS) * 100) : 0;
  });
  holdings.sort((a, b) => b.currentValueARS - a.currentValueARS);

  const cryptoShare = totalRealValueARS > 0 ? cryptoValARS / totalRealValueARS : 0;
  const stockShare = totalRealValueARS > 0 ? stockValARS / totalRealValueARS : 0;
  const lowRiskShare =
    totalRealValueARS > 0 ? (fundsValARS + walletsValARS) / totalRealValueARS : 1;

  let weightedRate = 7.0;
  if (totalRealValueARS > 0 && holdings.length > 0) {
    const sumWeighted = holdings.reduce(
      (sum, h) => sum + h.expectedReturnRate * (h.currentValueARS / totalRealValueARS),
      0
    );
    weightedRate = Math.round(sumWeighted * 10) / 10;
  }

  const portfolioVolatilityMultiplier = 0.15 + cryptoShare * 0.25 + stockShare * 0.1;

  let riskTier = 'Moderado (Defensivo & Crecimiento)';
  let riskBadgeColor = 'text-blue-500 border-blue-500/30';
  let riskExplanation =
    'Tu cartera equilibra dividendos estables (VIG), reserva de liquidez y exposición selectiva a Bitcoin.';

  if (cryptoShare >= 0.5) {
    riskTier = 'Alto Riesgo (Mayoría Cripto)';
    riskBadgeColor = 'text-amber-500 border-amber-500/30';
    riskExplanation =
      'Predominancia en Bitcoin. Mayor aceleración en mercados alcistas con oscilaciones en correcciones de ciclo.';
  } else if (lowRiskShare >= 0.6) {
    riskTier = 'Conservador (Preservación & Renta Fija)';
    riskBadgeColor = 'text-emerald-500 border-emerald-500/30';
    riskExplanation =
      'Patrimonio concentrado en liquidez y renta fija con resultados altamente predecibles.';
  }

  return {
    totalRealValueARS,
    totalRealValueUSD,
    cryptoShare: Math.round(cryptoShare * 100),
    stockShare: Math.round(stockShare * 100),
    cashShare: Math.round(lowRiskShare * 100),
    weightedRate,
    portfolioVolatilityMultiplier,
    riskTier,
    riskBadgeColor,
    riskExplanation,
    holdings,
  };
}
