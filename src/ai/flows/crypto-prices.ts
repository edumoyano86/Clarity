'use server';

/**
 * @fileOverview A Genkit flow for fetching current crypto prices from CoinGecko.
 * 
 * - getCryptoPrices - A function that takes an array of CoinGecko coin IDs and returns their current prices.
 */

import { ai } from '@/ai/genkit';
import { z } from 'zod';
import { getOrFetchMarketPrice } from '@/lib/market-cache';
import { fetchDollarRate } from '@/lib/dollar-rate';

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
    return getOrFetchMarketPrice<PricesOutput>(
      cacheKey,
      async () => {
        const idsString = input.ids.join(',');
        const url = `https://api.coingecko.com/api/v3/simple/price?ids=${idsString}&vs_currencies=ars`;

        try {
          const response = await fetch(url);
          if (response.ok) {
            const data = await response.json();
            const results: PricesOutput = {};
            for (const id in data) {
              if (data[id] && typeof data[id].ars === 'number') {
                results[id] = { price: data[id].ars };
              }
            }
            if (Object.keys(results).length > 0) {
              return results;
            }
          } else {
            console.warn(`CoinGecko simple price status ${response.status}, attempting fallback.`);
          }
        } catch (error) {
          console.warn(`Error fetching crypto prices from CoinGecko:`, error);
        }

        // Fallback: Yahoo Finance crypto tickers with live DolarApi Cripto rate
        try {
          const cryptoMap: Record<string, string> = {
            bitcoin: 'BTC-USD',
            ethereum: 'ETH-USD',
            solana: 'SOL-USD',
            tether: 'USDT-USD',
            cardano: 'ADA-USD',
            ripple: 'XRP-USD',
            dogecoin: 'DOGE-USD',
            polkadot: 'DOT-USD',
          };

          const fallbackRateARS = await fetchDollarRate('crypto');
          const results: PricesOutput = {};

          await Promise.all(
            input.ids.map(async (id) => {
              if (id === 'tether') {
                results['tether'] = { price: fallbackRateARS };
                return;
              }

              const yahooTicker = cryptoMap[id.toLowerCase()];
              if (yahooTicker) {
                try {
                  const yRes = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${yahooTicker}`);
                  if (yRes.ok) {
                    const yData = await yRes.json();
                    const usdPrice = yData?.chart?.result?.[0]?.meta?.regularMarketPrice;
                    if (typeof usdPrice === 'number' && usdPrice > 0) {
                      results[id] = { price: usdPrice * fallbackRateARS };
                    }
                  }
                } catch (_) {}
              }
            })
          );

          if (Object.keys(results).length > 0) {
            return results;
          }
        } catch (fallbackErr) {
          console.warn('Fallback crypto price fetch failed:', fallbackErr);
        }

        return {};
      },
      (val) => Object.keys(val).length > 0
    );
  }
);
