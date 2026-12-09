import { NextRequest, NextResponse } from 'next/server';
import { validatePublicCryptoAddress } from '@/lib/open-banking-real';
import { authenticateApiRequest } from '@/lib/sentinel/apiAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await authenticateApiRequest(request, {
    routeKey: 'open-banking-crypto-watch',
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!auth.ok) return auth.response;

  let body: { chain?: string; address?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
  }

  const chain = body.chain === 'eth' ? 'eth' : 'btc';
  const address = typeof body.address === 'string' ? body.address.trim() : '';

  if (!validatePublicCryptoAddress(chain, address)) {
    return NextResponse.json(
      { error: `Dirección pública ${chain.toUpperCase()} inválida.` },
      { status: 400 }
    );
  }

  try {
    if (chain === 'btc') {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`https://blockstream.info/api/address/${encodeURIComponent(address)}`, {
        signal: controller.signal,
        cache: 'no-store',
      }).finally(() => clearTimeout(timer));

      if (!res.ok) {
        return NextResponse.json({ error: 'No se pudo consultar la red Bitcoin.' }, { status: 502 });
      }
      const data = (await res.json()) as {
        chain_stats?: { funded_txo_sum?: number; spent_txo_sum?: number; tx_count?: number };
      };
      const satoshis =
        (data.chain_stats?.funded_txo_sum || 0) - (data.chain_stats?.spent_txo_sum || 0);
      const btcBalance = Math.max(0, satoshis) / 1e8;

      return NextResponse.json({
        chain: 'btc',
        address,
        balanceNative: Math.round(btcBalance * 1e6) / 1e6,
        symbol: 'BTC',
        txCount: data.chain_stats?.tx_count || 0,
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch('https://cloudflare-eth.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getBalance',
        params: [address, 'latest'],
      }),
      signal: controller.signal,
      cache: 'no-store',
    }).finally(() => clearTimeout(timer));

    if (!res.ok) {
      return NextResponse.json({ error: 'No se pudo consultar la red Ethereum.' }, { status: 502 });
    }
    const json = (await res.json()) as { result?: string };
    const weiHex = typeof json.result === 'string' ? json.result : '0x0';
    const wei = BigInt(weiHex);
    const ethBalance = Number(wei / BigInt(1e12)) / 1e6;

    return NextResponse.json({
      chain: 'eth',
      address,
      balanceNative: Math.round(ethBalance * 1e6) / 1e6,
      symbol: 'ETH',
      txCount: null,
    });
  } catch (err) {
    console.warn('Error consultando wallet cripto pública:', err);
    return NextResponse.json(
      { error: 'Tiempo de espera agotado al consultar el explorador blockchain.' },
      { status: 504 }
    );
  }
}
