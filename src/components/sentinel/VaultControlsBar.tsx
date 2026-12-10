'use client';

import React from 'react';
import {
  Clock,
  Lock,
  AlertTriangle,
  SlidersHorizontal,
  Search,
  Activity,
  X,
} from 'lucide-react';
import type {
  VaultApiMeta,
  VaultConcreteProvider,
  VaultDurationFilter,
  VaultOrientation,
  VaultProviderId,
} from '@/lib/sentinel/types';

const VAULT_TOPIC_PILLS = [
  'Todos',
  'Amateur',
  'Milf',
  'POV',
  'Lesbiana',
  'Latina',
  'Anal',
  'Trío',
  'Masaje',
  'Creampie',
  'Cosplay',
  'Vintage',
  'BDSM',
  'HD 4K',
];

const GAY_TOPIC_PILLS = [
  'Todos',
  'Amateur',
  'Twink',
  'Daddy',
  'Oso',
  'Latino',
  'Musculoso',
  'Anal',
  'Bareback',
  'Trío',
  'Masaje',
  'POV',
  'BDSM',
  'Vintage',
  'HD 4K',
];

const PROVIDERS: Array<{ id: VaultProviderId; label: string }> = [
  { id: 'all', label: '🌐 Todas las páginas' },
  { id: 'xvideos', label: '🎬 XVideos' },
  { id: 'xhamster', label: '🐹 xHamster' },
  { id: 'redtube', label: '⚡ RedTube' },
  { id: 'youjizz', label: '💎 YouJizz' },
  { id: 'pornhub', label: '🔥 Pornhub' },
];

const ORIENTATIONS: VaultOrientation[] = ['Todo', 'Hetero', 'Gay', 'Bi', 'Trans'];

const DURATIONS: Array<{ id: VaultDurationFilter; label: string }> = [
  { id: 'all', label: 'Cualquiera' },
  { id: 'short', label: '⏱️ <10m' },
  { id: 'medium', label: '⏱️ 10-20m' },
  { id: 'long', label: '⏱️ >20m' },
];

export interface VaultControlsBarProps {
  vaultProvider: VaultProviderId | string;
  onProviderChange: (p: VaultProviderId) => void;
  enabledProviders?: VaultConcreteProvider[];
  vaultOrientation: VaultOrientation;
  onOrientationChange: (o: VaultOrientation) => void;
  vaultDuration: VaultDurationFilter;
  onDurationChange: (d: VaultDurationFilter) => void;
  vaultActiveTopic: string;
  onSelectTopic: (topic: string) => void;
  vaultCustomSearch: string;
  onCustomSearchChange: (val: string) => void;
  vaultAppliedSearch: string;
  onSearchSubmit: (term: string) => void;
  onClearSearch: () => void;
  onLockVault: () => void;
  onTriggerPanic: () => void;
  onOpenSettings: () => void;
  vaultMeta?: VaultApiMeta;
}

export function VaultControlsBar({
  vaultProvider,
  onProviderChange,
  enabledProviders,
  vaultOrientation,
  onOrientationChange,
  vaultDuration,
  onDurationChange,
  vaultActiveTopic,
  onSelectTopic,
  vaultCustomSearch,
  onCustomSearchChange,
  vaultAppliedSearch,
  onSearchSubmit,
  onClearSearch,
  onLockVault,
  onTriggerPanic,
  onOpenSettings,
  vaultMeta,
}: VaultControlsBarProps) {
  return (
    <section className="p-5 rounded-2xl bg-zinc-900/80 border border-rose-500/30 backdrop-blur-md space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Plataformas */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
            Plataforma de video gratis:
          </span>
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
            {PROVIDERS.filter(
              (p) =>
                p.id === 'all' ||
                !enabledProviders ||
                enabledProviders.length === 0 ||
                enabledProviders.includes(p.id)
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onProviderChange(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  vaultProvider === p.id
                    ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Orientación */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
            Orientación:
          </span>
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
            {ORIENTATIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => onOrientationChange(opt)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  vaultOrientation === opt
                    ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        {/* Filtro por Tiempo / Duración */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1">
            <Clock className="w-3 h-3 text-rose-400" />
            Duración:
          </span>
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
            {DURATIONS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onDurationChange(d.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  vaultDuration === d.id
                    ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/* Botones Seguridad y Ajustes */}
        <div className="flex items-center gap-2 self-start lg:self-center shrink-0">
          <button
            type="button"
            onClick={onLockVault}
            className="px-3 py-2 rounded-xl bg-zinc-800/90 text-zinc-300 hover:text-white hover:bg-zinc-700 border border-white/10 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
            title="Bloquear la Bóveda Oscura y salir a Noticias"
          >
            <Lock className="w-3.5 h-3.5 text-rose-400" />
            <span>Bloquear</span>
          </button>

          <button
            type="button"
            onClick={onTriggerPanic}
            className="px-3.5 py-2 rounded-xl bg-rose-600/30 hover:bg-rose-600/50 text-rose-200 border border-rose-500/50 text-xs font-bold flex items-center gap-1.5 transition-all shadow-md"
            title="Presiona 'P' o 'Esc' en cualquier momento para ocultar y cambiar a noticias"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
            <span>🚨 Pánico (P / Esc)</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3.5 py-2 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white border border-white/10 text-xs font-semibold flex items-center gap-1.5 transition-all"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Ajustes</span>
          </button>
        </div>
      </div>

      {/* Fila 2: Tópicos Dinámicos */}
      <div className="space-y-2 pt-2 border-t border-white/5">
        <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
          Explorar por temática:
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {(vaultOrientation === 'Gay' ? GAY_TOPIC_PILLS : VAULT_TOPIC_PILLS).map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => onSelectTopic(topic)}
              className={`px-2.5 py-1 rounded-lg text-xs transition-all border ${
                vaultActiveTopic === topic
                  ? 'bg-rose-500/30 text-rose-200 border-rose-500/60 font-semibold shadow-sm'
                  : 'bg-zinc-950/50 hover:bg-rose-500/10 text-zinc-400 hover:text-rose-300 border-white/5'
              }`}
            >
              #{topic}
            </button>
          ))}
        </div>
      </div>

      {/* Fila 3: Buscador libre */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const term = vaultCustomSearch.trim();
          if (term) {
            onSearchSubmit(term);
          } else {
            onClearSearch();
          }
        }}
        className="flex flex-wrap items-center gap-2 pt-1"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={vaultCustomSearch}
            onChange={(e) => onCustomSearchChange(e.target.value)}
            placeholder="Buscar categoría o palabras clave en XVideos, xHamster, RedTube, YouJizz y Pornhub..."
            className="w-full bg-zinc-950/80 border border-rose-500/25 rounded-xl pl-10 pr-9 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-400"
          />
          {vaultCustomSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 p-0.5"
              title="Borrar búsqueda"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-xs font-semibold transition-all cursor-pointer"
        >
          Explorar Videos
        </button>
        {vaultAppliedSearch && (
          <button
            type="button"
            onClick={onClearSearch}
            className="px-3 py-2 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white text-xs border border-white/10 transition-colors"
            title="Limpiar búsqueda"
          >
            Limpiar &ldquo;{vaultAppliedSearch}&rdquo;
          </button>
        )}
      </form>

      {/* Telemetría BFF y Salud de Proveedores */}
      {vaultMeta && vaultMeta.health && vaultMeta.health.length > 0 && (
        <div className="pt-2.5 border-t border-white/5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-zinc-500 flex items-center gap-1 mr-1">
              <Activity className="w-3 h-3 text-rose-400" />
              Fuentes:
            </span>
            {vaultMeta.health.map((h) => {
              const badgeClass =
                h.status === 'ok'
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : h.status === 'empty'
                    ? 'bg-zinc-800/80 text-zinc-400 border-white/10'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/30';
              return (
                <span
                  key={h.provider}
                  className={`px-2 py-0.5 rounded-md border ${badgeClass}`}
                  title={h.error || `${h.provider}: ${h.count} resultados en ${h.latencyMs}ms`}
                >
                  {h.provider}: {h.status === 'ok' ? `${h.count} (${h.latencyMs}ms)` : h.status}
                </span>
              );
            })}
          </div>

          <span className="text-zinc-500">
            {vaultMeta.cached ? '⚡ Caché servidor' : `Live (${vaultMeta.durationMs}ms)`} &bull; Pág.{' '}
            {vaultMeta.page}
          </span>
        </div>
      )}
    </section>
  );
}
