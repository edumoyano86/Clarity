'use server';

/**
 * @fileOverview A Genkit flow for fetching current crypto prices from CoinGecko.
 * 
 * - getCryptoPrices - A function that takes an array of CoinGecko coin IDs and returns their current prices.
 */

import { ai } from '@/ai/genkit';
import { z } from 'zod';
import { getCachedMarketPrice, setCachedMarketPrice } from '@/lib/market-cache';

const CryptoPricesInputSchema = z.object({
  ids: z.array(z.string()).describe('An array of CoinGecko coin IDs (e.g., ["bitcoin", "ethereum"]).'),
});
export type CryptoPricesInput = z.infer<typeof CryptoPricesInputSchema>;

const PricesOutputSchema = z.record(z.object({
    price: z.number(),
})).describe('An object where keys are coin IDs and values contain their current price in ARS.');
export type PricesOutput = z.infer<typeof PricesOutputSchema>;

export async function getCryptoPrices(input: CryptoPricesInput): Promise<PricesOutput> {
  return cryptoPricesFlow(input);
}

const cryptoPricesFlow = ai.defineFlow(
  {
    name: 'cryptoPricesFlow',
    inputSchema: CryptoPricesInputSchema,
    outputSchema: PricesOutputSchema,
  },
  async (input) => {
    if (input.ids.length === 0) {
      return {};
    }

    const cacheKey = `crypto_prices:${[...input.ids].sort().join(',')}`;
    const cached = getCachedMarketPrice<PricesOutput>(cacheKey);
    if (cached) {
      return cached;
    }

    const idsString = input.ids.join(',');
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${idsString}&vs_currencies=ars`;

    try {
      const response = await fetch(url);
      if (!response.ok) {
        const errorBody = await response.text();
        console.error(`CoinGecko simple price API request failed with status ${response.status}: ${errorBody}`);
        throw new Error(`CoinGecko simple price API request failed with status ${response.status}`);
      }
      const data = await response.json();

      const results: PricesOutput = {};
      for (const id in data) {
        if (data[id] && typeof data[id].ars === 'number') {
          results[id] = { price: data[id].ars };
        }
      }
      setCachedMarketPrice(cacheKey, results);
      return results;

    } catch (error) {
      console.error(`Error fetching crypto prices:`, error);
      throw error;
    }
  }
);
