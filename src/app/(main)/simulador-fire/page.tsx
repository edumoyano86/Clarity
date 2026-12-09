'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  TrendingUp,
  Flame,
  ShieldCheck,
  CheckCircle2,
  Zap,
  RefreshCw,
  PieChart,
  ChevronDown,
  ChevronUp,
  DollarSign,
  Coffee,
  Plane,
  Sparkles,
  Award,
  Info,
  Calendar,
} from 'lucide-react';
import { useFirestore, useUser, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import { Investment, WalletAccount, Transaction, PriceData } from '@/lib/definitions';
import { getCryptoPrices } from '@/ai/flows/crypto-prices';
import { getStockPrices } from '@/ai/flows/stock-prices';
import { useUserPreferences } from '@/context/user-preferences-context';
import { calculateTnaAccrual, isFixedIncomeAsset } from '@/lib/investments-pro';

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

type HorizonType = 'smart' | '20' | '25' | '30';

// Perfil financiero realista y fundamentado para cada clase de activo
const getAssetFinancialProfile = (name: string, symbol: string, assetType: string) => {
  const text = `${name} ${symbol}`.toLowerCase();

  // 1. Criptomonedas / Bitcoin (BTC)
  // Realidad: Retorno maduro a largo plazo de 8.0% - 8.5% anual con alta ciclicidad de halving (NO 18% plano irreal)
  if (assetType === 'crypto' || text.includes('btc') || text.includes('bitcoin') || text.includes('eth') || text.includes('crypto')) {
    return {
      riskTier: 'Alto Riesgo (Ciclos Halving)',
      badgeColor: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
      expectedReturnRate: 8.5,
      volatilitySpread: 0.35,
      explanation: 'Bitcoin opera con ciclos de 4 años (subidas fuertes y correcciones de mercado). Retorno maduro anualizado prudente de 8.5%.',
    };
  }

  // 2. ETFs de Dividendos / Renta Defensiva (VIG, VYM, SCHD, KO, JNJ, etc.)
  // Realidad: VIG rinde históricamente entre 6.0% y 7.0% anual total return con dividendos reinvertidos (NO 10% irreal)
  if (text.includes('vig') || text.includes('dividend') || text.includes('vym') || text.includes('schd') || text.includes('ko') || text.includes('jnj')) {
    return {
      riskTier: 'Moderado (Dividendos / Defensivo)',
      badgeColor: 'bg-blue-500/10 text-blue-600 border-blue-500/20',
      expectedReturnRate: 6.5,
      volatilitySpread: 0.18,
      explanation: 'VIG invierte en empresas sólidas de dividendos crecientes. Enfoque defensivo con retorno histórico realista de 6.5% anual.',
    };
  }

  // 3. ETFs y Acciones de Crecimiento Amplio (S&P 500, SPY, VOO, QQQ, etc.)
  if (assetType === 'stock') {
    return {
      riskTier: 'Moderado (Renta Variable S&P 500)',
      badgeColor: 'bg-blue-500/10 text-blue-600 border-blue-500/20',
      expectedReturnRate: 8.0,
      volatilitySpread: 0.22,
      explanation: 'Acciones de crecimiento diversificado con rendimiento histórico del 8.0% anual.',
    };
  }

  // 4. Fondos Comunes 24/7, Billeteras remuneradas, Money Market
  return {
    riskTier: 'Bajo Riesgo (Liquidez / Preservación)',
    badgeColor: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20',
    expectedReturnRate: 4.5,
    volatilitySpread: 0.08,
    explanation: 'Instrumentos de liquidez inmediata enfocados en preservar capital (4.5% anual real).',
  };
};

export default function SimuladorFirePage() {
  const { user } = useUser();
  const firestore = useFirestore();

  // 1. Inversiones reales de Firestore
  const investmentsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'users', user.uid, 'investments'), orderBy('purchaseDate', 'asc'));
  }, [firestore, user]);
  const { data: investments } = useCollection<Investment>(investmentsQuery);

  // 2. Billeteras / liquidez de Firestore
  const walletsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'wallets');
  }, [firestore, user]);
  const { data: wallets } = useCollection<WalletAccount>(walletsQuery);

  // 3. Transacciones recientes para cruzar el ritmo real de ahorro y gasto
  const transactionsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'users', user.uid, 'transactions'), orderBy('date', 'desc'));
  }, [firestore, user]);
  const { data: transactions } = useCollection<Transaction>(transactionsQuery);

  // Moneda: Por defecto en ARS (la moneda en que el usuario tiene sus registros reales), con switch a USD
  const [showInArs, setShowInArs] = useState<boolean>(true);
  const { dollarRate, dollarLabel } = useUserPreferences();
  const [currentPrices, setCurrentPrices] = useState<PriceData>({});
  const [isLoadingPrices, setIsLoadingPrices] = useState(false);
  const [showHoldingsDetail, setShowHoldingsDetail] = useState(false);
  const [horizon, setHorizon] = useState<HorizonType>('smart');
  const [chartMode, setChartMode] = useState<'cone' | 'single'>('cone');

  // Variables financieras del simulador
  // Almacenadas en ARS de base para reflejar la realidad del usuario sin conversiones distorsionadas
  const [netWorthARS, setNetWorthARS] = useState<number>(157271);
  const [monthlyContributionARS, setMonthlyContributionARS] = useState<number>(18000);
  const [annualReturnRate, setAnnualReturnRate] = useState<number>(7.0);
  const [desiredMonthlyExpensesARS, setDesiredMonthlyExpensesARS] = useState<number>(71100);
  const [currentAge, setCurrentAge] = useState<number>(30);
  const [isSynced, setIsSynced] = useState(false);

  // Cargar cotizaciones de mercado en tiempo real
  useEffect(() => {
    if (!investments || investments.length === 0) return;

    let isMounted = true;
    const fetchMarketData = async () => {
      setIsLoadingPrices(true);
      try {
        const cryptoAssets = investments.filter((i) => i.assetType === 'crypto' && i.coinGeckoId);
        const stockAssets = investments.filter((i) => i.assetType === 'stock' && i.symbol);

        const cryptoIds = [...new Set(cryptoAssets.map((i) => i.coinGeckoId!))];
        const stockSymbols = [...new Set(stockAssets.map((i) => i.symbol!))];

        const idsToFetch = [...cryptoIds];
        if (stockSymbols.length > 0 && !idsToFetch.includes('tether')) {
          idsToFetch.push('tether');
        }

        let fetched: PriceData = {};
        let usdtRate = dollarRate || 1450;

        if (idsToFetch.length > 0) {
          try {
            const cryptoPrices = await getCryptoPrices({ ids: idsToFetch });
            fetched = { ...fetched, ...cryptoPrices };
            if (cryptoPrices['tether']?.price) {
              usdtRate = cryptoPrices['tether'].price;
            }
          } catch (e) {
            console.warn('Simulador FIRE: Carga parcial de cripto:', e);
          }
        }

        for (const symbol of stockSymbols) {
          try {
            const stockRes = await getStockPrices({ symbol });
            if (stockRes[symbol]?.price) {
              fetched[symbol] = { price: stockRes[symbol].price * usdtRate };
            }
          } catch (e) {
            console.warn(`Simulador FIRE: Cotización para ${symbol}:`, e);
          }
        }

        if (isMounted) {
          setCurrentPrices(fetched);
        }
      } catch (err) {
        console.warn('Simulador FIRE: Error obteniendo cotizaciones:', err);
      } finally {
        if (isMounted) setIsLoadingPrices(false);
      }
    };

    fetchMarketData();
  }, [investments, dollarRate]);

  // 4. Análisis de la Cartera Real del Usuario con Modelado Realista
  const portfolioAnalysis = useMemo(() => {
    let cryptoValARS = 0;
    let stockValARS = 0;
    let fundsValARS = 0;
    let walletsValARS = 0;
    const holdings: AssetHoldingDetail[] = [];
    const rate = dollarRate > 0 ? dollarRate : 1450;

    if (investments) {
      investments.forEach((inv) => {
        let valARS = 0;
        const profile = getAssetFinancialProfile(inv.name, inv.symbol || '', inv.assetType);

        if (isFixedIncomeAsset(inv.assetType)) {
          valARS = calculateTnaAccrual(
            inv.amount || 0,
            inv.tna,
            inv.purchaseDate,
            Date.now(),
            inv.maturityDate
          ).currentValue;
          fundsValARS += valARS;
        } else if (inv.assetType === 'crypto') {
          const priceKey = inv.coinGeckoId || '';
          const currentPrice = currentPrices[priceKey]?.price;
          const unitPrice = (typeof currentPrice === 'number' && currentPrice > 0)
            ? currentPrice
            : (inv.purchasePrice || 0);

          valARS = (inv.amount || 0) * unitPrice;
          cryptoValARS += valARS;
        } else if (inv.assetType === 'stock') {
          const symbolKey = inv.symbol || '';
          const ratio = inv.ratio || 1;
          const currentStockPrice = currentPrices[symbolKey]?.price;
          const unitPrice = (typeof currentStockPrice === 'number' && currentStockPrice > 0)
            ? currentStockPrice / ratio
            : (inv.purchasePrice || 0);

          valARS = (inv.amount || 0) * unitPrice;
          stockValARS += valARS;
        }

        if (valARS > 0) {
          holdings.push({
            id: inv.id,
            name: inv.name,
            symbol: inv.symbol || inv.name,
            assetType: inv.assetType === 'crypto' ? 'crypto' : inv.assetType === 'stock' ? 'stock' : 'fund',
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
      });
    }

    if (wallets) {
      wallets.forEach((w) => {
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
      });
    }

    const totalRealValueARS = Math.round(cryptoValARS + stockValARS + fundsValARS + walletsValARS);
    const totalRealValueUSD = Math.round(totalRealValueARS / rate);

    holdings.forEach((h) => {
      h.sharePercent = totalRealValueARS > 0 ? Math.round((h.currentValueARS / totalRealValueARS) * 100) : 0;
    });

    holdings.sort((a, b) => b.currentValueARS - a.currentValueARS);

    const cryptoShare = totalRealValueARS > 0 ? (cryptoValARS / totalRealValueARS) : 0;
    const stockShare = totalRealValueARS > 0 ? (stockValARS / totalRealValueARS) : 0;
    const lowRiskShare = totalRealValueARS > 0 ? ((fundsValARS + walletsValARS) / totalRealValueARS) : 1;

    // Retorno Ponderado Real y Prudente:
    // VIG al 6.5%, BTC al 8.5% (con ciclos), Fondos al 4.5%
    let weightedRate = 7.0;
    if (totalRealValueARS > 0 && holdings.length > 0) {
      const sumWeighted = holdings.reduce((sum, h) => sum + (h.expectedReturnRate * (h.currentValueARS / totalRealValueARS)), 0);
      weightedRate = Math.round(sumWeighted * 10) / 10;
    }

    // Volatilidad del cono de incertidumbre basada en la composición real
    const portfolioVolatilityMultiplier = 0.15 + (cryptoShare * 0.25) + (stockShare * 0.10);

    let riskTier = 'Moderado (Defensivo & Crecimiento)';
    let riskBadgeColor = 'text-blue-500 border-blue-500/30';
    let riskExplanation = 'Tu cartera equilibra dividendos estables (VIG), reserva de liquidez y exposición selectiva a Bitcoin.';

    if (cryptoShare >= 0.50) {
      riskTier = 'Alto Riesgo (Mayoría Cripto)';
      riskBadgeColor = 'text-amber-500 border-amber-500/30';
      riskExplanation = 'Predominancia en Bitcoin. Mayor aceleración en mercados alcistas con oscilaciones en correcciones de ciclo.';
    } else if (lowRiskShare >= 0.60) {
      riskTier = 'Conservador (Preservación & Renta Fija)';
      riskBadgeColor = 'text-emerald-500 border-emerald-500/30';
      riskExplanation = 'Patrimonio concentrado en liquidez y renta fija con resultados altamente predecibles.';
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
  }, [investments, wallets, currentPrices, dollarRate]);

  // 5. Análisis del Ritmo de Inversión y Gasto Real del Usuario en Clarity
  const realPace = useMemo(() => {
    let recentExpenses = 71100;
    let detectedSavings = 18000;

    if (transactions && transactions.length > 0) {
      const now = Date.now();
      const sixtyDaysAgo = now - 60 * 24 * 60 * 60 * 1000;
      const recent = transactions.filter((t) => t.date >= sixtyDaysAgo);

      const income = recent.filter((t) => t.type === 'ingreso').reduce((acc, t) => acc + t.amount, 0);
      const expenses = recent.filter((t) => t.type === 'gasto' || t.type === 'pago').reduce((acc, t) => acc + t.amount, 0);

      if (expenses > 0) {
        recentExpenses = Math.round(expenses);
      }
      const netMonthly = Math.round(income - expenses);
      if (netMonthly >= 5000 && netMonthly <= 150000) {
        detectedSavings = netMonthly;
      }
    }

    return {
      monthlyExpenses: recentExpenses,
      monthlyContribution: detectedSavings,
    };
  }, [transactions]);

  // Sincronizar automáticamente una sola vez con los datos reales del usuario
  useEffect(() => {
    if (portfolioAnalysis.totalRealValueARS > 0 && !isSynced) {
      setNetWorthARS(portfolioAnalysis.totalRealValueARS);
      setAnnualReturnRate(portfolioAnalysis.weightedRate);
      setMonthlyContributionARS(realPace.monthlyContribution);
      setDesiredMonthlyExpensesARS(realPace.monthlyExpenses);
      setIsSynced(true);
    }
  }, [portfolioAnalysis.totalRealValueARS, portfolioAnalysis.weightedRate, realPace, isSynced]);

  const handleApplyRealData = () => {
    if (portfolioAnalysis.totalRealValueARS > 0) {
      setNetWorthARS(portfolioAnalysis.totalRealValueARS);
    }
    setAnnualReturnRate(portfolioAnalysis.weightedRate);
    setMonthlyContributionARS(realPace.monthlyContribution);
    setDesiredMonthlyExpensesARS(realPace.monthlyExpenses);
    setIsSynced(true);
  };

  // Formateador de moneda dinámico (ARS / USD)
  const formatMoney = (amountARS: number) => {
    if (isNaN(amountARS)) amountARS = 0;
    if (showInArs) {
      return new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        maximumFractionDigits: 0,
      }).format(Math.round(amountARS));
    }
    const usd = amountARS / (dollarRate > 0 ? dollarRate : 1450);
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(Math.round(usd));
  };

  // Regla del 4% Internacional:
  // Meta FIRE = (Gasto Mensual * 12) * 25
  const fireNumberARS = desiredMonthlyExpensesARS * 12 * 25;

  // Presets de Aporte Mensual Realistas (basados en su ritmo de ~$18.000 ARS)
  const contributionPresets = [
    { label: 'Ritmo Actual', amount: realPace.monthlyContribution },
    { label: '+25% ($22.5k)', amount: Math.round(realPace.monthlyContribution * 1.25) },
    { label: '+50% ($27k)', amount: Math.round(realPace.monthlyContribution * 1.5) },
    { label: '+100% ($36k)', amount: Math.round(realPace.monthlyContribution * 2.0) },
  ];

  // Presets de Gasto de Retiro Realistas
  const expensePresets = [
    { label: `Mi Gasto Real (${formatMoney(realPace.monthlyExpenses)})`, amount: realPace.monthlyExpenses },
    { label: 'Básico ($250k)', amount: 250000 },
    { label: 'Medio ($500k)', amount: 500000 },
    { label: 'Holgado ($800k)', amount: 800000 },
  ];

  // Proyección Matemática Rigurosa de Interés Compuesto
  const projection = useMemo(() => {
    const rawData = [];
    const baseRate = annualReturnRate / 100;
    const spread = portfolioAnalysis.portfolioVolatilityMultiplier || 0.20;
    // Escenario optimista (con ciclos favorables)
    const optRate = baseRate * (1 + spread);
    // Escenario conservador (con correcciones cíclicas de Bitcoin / estancamiento)
    const pessRate = Math.max(0.02, baseRate * (1 - spread));

    let netWorthBase = netWorthARS;
    let netWorthOpt = netWorthARS;
    let netWorthPess = netWorthARS;
    let totalDeposited = netWorthARS;

    let reachedBaseYear: number | null = null;
    let reachedOptYear: number | null = null;
    let reachedPessYear: number | null = null;

    for (let year = 0; year <= 35; year++) {
      const monthlyPassiveBase = Math.round((netWorthBase * 0.04) / 12);
      const coveragePercent = Math.min(100, Math.round((monthlyPassiveBase / Math.max(desiredMonthlyExpensesARS, 1)) * 100));

      if (year === 0) {
        rawData.push({
          year: 0,
          age: currentAge,
          patrimonioBase: Math.round(netWorthBase),
          patrimonioOpt: Math.round(netWorthOpt),
          patrimonioPess: Math.round(netWorthPess),
          aportes: Math.round(totalDeposited),
          rentaPasiva: monthlyPassiveBase,
          cobertura: coveragePercent,
          metaFire: fireNumberARS,
        });
      } else {
        const mBase = baseRate / 12;
        const mOpt = optRate / 12;
        const mPess = pessRate / 12;

        for (let m = 0; m < 12; m++) {
          netWorthBase = (netWorthBase + monthlyContributionARS) * (1 + mBase);
          netWorthOpt = (netWorthOpt + monthlyContributionARS) * (1 + mOpt);
          netWorthPess = (netWorthPess + monthlyContributionARS) * (1 + mPess);
          totalDeposited += monthlyContributionARS;
        }

        if (netWorthBase >= fireNumberARS && reachedBaseYear === null) reachedBaseYear = year;
        if (netWorthOpt >= fireNumberARS && reachedOptYear === null) reachedOptYear = year;
        if (netWorthPess >= fireNumberARS && reachedPessYear === null) reachedPessYear = year;

        rawData.push({
          year,
          age: currentAge + year,
          patrimonioBase: Math.round(netWorthBase),
          patrimonioOpt: Math.round(netWorthOpt),
          patrimonioPess: Math.round(netWorthPess),
          aportes: Math.round(totalDeposited),
          rentaPasiva: monthlyPassiveBase,
          cobertura: coveragePercent,
          metaFire: fireNumberARS,
        });
      }
    }

    // Escala del gráfico: se ajusta al horizonte para que la meta quede visible en la parte media/alta
    let maxDisplayYear = 30;
    if (horizon === 'smart') {
      if (reachedBaseYear !== null) {
        maxDisplayYear = Math.min(35, Math.max(15, reachedBaseYear + 2));
      } else {
        maxDisplayYear = 30;
      }
    } else {
      maxDisplayYear = parseInt(horizon, 10);
    }

    const filteredData = rawData.filter((d) => d.year <= maxDisplayYear);

    // Mapear al display según ARS o USD
    const multiplier = showInArs ? 1 : 1 / (dollarRate > 0 ? dollarRate : 1450);
    const chartData = filteredData.map((d) => ({
      ...d,
      patrimonioBase: Math.round(d.patrimonioBase * multiplier),
      patrimonioOpt: Math.round(d.patrimonioOpt * multiplier),
      patrimonioPess: Math.round(d.patrimonioPess * multiplier),
      aportes: Math.round(d.aportes * multiplier),
      metaFire: Math.round(d.metaFire * multiplier),
    }));

    // Probabilidades reales consistentes con la meta
    const calcProb = (targetYear: number) => {
      if (reachedBaseYear === null) return 10;
      const optY = reachedOptYear ?? Math.round(reachedBaseYear * 0.8);
      const pessY = reachedPessYear ?? Math.round(reachedBaseYear * 1.3);

      if (targetYear < optY) {
        return Math.max(5, Math.round(15 * (targetYear / Math.max(optY, 1))));
      } else if (targetYear < reachedBaseYear) {
        const factor = (targetYear - optY) / Math.max(reachedBaseYear - optY, 1);
        return Math.round(15 + factor * 35);
      } else if (targetYear === reachedBaseYear) {
        return 50;
      } else if (targetYear < pessY) {
        const factor = (targetYear - reachedBaseYear) / Math.max(pessY - reachedBaseYear, 1);
        return Math.round(50 + factor * 35);
      } else {
        const factor = Math.min(1, (targetYear - pessY) / 5);
        return Math.min(95, Math.round(85 + factor * 10));
      }
    };

    return {
      chartData,
      rawMilestones: [
        { label: 'Hoy', year: 0, item: rawData[0] },
        { label: '5 Años', year: 5, item: rawData[5] },
        { label: '10 Años', year: 10, item: rawData[10] },
        { label: '20 Años', year: 20, item: rawData[20] },
        { label: reachedBaseYear !== null ? `Año ${reachedBaseYear} (Meta FIRE)` : '30 Años', year: reachedBaseYear || 30, item: rawData[reachedBaseYear || 30] },
      ],
      reachedBaseYear,
      reachedOptYear,
      reachedPessYear,
      optRatePercent: Math.round(optRate * 1000) / 10,
      pessRatePercent: Math.round(pessRate * 1000) / 10,
      prob15: calcProb(15),
      prob20: calcProb(20),
      prob25: calcProb(25),
      maxDisplayYear,
    };
  }, [netWorthARS, monthlyContributionARS, annualReturnRate, desiredMonthlyExpensesARS, currentAge, fireNumberARS, portfolioAnalysis.portfolioVolatilityMultiplier, horizon, showInArs, dollarRate]);

  return (
    <div className="container max-w-6xl py-6 space-y-6">
      {/* Header con Explicación y Switch de Moneda */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl border bg-gradient-to-r from-card via-card to-amber-500/10 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <Flame className="h-6 w-6 text-amber-500 animate-pulse" />
            <h1 className="text-2xl font-bold tracking-tight">Simulador F.I.R.E. & Libertad Financiera</h1>
          </div>
          <p className="text-xs text-muted-foreground mt-1 max-w-xl">
            Proyección real basada en tu ritmo actual de ahorro e inversión, con tasas conservadoras ajustadas por clase de activo (VIG al 6.5%, Bitcoin al 8.5% con ciclos, y Fondos al 4.5%).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center space-x-2 bg-background px-3 py-1.5 rounded-lg border text-xs font-semibold shadow-xs">
            <span className="text-muted-foreground text-[11px]">{dollarLabel}: ${dollarRate.toLocaleString('es-AR')}</span>
            <div className="h-3.5 w-px bg-border" />
            <Switch
              id="fire-currency"
              checked={showInArs}
              onCheckedChange={setShowInArs}
            />
            <Label htmlFor="fire-currency" className="cursor-pointer font-bold">
              {showInArs ? 'Ver en ARS' : 'Ver en USD'}
            </Label>
          </div>

          {portfolioAnalysis.totalRealValueARS > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={handleApplyRealData}
              className="gap-1.5 text-xs h-8 bg-background shadow-xs hover:border-primary"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-primary ${isLoadingPrices ? 'animate-spin' : ''}`} />
              Sincronizar mi Ritmo Real
            </Button>
          )}
        </div>
      </div>

      {/* Card: Análisis de Cartera Real con Explicación de Tasas */}
      {portfolioAnalysis.totalRealValueARS > 0 && (
        <Card className="border-primary/20 bg-primary/5">
          <CardHeader className="pb-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <PieChart className="h-5 w-5 text-primary" />
                <div>
                  <CardTitle className="text-sm">Cartera Real Detectada en Clarity</CardTitle>
                  <CardDescription className="text-xs">
                    {portfolioAnalysis.riskExplanation}
                  </CardDescription>
                </div>
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowHoldingsDetail(!showHoldingsDetail)}
                className="text-xs gap-1 h-7 text-muted-foreground hover:text-foreground"
              >
                {showHoldingsDetail ? (
                  <>Ocultar desglose <ChevronUp className="h-3.5 w-3.5" /></>
                ) : (
                  <>Ver {portfolioAnalysis.holdings.length} activos en detalle <ChevronDown className="h-3.5 w-3.5" /></>
                )}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-2 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl border bg-card space-y-1">
                <span className="text-[10px] text-muted-foreground uppercase font-bold">Patrimonio Actual</span>
                <p className="font-bold text-foreground text-base">{formatMoney(portfolioAnalysis.totalRealValueARS)}</p>
                <span className="text-[10px] text-muted-foreground">Inversiones + Billeteras</span>
              </div>

              <div className="p-3 rounded-xl border bg-card space-y-1">
                <span className="text-[10px] text-muted-foreground uppercase font-bold">Perfil de Cartera</span>
                <div>
                  <Badge variant="outline" className={`text-[10px] font-bold ${portfolioAnalysis.riskBadgeColor}`}>
                    {portfolioAnalysis.riskTier}
                  </Badge>
                </div>
                <span className="text-[10px] text-muted-foreground">Mayoría en VIG ({portfolioAnalysis.stockShare}%)</span>
              </div>

              <div className="p-3 rounded-xl border bg-card space-y-1">
                <span className="text-[10px] text-muted-foreground uppercase font-bold">Distribución</span>
                <p className="font-semibold text-foreground">
                  {portfolioAnalysis.stockShare}% VIG · {portfolioAnalysis.cryptoShare}% BTC · {portfolioAnalysis.cashShare}% Fondo
                </p>
                <span className="text-[10px] text-muted-foreground">Diversificación actual</span>
              </div>

              <div className="p-3 rounded-xl border bg-card space-y-1">
                <span className="text-[10px] text-muted-foreground uppercase font-bold">Retorno Ponderado Real</span>
                <p className="font-bold text-primary text-base">{portfolioAnalysis.weightedRate}% anual</p>
                <span className="text-[10px] text-muted-foreground">Ponderado prudente de tus 3 activos</span>
              </div>
            </div>

            {/* Desglose Activo por Activo */}
            {showHoldingsDetail && (
              <div className="border rounded-xl bg-card p-3 space-y-2 mt-2">
                <div className="flex justify-between items-center pb-2 border-b text-[11px] font-bold text-muted-foreground">
                  <span>Activo</span>
                  <span>Categoría</span>
                  <span>Tasa Prudente</span>
                  <span className="text-right">Valor ({showInArs ? 'ARS' : 'USD'}) · %</span>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {portfolioAnalysis.holdings.map((h) => (
                    <div key={h.id} className="p-2 rounded-lg bg-muted/20 hover:bg-muted/40 transition-colors space-y-1">
                      <div className="flex justify-between items-center text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-bold">{h.name}</span>
                          {h.symbol && <span className="text-muted-foreground text-[10px]">({h.symbol})</span>}
                          <Badge variant="secondary" className={`text-[9px] py-0 px-2 ${h.badgeColor}`}>
                            {h.riskTier}
                          </Badge>
                        </div>
                        <div className="text-right font-bold text-xs">
                          <span>{formatMoney(h.currentValueARS)}</span>
                          <span className="text-muted-foreground text-[10px] ml-1.5 font-normal">({h.sharePercent}%)</span>
                        </div>
                      </div>
                      <div className="flex justify-between items-center text-[10px] text-muted-foreground">
                        <span>{h.explanation}</span>
                        <strong className="text-foreground shrink-0">{h.expectedReturnRate}% anual</strong>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* KPI Cards de Resultados F.I.R.E. */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="border-amber-500/30 bg-amber-50/20 dark:bg-amber-950/20 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Número F.I.R.E. Objetivo
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">{formatMoney(fireNumberARS)}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Patrimonio necesario para retirar {formatMoney(desiredMonthlyExpensesARS)}/mes indefinidamente con regla del 4%.
            </p>
          </CardContent>
        </Card>

        <Card className="border-primary/30 bg-primary/5 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Libertad en Escenario Base
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">
              {projection.reachedBaseYear !== null ? `${projection.reachedBaseYear} años` : '+35 años'}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {projection.reachedBaseYear !== null
                ? `Alcanzado a los ${currentAge + projection.reachedBaseYear} años (con tu aporte de ${formatMoney(monthlyContributionARS)}/mes al ${annualReturnRate}% anual).`
                : 'Ajusta tu ahorro o meta para acelerar.'}
            </p>
          </CardContent>
        </Card>

        <Card className="border-emerald-500/30 bg-emerald-50/20 dark:bg-emerald-950/20 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Cono de Incertidumbre & Años
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-sm font-semibold space-y-1">
              <div className="flex justify-between text-xs text-emerald-600 dark:text-emerald-400">
                <span>🚀 Optimista (+Ciclos {projection.optRatePercent}%):</span>
                <strong>{projection.reachedOptYear !== null ? `${projection.reachedOptYear} años` : '+35a'}</strong>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>⚖️ Base ({annualReturnRate}%):</span>
                <strong>{projection.reachedBaseYear !== null ? `${projection.reachedBaseYear} años` : '+35a'}</strong>
              </div>
              <div className="flex justify-between text-xs text-amber-600 dark:text-amber-400">
                <span>🛡️ Conservador (-Correcciones {projection.pessRatePercent}%):</span>
                <strong>{projection.reachedPessYear !== null ? `${projection.reachedPessYear} años` : '+35a'}</strong>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Grid de Parámetros y Gráfico */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Panel de Controles y Parámetros */}
        <Card className="lg:col-span-1 border-primary/20 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-primary" />
              <CardTitle className="text-base">Tus Variables Financieras</CardTitle>
            </div>
            <CardDescription className="text-xs">
              Ajusta tus aportes y metas de retiro ({showInArs ? 'en Pesos' : 'en Dólares'}).
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 text-xs">
            {/* Presets Rápidos de Aporte Mensual */}
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground font-semibold">
                Aporte Mensual Sugerido (desde tu ritmo real):
              </Label>
              <div className="grid grid-cols-2 gap-1.5">
                {contributionPresets.map((p, idx) => (
                  <Button
                    key={idx}
                    type="button"
                    size="sm"
                    variant={monthlyContributionARS === p.amount ? 'default' : 'outline'}
                    className="h-7 text-[10px] px-1 font-semibold"
                    onClick={() => setMonthlyContributionARS(p.amount)}
                  >
                    {p.label}
                  </Button>
                ))}
              </div>
            </div>

            {/* Presets de Gasto Mensual en Libertad */}
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground font-semibold">
                Nivel de Gasto Deseado en Libertad:
              </Label>
              <div className="grid grid-cols-2 gap-1.5">
                {expensePresets.map((p, idx) => (
                  <Button
                    key={idx}
                    type="button"
                    size="sm"
                    variant={desiredMonthlyExpensesARS === p.amount ? 'default' : 'outline'}
                    className="h-7 text-[10px] px-1 font-semibold truncate"
                    onClick={() => setDesiredMonthlyExpensesARS(p.amount)}
                  >
                    {p.label}
                  </Button>
                ))}
              </div>
            </div>

            {/* Patrimonio Inicial */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-semibold">
                <Label htmlFor="init-worth">Patrimonio Inicial:</Label>
                <span className="text-primary font-bold">{formatMoney(netWorthARS)}</span>
              </div>
              <Input
                id="init-worth"
                type="number"
                min="0"
                step="10000"
                value={Math.round(netWorthARS)}
                onChange={(e) => setNetWorthARS(Math.round(Number(e.target.value) || 0))}
                className="h-8 text-xs font-semibold"
              />
            </div>

            {/* Aporte Mensual */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-semibold">
                <Label htmlFor="monthly-saving">Aporte Mensual de Ahorro:</Label>
                <span className="text-primary font-bold">{formatMoney(monthlyContributionARS)}</span>
              </div>
              <Input
                id="monthly-saving"
                type="number"
                min="1000"
                step="2500"
                value={Math.round(monthlyContributionARS)}
                onChange={(e) => setMonthlyContributionARS(Math.round(Number(e.target.value) || 0))}
                className="h-8 text-xs font-semibold"
              />
              <p className="text-[10px] text-muted-foreground">
                Tu ritmo de ahorro detectado en Clarity es de aprox. {formatMoney(realPace.monthlyContribution)}/mes.
              </p>
            </div>

            {/* Rendimiento Anual */}
            <div className="space-y-2">
              <div className="flex justify-between font-semibold">
                <Label>Rendimiento Anual Proyectado:</Label>
                <span className="text-amber-500 font-bold">{annualReturnRate}% anual</span>
              </div>
              <Slider
                value={[annualReturnRate]}
                min={3}
                max={15}
                step={0.5}
                onValueChange={(val) => setAnnualReturnRate(val[0])}
              />
              <p className="text-[10px] text-muted-foreground">
                Tasa ponderada realista de tu cartera (VIG 6.5%, BTC 8.5%, Fondo 4.5%).
              </p>
            </div>

            {/* Gasto Mensual Deseado */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-semibold">
                <Label htmlFor="desired-exp">Gasto Mensual en Libertad:</Label>
                <span className="text-foreground font-bold">{formatMoney(desiredMonthlyExpensesARS)}</span>
              </div>
              <Input
                id="desired-exp"
                type="number"
                min="10000"
                step="10000"
                value={Math.round(desiredMonthlyExpensesARS)}
                onChange={(e) => setDesiredMonthlyExpensesARS(Math.round(Number(e.target.value) || 0))}
                className="h-8 text-xs font-semibold"
              />
            </div>

            {/* Edad Actual */}
            <div className="space-y-1.5">
              <div className="flex justify-between font-semibold">
                <Label htmlFor="current-age">Edad Actual:</Label>
                <span className="font-bold">{currentAge} años</span>
              </div>
              <Input
                id="current-age"
                type="number"
                min="18"
                max="80"
                value={currentAge}
                onChange={(e) => setCurrentAge(Number(e.target.value) || 30)}
                className="h-8 text-xs font-semibold"
              />
            </div>
          </CardContent>
        </Card>

        {/* Gráfico de Proyección & Cono de Riesgo Coherente */}
        <Card className="lg:col-span-2 shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Proyección de Crecimiento & Cono de Riesgo</CardTitle>
                <CardDescription className="text-xs">
                  Escala ajustada a tu meta real de {formatMoney(fireNumberARS)} sin distorsión exponencial.
                </CardDescription>
              </div>

              <div className="flex items-center gap-2">
                {/* Selector de Horizonte */}
                <div className="inline-flex rounded-lg border p-0.5 bg-muted/40 text-[10px]">
                  <Button
                    variant={horizon === 'smart' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setHorizon('smart')}
                    className="h-6 text-[10px] px-2"
                  >
                    Hasta Meta ({projection.maxDisplayYear}a)
                  </Button>
                  <Button
                    variant={horizon === '25' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setHorizon('25')}
                    className="h-6 text-[10px] px-2"
                  >
                    25a
                  </Button>
                  <Button
                    variant={horizon === '30' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setHorizon('30')}
                    className="h-6 text-[10px] px-2"
                  >
                    30a
                  </Button>
                </div>

                <div className="inline-flex rounded-lg border p-0.5 bg-muted/40 text-[10px]">
                  <Button
                    variant={chartMode === 'cone' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setChartMode('cone')}
                    className="h-6 text-[10px] px-2"
                  >
                    Cono
                  </Button>
                  <Button
                    variant={chartMode === 'single' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setChartMode('single')}
                    className="h-6 text-[10px] px-2"
                  >
                    Línea Base
                  </Button>
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-2">
            <div className="h-[360px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={projection.chartData} margin={{ top: 15, right: 15, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorOpt" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorBase" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.6}/>
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorPess" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25}/>
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorAportes" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#94a3b8" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#94a3b8" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="age" tickFormatter={(age) => `${age}a`} fontSize={11} />
                  <YAxis
                    tickFormatter={(val) => {
                      if (showInArs) {
                        return `$${(val / 1000000).toFixed(0)}M`;
                      }
                      return `$${(val / 1000).toFixed(0)}k`;
                    }}
                    fontSize={11}
                    width={55}
                  />
                  <Tooltip
                    formatter={(value: any) => [
                      formatMoney(Number(value)),
                      '',
                    ]}
                    labelFormatter={(label) => `Edad: ${label} años`}
                    contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '10px' }}
                  />
                  <Legend verticalAlign="top" height={36} wrapperStyle={{ fontSize: '11px' }} />
                  <ReferenceLine
                    y={showInArs ? fireNumberARS : Math.round(fireNumberARS / dollarRate)}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                    strokeWidth={2}
                    label={{
                      value: `Meta F.I.R.E. (${formatMoney(fireNumberARS)})`,
                      fill: '#f59e0b',
                      position: 'top',
                      fontSize: 11,
                      fontWeight: 'bold',
                    }}
                  />

                  {chartMode === 'cone' && (
                    <Area
                      type="monotone"
                      dataKey="patrimonioOpt"
                      name={`Optimista (+Ciclos ${projection.optRatePercent}%)`}
                      stroke="#10b981"
                      strokeWidth={1.5}
                      fillOpacity={1}
                      fill="url(#colorOpt)"
                    />
                  )}

                  <Area
                    type="monotone"
                    dataKey="patrimonioBase"
                    name={`Base (${annualReturnRate}%)`}
                    stroke="hsl(var(--primary))"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#colorBase)"
                  />

                  {chartMode === 'cone' && (
                    <Area
                      type="monotone"
                      dataKey="patrimonioPess"
                      name={`Conservador (-Correcciones ${projection.pessRatePercent}%)`}
                      stroke="#f59e0b"
                      strokeWidth={1.5}
                      fillOpacity={1}
                      fill="url(#colorPess)"
                    />
                  )}

                  <Area
                    type="monotone"
                    dataKey="aportes"
                    name="Aportes Acumulados"
                    stroke="#94a3b8"
                    strokeDasharray="2 2"
                    fillOpacity={1}
                    fill="url(#colorAportes)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Resumen de Probabilidades Coherente */}
            <div className="mt-4 p-3 rounded-xl border bg-muted/20 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-muted-foreground">
              <span>
                💡 <strong>Probabilidad estimada de éxito:</strong>{' '}
                A 15 años: <strong className="text-foreground">{projection.prob15}%</strong> ·{' '}
                A 20 años: <strong className="text-foreground">{projection.prob20}%</strong> ·{' '}
                A 25 años: <strong className="text-foreground">{projection.prob25}%</strong>
              </span>
              <span className="shrink-0 text-foreground font-semibold">
                Meta alcanzada en: <strong className="text-primary">{projection.reachedBaseYear !== null ? `${projection.reachedBaseYear} años` : '+35 años'}</strong>
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tarjeta de Hitos de Renta Pasiva Mensual Concreta */}
      <Card className="border-primary/20 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-amber-500" />
            <CardTitle className="text-sm">Hitos de Renta Pasiva Mensual (Regla del 4%)</CardTitle>
          </div>
          <CardDescription className="text-xs">
            Cuánto dinero mensual perpetuo genera tu cartera con tu ahorro actual de {formatMoney(monthlyContributionARS)}/mes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {projection.rawMilestones.map((m, idx) => (
              <div key={idx} className="p-3 rounded-xl border bg-card space-y-1">
                <span className="text-[10px] text-muted-foreground uppercase font-bold">{m.label}</span>
                <p className="font-bold text-foreground text-sm">
                  {formatMoney(m.item?.rentaPasiva || 0)}
                  <span className="text-[10px] font-normal text-muted-foreground">/mes</span>
                </p>
                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>Cobertura:</span>
                  <span className="font-bold text-primary">{m.item?.cobertura || 0}%</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
