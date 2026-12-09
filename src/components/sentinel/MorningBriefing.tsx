'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Sun, ChevronUp, ChevronDown, RefreshCw, Sparkles, Radio } from 'lucide-react';
import { fetchWithFirebaseAuth } from '@/lib/sentinel/authFetch';
import type { FeedItem } from '@/lib/sentinel/types';
import type { MorningBriefingCard, MorningBriefingPayload } from '@/lib/sentinel/briefingServer';

export interface MorningBriefingProps {
  onSelectCategory: (catId: string) => void;
  onOpenItem?: (item: FeedItem) => void;
}

const SLOT_STYLES: Record<
  MorningBriefingCard['slot'],
  { border: string; accentText: string }
> = {
  news: {
    border: 'border-cyan-500/20 hover:border-cyan-400/50',
    accentText: 'text-cyan-400',
  },
  pastry: {
    border: 'border-amber-500/20 hover:border-amber-400/50',
    accentText: 'text-amber-400',
  },
  sports: {
    border: 'border-emerald-500/20 hover:border-emerald-400/50',
    accentText: 'text-emerald-400',
  },
};

export function MorningBriefing({ onSelectCategory, onOpenItem }: MorningBriefingProps) {
  const [briefingOpen, setBriefingOpen] = useState(true);
  const [briefing, setBriefing] = useState<MorningBriefingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadBriefing = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(false);
    try {
      const endpoint = forceRefresh ? '/api/sentinel/briefing?refresh=1' : '/api/sentinel/briefing';
      const res = await fetchWithFirebaseAuth(endpoint);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as MorningBriefingPayload;
      setBriefing(data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBriefing(false);
  }, [loadBriefing]);

  const cards = briefing?.cards || [];

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-zinc-900/90 via-zinc-900/70 to-zinc-950/90 border border-amber-500/20 backdrop-blur-xl transition-all">
      <div
        className="p-4 sm:p-5 flex items-center justify-between gap-4 cursor-pointer"
        onClick={() => setBriefingOpen(!briefingOpen)}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
            <Sun className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-mono uppercase font-bold tracking-wider text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                Sentinel Morning Briefing
              </span>
              {briefing && (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-zinc-300 bg-zinc-800/80 px-2 py-0.5 rounded-md border border-white/10">
                  {briefing.aiGenerated ? (
                    <>
                      <Sparkles className="w-3 h-3 text-amber-300" />
                      <span>IA en vivo</span>
                    </>
                  ) : (
                    <>
                      <Radio className="w-3 h-3 text-cyan-400" />
                      <span>Feeds en vivo</span>
                    </>
                  )}
                </span>
              )}
              {briefing?.dateKey && (
                <span className="text-xs text-zinc-400 hidden sm:inline">
                  &bull; {briefing.dateKey}
                </span>
              )}
            </div>
            <h3 className="text-sm sm:text-base font-extrabold text-white mt-0.5 truncate">
              {briefing?.headline || 'Sincronizando lo imprescindible del día...'}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void loadBriefing(true);
            }}
            disabled={loading}
            className="p-1.5 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 text-zinc-400 hover:text-amber-300 border border-white/10 transition-colors"
            title="Regenerar Morning Briefing con datos actuales"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {briefingOpen ? (
            <ChevronUp className="w-5 h-5 text-zinc-400" />
          ) : (
            <ChevronDown className="w-5 h-5 text-zinc-400" />
          )}
        </div>
      </div>

      {briefingOpen && (
        <div className="px-4 pb-5 sm:px-6 sm:pb-6 pt-1 border-t border-white/5">
          {loading && cards.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-2">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-2xl bg-zinc-950/60 border border-white/5 space-y-2 animate-pulse"
                >
                  <div className="h-3 w-28 bg-zinc-800 rounded" />
                  <div className="h-4 w-full bg-zinc-800 rounded" />
                  <div className="h-3 w-3/4 bg-zinc-800/80 rounded" />
                </div>
              ))}
            </div>
          ) : cards.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-2">
              {cards.map((card) => {
                const style = SLOT_STYLES[card.slot];
                return (
                  <div
                    key={card.slot}
                    onClick={() => {
                      if (card.item && onOpenItem) {
                        onOpenItem(card.item);
                      } else {
                        onSelectCategory(card.categoryTarget);
                      }
                    }}
                    className={`p-3.5 rounded-2xl bg-zinc-950/60 border ${style.border} cursor-pointer transition-all flex flex-col justify-between gap-2`}
                  >
                    <div className="space-y-1.5">
                      <div className={`flex items-center justify-between gap-2 text-[11px] font-mono ${style.accentText}`}>
                        <span className="truncate">{card.badge}</span>
                        <span className="text-zinc-500 truncate max-w-[130px]">{card.meta}</span>
                      </div>
                      <h4 className="text-xs sm:text-sm font-bold text-white line-clamp-2">
                        {card.title}
                      </h4>
                      <p className="text-[11px] text-zinc-400 line-clamp-2">{card.summary}</p>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-zinc-400">
                        {card.item && onOpenItem ? 'Abrir lector in-app' : 'Explorar sección'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectCategory(card.categoryTarget);
                        }}
                        className={`text-[11px] font-mono ${style.accentText} hover:underline`}
                      >
                        Ver canal &rarr;
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="pt-3 flex items-center justify-between text-xs text-zinc-400">
              <span>
                {error
                  ? 'No se pudieron consultar los feeds del briefing en este momento.'
                  : 'No hay titulares disponibles en este momento.'}
              </span>
              <button
                type="button"
                onClick={() => void loadBriefing(true)}
                className="px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25"
              >
                Reintentar
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
