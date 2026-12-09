'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { BookOpen, ExternalLink, Loader2, Newspaper, RefreshCw, ArrowUpRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { Investment } from '@/lib/definitions';
import { fetchWithFirebaseAuth } from '@/lib/sentinel/authFetch';
import type { PortfolioRadarMatch } from '@/lib/sentinel/portfolioRadar';
import type { FeedItem } from '@/lib/sentinel/types';

const ReaderModal = dynamic(
  () => import('@/components/sentinel/ReaderModal').then((m) => m.ReaderModal),
  { ssr: false }
);

interface PortfolioNewsRadarProps {
  investments: Investment[];
}

export function PortfolioNewsRadar({ investments }: PortfolioNewsRadarProps) {
  const [matches, setMatches] = useState<PortfolioRadarMatch[]>([]);
  const [isFallback, setIsFallback] = useState(false);
  const [loading, setLoading] = useState(false);
  const [readerItem, setReaderItem] = useState<FeedItem | null>(null);

  const holdingPayload = useMemo(
    () =>
      investments.map((i) => ({
        id: i.id,
        assetType: i.assetType,
        name: i.name,
        symbol: i.symbol,
        coinGeckoId: i.coinGeckoId,
      })),
    [investments]
  );

  const loadRadar = useCallback(async () => {
    if (holdingPayload.length === 0) {
      setMatches([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchWithFirebaseAuth('/api/sentinel/portfolio-radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          investments: holdingPayload,
        }),
      });
      const json = await res.json();
      if (res.ok && Array.isArray(json.matches)) {
        setMatches(json.matches);
        setIsFallback(Boolean(json.isFallbackHeadlines));
      }
    } catch {
      // Optional radar: fail silently
    } finally {
      setLoading(false);
    }
  }, [holdingPayload]);

  useEffect(() => {
    void loadRadar();
  }, [loadRadar]);

  if (investments.length === 0) return null;

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Newspaper className="h-4 w-4 text-primary" />
                <span>Radar de Noticias de tu Portafolio</span>
              </CardTitle>
              <CardDescription>
                {isFallback
                  ? 'Titulares de mercado y economía vinculados desde Sentinel Noticias.'
                  : 'Cobertura en vivo de Sentinel cruzada con los activos que posees.'}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => void loadRadar()}
                disabled={loading}
              >
                {loading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
                Actualizar
              </Button>
              <Button asChild variant="secondary" size="sm" className="h-8 text-xs">
                <Link href="/sentinel">
                  Abrir Sentinel <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading && matches.length === 0 ? (
            <div className="flex items-center justify-center py-8 gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Cruzando tus tenencias con noticias financieras de Sentinel...</span>
            </div>
          ) : matches.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center">
              Sin novedades recientes disponibles en este momento.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {matches.map((m) => (
                <div
                  key={m.item.url || m.item.id}
                  className="rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 bg-card hover:bg-muted/30 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap gap-1">
                        {m.matchedAssets.map((asset) => (
                          <Badge key={asset} variant="secondary" className="text-[10px]">
                            {asset}
                          </Badge>
                        ))}
                      </div>
                      <span className="text-[11px] text-muted-foreground font-mono">
                        {m.item.source_name}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold leading-snug line-clamp-2">{m.item.title}</h4>
                    {m.item.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2">{m.item.description}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t text-xs">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => setReaderItem(m.item)}
                    >
                      <BookOpen className="mr-1.5 h-3.5 w-3.5 text-primary" />
                      Leer en Sentinel
                    </Button>
                    <a
                      href={m.item.url || m.item.url_origen || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                    >
                      <span>Fuente</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ReaderModal
        item={readerItem}
        isOpen={Boolean(readerItem)}
        onClose={() => setReaderItem(null)}
        isSaved={false}
      />
    </>
  );
}
