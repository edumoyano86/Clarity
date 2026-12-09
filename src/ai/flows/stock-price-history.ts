'use server';

/**
 * @fileOverview A Genkit flow for fetching historical stock prices from Finnhub.
 * 
 * - getStockPriceHistory - A function that takes a stock symbol and date range and returns its daily price history.
 */

import { ai } from '@/ai/genkit';
import { z } from 'zod';
import { getOrFetchMarketHistory } from '@/lib/market-cache';

const StockHistoryInputSchema = z.object({
  symbol: z.string().describe('The stock ticker symbol (e.g., "AAPL").'),
  from: z.number().describe('UNIX timestamp for the start of the date range.'),
  to: z.number().describe('UNIX timestamp for the end of the date range.'),
});
export type StockHistoryInput = z.infer<typeof StockHistoryInputSchema>;

const StockHistoryOutputSchema = z.object({
    history: z.record(z.number()).describe('An object where keys are dates (YYYY-MM-DD) and values are the closing prices.'),
});
export type StockHistoryOutput = z.infer<typeof StockHistoryOutputSchema>;

export async function getStockPriceHistory(input: StockHistoryInput): Promise<StockHistoryOutput> {
  return stockPriceHistoryFlow(input);
}

const stockPriceHistoryFlow = ai.defineFlow(
  {
    name: 'stockPriceHistoryFlow',
    inputSchema: StockHistoryInputSchema,
    outputSchema: StockHistoryOutputSchema,
  },
  async (input) => {
    const cacheKey = `stock_history:${input.symbol.toUpperCase()}:${Math.floor(input.from / 86400)}:${Math.floor(input.to / 86400)}`;
    return getOrFetchMarketHistory<StockHistoryOutput>(
      cacheKey,
      async () => {
        const apiKey = process.env.FINNHUB_API_KEY;
        if (apiKey) {
          const url = `https://finnhub.io/api/v1/stock/candle?symbol=${input.symbol}&resolution=D&from=${input.from}&to=${input.to}&token=${apiKey}`;
          try {
            const response = await fetch(url);
            if (response.ok) {
              const data = await response.json();
              if (data.s !== 'no_data' && data.t && data.t.length > 0) {
                const history: Record<string, number> = {};
                for (let i = 0; i < data.t.length; i++) {
                  const date = new Date(data.t[i] * 1000);
                  const utcDateStr = date.toISOString().split('T')[0];
                  history[utcDateStr] = data.c[i];
                }
                return { history };
              }
            }
          } catch (e) {
            console.warn(`Finnhub history failed for ${input.symbol}, trying Yahoo Finance fallback:`, e);
          }
        }

        // Fallback: Yahoo Finance historical chart API
        try {
          const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(input.symbol)}?period1=${input.from}&period2=${input.to}&interval=1d`;
          const yahooRes = await fetch(yahooUrl);
          if (yahooRes.ok) {
            const yahooData = await yahooRes.json();
            const chartResult = yahooData?.chart?.result?.[0];
            const timestamps = chartResult?.timestamp;
            const closes = chartResult?.indicators?.quote?.[0]?.close;

            if (Array.isArray(timestamps) && Array.isArray(closes) && timestamps.length > 0) {
              const history: Record<string, number> = {};
              for (let i = 0; i < timestamps.length; i++) {
                const val = closes[i];
                if (typeof val === 'number') {
                  const dateStr = new Date(timestamps[i] * 1000).toISOString().split('T')[0];
                  history[dateStr] = val;
                }
              }
              return { history };
            }
          }
        } catch (yahooErr) {
          console.warn(`Yahoo Finance history fallback failed for ${input.symbol}:`, yahooErr);
        }

        return { history: {} };
      },
      (val) => Object.keys(val.history || {}).length > 0
    );
  }
);
