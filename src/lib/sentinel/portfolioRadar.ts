import type { Investment } from '@/lib/definitions';
import { isFixedIncomeAsset } from '@/lib/investments-pro';
import type { FeedItem } from './types';

export interface PortfolioQueryTerm {
  investmentId: string;
  label: string;
  keywords: string[];
}

export interface PortfolioRadarMatch {
  item: FeedItem;
  matchedAssets: string[];
  relevanceScore: number;
}

const KNOWN_SYMBOL_ALIASES: Record<string, string[]> = {
  BTC: ['bitcoin', 'btc', 'cripto', 'crypto'],
  ETH: ['ethereum', 'eth', 'ether'],
  SOL: ['solana', 'sol'],
  USDT: ['tether', 'usdt', 'dolar cripto', 'stablecoin'],
  USDC: ['usdc', 'stablecoin'],
  AAPL: ['apple', 'iphone', 'aapl'],
  MSFT: ['microsoft', 'msft'],
  GOOGL: ['google', 'alphabet', 'googl'],
  GOOG: ['google', 'alphabet'],
  AMZN: ['amazon', 'amzn'],
  TSLA: ['tesla', 'tsla', 'elon musk'],
  NVDA: ['nvidia', 'nvda', 'ia'],
  MELI: ['mercadolibre', 'mercado libre', 'meli'],
  SPY: ['s&p 500', 'sp500', 'wall street', 'spy'],
  QQQ: ['nasdaq', 'qqq', 'wall street'],
  YPFD: ['ypf', 'vaca muerta'],
  GGAL: ['galicia', 'bancos argentinos', 'merval'],
  KO: ['coca-cola', 'coca cola'],
};

function normalizeRadarText(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9.\s&-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractPortfolioQueryTerms(
  investments: Array<Pick<Investment, 'id' | 'assetType' | 'name' | 'symbol' | 'coinGeckoId'>>
): PortfolioQueryTerm[] {
  return investments.map((inv) => {
    const rawSym = (inv.symbol || '').replace(/\.BA$/i, '').toUpperCase();
    const keywords = new Set<string>();

    if (rawSym && rawSym.length >= 2) {
      keywords.add(rawSym.toLowerCase());
      const aliases = KNOWN_SYMBOL_ALIASES[rawSym];
      if (aliases) {
        aliases.forEach((a) => keywords.add(a));
      }
    }

    if (inv.coinGeckoId) {
      keywords.add(normalizeRadarText(inv.coinGeckoId.replace(/-/g, ' ')));
    }

    const nameWords = normalizeRadarText(inv.name)
      .split(' ')
      .filter((w) => w.length >= 4 && !['banco', 'fondo', 'common', 'stock', 'plazo', 'fijo'].includes(w));
    nameWords.slice(0, 3).forEach((w) => keywords.add(w));

    if (isFixedIncomeAsset(inv.assetType)) {
      ['plazo fijo', 'tasa', 'bcra', 'fci', 'tasas', 'lecap', 'dolar'].forEach((k) =>
        keywords.add(k)
      );
    }

    return {
      investmentId: inv.id,
      label: rawSym || inv.name.slice(0, 18),
      keywords: Array.from(keywords).filter((k) => k.length >= 2),
    };
  });
}

function escapeRegExp(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function matchNewsToPortfolio(
  newsItems: FeedItem[],
  investments: Array<Pick<Investment, 'id' | 'assetType' | 'name' | 'symbol' | 'coinGeckoId'>>,
  maxResults = 8
): { matches: PortfolioRadarMatch[]; isFallbackHeadlines: boolean } {
  if (!newsItems.length) {
    return { matches: [], isFallbackHeadlines: false };
  }

  const terms = extractPortfolioQueryTerms(investments);
  const scored: PortfolioRadarMatch[] = [];

  for (const item of newsItems) {
    const titleNorm = normalizeRadarText(item.title || '');
    const bodyNorm = normalizeRadarText(
      `${item.description || ''} ${(item.tags || []).join(' ')}`
    );

    const matchedLabels = new Set<string>();
    let score = 0;

    for (const term of terms) {
      let assetMatched = false;
      for (const kw of term.keywords) {
        const pattern =
          kw.length <= 4 ? new RegExp(`\\b${escapeRegExp(kw)}\\b`, 'i') : null;
        const inTitle = pattern ? pattern.test(titleNorm) : titleNorm.includes(kw);
        const inBody = pattern ? pattern.test(bodyNorm) : bodyNorm.includes(kw);
        if (inTitle) {
          score += 10;
          assetMatched = true;
        } else if (inBody) {
          score += 4;
          assetMatched = true;
        }
      }
      if (assetMatched) {
        matchedLabels.add(term.label);
      }
    }

    if (matchedLabels.size > 0) {
      scored.push({
        item,
        matchedAssets: Array.from(matchedLabels),
        relevanceScore: score + matchedLabels.size * 3,
      });
    }
  }

  if (scored.length > 0) {
    scored.sort((a, b) => {
      if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
      return new Date(b.item.created_at).getTime() - new Date(a.item.created_at).getTime();
    });
    return {
      matches: scored.slice(0, maxResults),
      isFallbackHeadlines: false,
    };
  }

  // Respaldo: titulares financieros/económicos relevantes del día
  const fallback = newsItems
    .slice(0, Math.min(4, maxResults))
    .map((item) => ({
      item,
      matchedAssets: ['Mercado'],
      relevanceScore: 1,
    }));
  return {
    matches: fallback,
    isFallbackHeadlines: true,
  };
}
