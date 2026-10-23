'use server';

/**
 * @fileOverview A Genkit flow for searching stock symbols using the Finnhub API.
 * 
 * - searchStocks - A function that takes a search query and returns a list of matching assets.
 */

import { ai } from '@/ai/genkit';
import { z } from 'zod';

const StockSearchInputSchema = z.object({
  query: z.string().describe('The search keywords (e.g., "Apple", "TSLA").'),
});
export type StockSearchInput = z.infer<typeof StockSearchInputSchema>;

const StockSearchResultSchema = z.object({
  symbol: z.string(),
  name: z.string(),
});

const StockSearchOutputSchema = z.object({
    results: z.array(StockSearchResultSchema),
});
export type StockSearchOutput = z.infer<typeof StockSearchOutputSchema>;


const POPULAR_STOCKS: { symbol: string; name: string }[] = [
  { symbol: 'AAPL', name: 'Apple Inc. (CEDEAR)' },
  { symbol: 'MSFT', name: 'Microsoft Corporation (CEDEAR)' },
  { symbol: 'GOOGL', name: 'Alphabet Inc. - Google (CEDEAR)' },
  { symbol: 'AMZN', name: 'Amazon.com Inc. (CEDEAR)' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation (CEDEAR)' },
  { symbol: 'META', name: 'Meta Platforms - Facebook (CEDEAR)' },
  { symbol: 'TSLA', name: 'Tesla Inc. (CEDEAR)' },
  { symbol: 'MELI', name: 'MercadoLibre Inc. (CEDEAR)' },
  { symbol: 'KO', name: 'The Coca-Cola Company (CEDEAR)' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust (CEDEAR)' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust - Nasdaq 100 (CEDEAR)' },
  { symbol: 'DIA', name: 'SPDR Dow Jones Industrial Average (CEDEAR)' },
  { symbol: 'V', name: 'Visa Inc. (CEDEAR)' },
  { symbol: 'WMT', name: 'Walmart Inc. (CEDEAR)' },
  { symbol: 'DIS', name: 'The Walt Disney Company (CEDEAR)' },
  { symbol: 'NFLX', name: 'Netflix Inc. (CEDEAR)' },
  { symbol: 'BBD', name: 'Banco Bradesco S.A. (CEDEAR)' },
  { symbol: 'PBR', name: 'Petróleo Brasileiro S.A. - Petrobras (CEDEAR)' },
  { symbol: 'VALE', name: 'Vale S.A. (CEDEAR)' },
  { symbol: 'BMA', name: 'Banco Macro S.A. (Acción / ADR)' },
  { symbol: 'GGAL', name: 'Grupo Financiero Galicia S.A. (Acción / ADR)' },
  { symbol: 'YPF', name: 'YPF Sociedad Anónima (Acción / ADR)' },
  { symbol: 'VIST', name: 'Vista Energy S.A.B. (CEDEAR / ADR)' },
  { symbol: 'PAM', name: 'Pampa Energía S.A. (Acción / ADR)' },
  { symbol: 'TGS', name: 'Transportadora de Gas del Sur (ADR)' },
  { symbol: 'CRESY', name: 'Cresud S.A.C.I.F. y A. (ADR)' },
  { symbol: 'DESP', name: 'Despegar.com Corp. (CEDEAR / ADR)' },
  { symbol: 'GLOB', name: 'Globant S.A. (CEDEAR / ADR)' },
  { symbol: 'INTC', name: 'Intel Corporation (CEDEAR)' },
  { symbol: 'AMD', name: 'Advanced Micro Devices (CEDEAR)' },
  { symbol: 'BABA', name: 'Alibaba Group Holding (CEDEAR)' },
  { symbol: 'JNJ', name: 'Johnson & Johnson (CEDEAR)' },
  { symbol: 'PG', name: 'Procter & Gamble (CEDEAR)' },
  { symbol: 'MCD', name: 'McDonald\'s Corporation (CEDEAR)' },
  { symbol: 'PEP', name: 'PepsiCo Inc. (CEDEAR)' },
  { symbol: 'NKE', name: 'NIKE Inc. (CEDEAR)' },
  { symbol: 'XOM', name: 'Exxon Mobil Corporation (CEDEAR)' },
  { symbol: 'CVX', name: 'Chevron Corporation (CEDEAR)' },
  { symbol: 'JPM', name: 'JPMorgan Chase & Co. (CEDEAR)' },
  { symbol: 'BAC', name: 'Bank of America (CEDEAR)' },
  { symbol: 'BRK.B', name: 'Berkshire Hathaway Inc. (CEDEAR)' },
];

export async function searchStocks(input: StockSearchInput): Promise<StockSearchOutput> {
  return stockSearchFlow(input);
}

const stockSearchFlow = ai.defineFlow(
  {
    name: 'stockSearchFlow',
    inputSchema: StockSearchInputSchema,
    outputSchema: StockSearchOutputSchema,
  },
  async (input) => {
    const q = (input.query || '').trim().toLowerCase();
    if (!q) {
      return { results: [] };
    }

    const localMatches = POPULAR_STOCKS.filter(
      (s) => s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
    );

    const apiKey = process.env.FINNHUB_API_KEY;
    if (apiKey) {
      const url = `https://finnhub.io/api/v1/search?q=${encodeURIComponent(q)}&token=${apiKey}`;
      try {
        const response = await fetch(url);
        if (response.ok) {
          const data = await response.json();
          if (data.result && Array.isArray(data.result)) {
            const apiResults = data.result
              .filter((match: any) => !match.symbol.includes('.') && !match.symbol.includes(':'))
              .map((match: any) => ({
                symbol: match.symbol,
                name: match.description,
              }));

            const combinedMap = new Map<string, string>();
            localMatches.forEach((s) => combinedMap.set(s.symbol, s.name));
            apiResults.forEach((s: any) => {
              if (!combinedMap.has(s.symbol)) combinedMap.set(s.symbol, s.name);
            });

            return {
              results: Array.from(combinedMap.entries()).map(([symbol, name]) => ({ symbol, name })),
            };
          }
        }
      } catch (error) {
        console.warn('Finnhub search failed, falling back to local catalog:', error);
      }
    }

    // Si no hay API key o falló Finnhub, devolver coincidencias locales
    const results = [...localMatches];
    const upperQ = q.toUpperCase();
    if (!results.some((r) => r.symbol === upperQ) && upperQ.length >= 2) {
      results.push({ symbol: upperQ, name: `${upperQ} (Activo personalizado)` });
    }

    return { results };
  }
);
