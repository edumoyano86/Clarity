'use server';

/**
 * @fileOverview A Genkit flow for fetching a stock price from the Finnhub API.
 */

import { ai } from '@/ai/genkit';
import { z } from 'zod';
import { getCachedMarketPrice, setCachedMarketPrice } from '@/lib/market-cache';

const StockPricesInputSchema = z.object({
  symbol: z.string().describe('A stock ticker symbol (e.g., "AAPL").'),
});
export type StockPricesInput = z.infer<typeof StockPricesInputSchema>;

const PricesOutputSchema = z.record(z.object({
    price: z.number(),
})).describe('An object where the key is the symbol and value is its current price.');
export type PricesOutput = z.infer<typeof PricesOutputSchema>;

export async function getStockPrices(input: StockPricesInput): Promise<PricesOutput> {
  return stockPricesFlow(input);
}

const stockPricesFlow = ai.defineFlow(
  {
    name: 'stockPricesFlow',
    inputSchema: StockPricesInputSchema,
    outputSchema: PricesOutputSchema,
  },
  async (input) => {
    const { symbol } = input;
    if (!symbol) {
        return {};
    }

    const cacheKey = `stock:${symbol.toUpperCase()}`;
    const cached = getCachedMarketPrice<PricesOutput>(cacheKey);
    if (cached) {
      return cached;
    }

    const apiKey = process.env.FINNHUB_API_KEY;
    if (apiKey) {
      const url = `https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${apiKey}`;
      try {
        const response = await fetch(url);
        if (response.ok) {
          const data = await response.json();
          if (typeof data.c === 'number' && data.c > 0) {
            const result = { [symbol]: { price: data.c } };
            setCachedMarketPrice(cacheKey, result);
            return result;
          }
        }
      } catch (e) {
        console.warn(`Finnhub fetch failed for ${symbol}, trying Yahoo Finance fallback:`, e);
      }
    }

    // Fallback: Yahoo Finance v8 chart API (free, reliable, no API key needed)
    try {
      const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`;
      const yahooRes = await fetch(yahooUrl);
      if (yahooRes.ok) {
        const yahooData = await yahooRes.json();
        const price = yahooData?.chart?.result?.[0]?.meta?.regularMarketPrice;
        if (typeof price === 'number' && price > 0) {
          const result = { [symbol]: { price } };
          setCachedMarketPrice(cacheKey, result);
          return result;
        }
      }
    } catch (yahooErr) {
      console.warn(`Yahoo Finance fallback failed for ${symbol}:`, yahooErr);
    }

    return {};
  }
);
