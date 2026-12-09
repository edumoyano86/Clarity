'use client';

import React from 'react';
import {
  Globe,
  Layers,
  Trophy,
  Sparkles,
  Search,
  BookmarkCheck,
  Download,
  Rss,
  X,
} from 'lucide-react';

const RECIPE_SUGGESTIONS = [
  'Tiramisú',
  'Chocotorta',
  'Tarta de queso',
  'Brownie',
  'Alfajores',
  'Lemon Pie',
  'Macarons',
  'Pan brioche',
  'Croissant',
  'Masa madre',
];

export interface PastryPreset {
  id: string;
  label: string;
  term?: string;
}

export const PASTRY_PRESET_FILTERS: PastryPreset[] = [
  { id: 'all', label: 'Todos los postres' },
  { id: 'rapidas', label: '⚡ Rápidas (<30m)', term: 'postre facil' },
  { id: 'pro', label: '🎂 Tartas & Tortas', term: 'tarta torta' },
  { id: 'singluten', label: '🌾 Sin Gluten', term: 'sin gluten' },
  { id: 'chocolate', label: '🍫 Puro Chocolate', term: 'chocolate' },
  { id: 'masas', label: '🥐 Masas & Panadería', term: 'brioche masa madre' },
];

export function NewsFilterBar({
  newsCountry,
  onCountryChange,
  newsTopic,
  onTopicChange,
  newsLanguage,
  onLanguageChange,
  newsSort,
  onSortChange,
  customFeedsCount = 0,
  onOpenCustomFeeds,
}: {
  newsCountry: string;
  onCountryChange: (val: string) => void;
  newsTopic: string;
  onTopicChange: (val: string) => void;
  newsLanguage: string;
  onLanguageChange: (val: string) => void;
  newsSort: string;
  onSortChange: (val: string) => void;
  customFeedsCount?: number;
  onOpenCustomFeeds?: () => void;
}) {
  return (
    <section className="p-4 sm:p-5 rounded-2xl bg-zinc-900/80 border border-cyan-500/20 backdrop-blur-md space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1">
            <Globe className="w-3.5 h-3.5 text-cyan-400" />
            Cobertura Geográfica:
          </span>
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
            {[
              { id: 'mundial', label: '🌍 Mundial' },
              { id: 'es', label: '🇪🇸 España' },
              { id: 'ar', label: '🇦🇷 Argentina' },
              { id: 'mx', label: '🇲🇽 México' },
            ].map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onCountryChange(c.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  newsCountry === c.id
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            Sección temática:
          </span>
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
            {[
              { id: 'general', label: '📰 General' },
              { id: 'tecnologia', label: '💻 Tecnología & IA' },
              { id: 'economia', label: '📈 Economía & Finanzas' },
              { id: 'ciencia', label: '🔬 Ciencia' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onTopicChange(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  newsTopic === t.id
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
            Idioma de la fuente:
          </span>
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
            {[
              { id: 'es', label: '🇪🇸 Español' },
              { id: 'all', label: '🌍 Todos los idiomas' },
            ].map((lang) => (
              <button
                key={lang.id}
                type="button"
                onClick={() => onLanguageChange(lang.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  newsLanguage === lang.id
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
            Curaduría del momento:
          </span>
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
            {[
              { id: 'interesting', label: '🔥 Más interesantes' },
              { id: 'recent', label: '⚡ Última hora' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onSortChange(s.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  newsSort === s.id
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {onOpenCustomFeeds && (
          <div className="space-y-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
              Fuentes Propias:
            </span>
            <button
              type="button"
              onClick={onOpenCustomFeeds}
              className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-xs font-semibold flex items-center gap-1.5 transition-all"
            >
              <Rss className="w-3.5 h-3.5" />
              <span>+ Mis RSS ({customFeedsCount})</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export function SportsFilterBar({
  sportsDiscipline,
  onDisciplineChange,
  sportsLanguage,
  onLanguageChange,
}: {
  sportsDiscipline: string;
  onDisciplineChange: (val: string) => void;
  sportsLanguage: string;
  onLanguageChange: (val: string) => void;
}) {
  return (
    <section className="p-4 sm:p-5 rounded-2xl bg-zinc-900/80 border border-emerald-500/20 backdrop-blur-md space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-1">
            <Trophy className="w-3.5 h-3.5" />
            Disciplina Deportiva:
          </span>
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
            {[
              { id: 'mtb', label: '🚵 Ciclismo MTB & Gravel' },
              { id: 'futbol', label: '⚽ Fútbol' },
              { id: 'motor', label: '🏎️ F1 & Motor' },
              { id: 'basket', label: '🏀 Baloncesto / NBA' },
              { id: 'fitness', label: '🏃 Running & Fitness' },
            ].map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onDisciplineChange(d.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  sportsDiscipline === d.id
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
            Idioma de la fuente:
          </span>
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
            {[
              { id: 'es', label: '🇪🇸 Español' },
              { id: 'all', label: '🌍 Global' },
            ].map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => onLanguageChange(l.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  sportsLanguage === l.id
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function PastryFilterBar({
  pastryInput,
  onInputChange,
  pastrySearchTerm,
  pastrySearchMode,
  onModeChange,
  activePastryFilter,
  onSelectPreset,
  onSearchSubmit,
  onClearSearch,
  loading,
}: {
  pastryInput: string;
  onInputChange: (val: string) => void;
  pastrySearchTerm: string;
  pastrySearchMode: 'name' | 'ingredients';
  onModeChange: (mode: 'name' | 'ingredients') => void;
  activePastryFilter: string;
  onSelectPreset: (preset: PastryPreset) => void;
  onSearchSubmit: (term: string, modeOverride?: 'name' | 'ingredients') => void;
  onClearSearch?: () => void;
  loading: boolean;
}) {
  return (
    <section className="p-5 rounded-2xl bg-amber-950/30 border border-amber-500/30 backdrop-blur-md space-y-4">
      <div className="space-y-1.5">
        <span className="text-[11px] font-mono uppercase tracking-wider text-amber-400 flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5" />
          Categorías Rápidas de Repostería:
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {PASTRY_PRESET_FILTERS.map((preset) => {
            const isSel = activePastryFilter === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                  isSel
                    ? 'bg-amber-500/25 text-amber-300 border-amber-400/60 shadow-sm'
                    : 'bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 border-white/5'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSearchSubmit(pastryInput, pastrySearchMode);
        }}
        className="flex flex-col sm:flex-row items-stretch gap-2.5 pt-1"
      >
        <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => {
              onModeChange('name');
              if (pastryInput.trim() === 'manzana, harina, canela') {
                onInputChange('');
                onSearchSubmit('', 'name');
              } else if (pastryInput.trim()) {
                onSearchSubmit(pastryInput, 'name');
              }
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              pastrySearchMode === 'name' ? 'bg-amber-500/20 text-amber-300' : 'text-zinc-400 hover:text-white'
            }`}
          >
            🔍 Por Receta
          </button>
          <button
            type="button"
            onClick={() => {
              onModeChange('ingredients');
              const current = pastryInput.trim();
              const isPresetOrSuggestion =
                !current ||
                PASTRY_PRESET_FILTERS.some(
                  (p) => p.term && p.term.toLowerCase() === current.toLowerCase()
                ) ||
                RECIPE_SUGGESTIONS.some((s) => s.toLowerCase() === current.toLowerCase());
              const nextTerm = isPresetOrSuggestion ? 'manzana, harina, canela' : current;
              onInputChange(nextTerm);
              onSearchSubmit(nextTerm, 'ingredients');
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              pastrySearchMode === 'ingredients'
                ? 'bg-amber-500/20 text-amber-300'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            🍳 Tengo estos ingredientes
          </button>
        </div>

        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={pastryInput}
            onChange={(e) => onInputChange(e.target.value)}
            placeholder={
              pastrySearchMode === 'ingredients'
                ? 'Escribe los ingredientes separados por coma (ej: manzana, harina, canela)...'
                : 'Busca cualquier receta en español (ej: Chocotorta, Tiramisú, Lemon Pie)...'
            }
            className="w-full bg-zinc-900/90 border border-amber-500/30 rounded-xl pl-11 pr-9 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400 transition-all"
          />
          {pastryInput && (
            <button
              type="button"
              onClick={() => {
                onInputChange('');
                if (onClearSearch) {
                  onClearSearch();
                } else {
                  onSearchSubmit('', pastrySearchMode);
                }
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 p-0.5"
              title="Limpiar búsqueda y ver todos los postres"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 font-bold text-xs shadow-md transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Search className="w-4 h-4" />
          <span>{loading ? 'Buscando...' : 'Buscar'}</span>
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-zinc-500 text-[11px] font-mono">Popular:</span>
        {RECIPE_SUGGESTIONS.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => {
              onModeChange('name');
              onInputChange(tag);
              onSearchSubmit(tag, 'name');
            }}
            className={`px-2.5 py-1 rounded-lg border text-xs transition-all ${
              pastrySearchTerm.toLowerCase() === tag.toLowerCase()
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 font-semibold'
                : 'bg-zinc-900 hover:bg-amber-500/10 text-zinc-400 hover:text-amber-300 border-white/5'
            }`}
          >
            {tag}
          </button>
        ))}
      </div>
    </section>
  );
}

export function SavedCollectionBar({
  savedCategoryFilter,
  onSelectFilter,
  savedFolderFilter = 'Todas',
  availableFolders = [],
  onSelectFolder,
  savedSearchQuery = '',
  onSavedSearchChange,
  savedReadFilter = 'all',
  onSelectReadFilter,
  savedTagFilter = 'Todas',
  availableTags = [],
  onSelectTagFilter,
  onOpenImport,
  onExportJson,
}: {
  savedCategoryFilter: string;
  onSelectFilter: (cat: string) => void;
  savedFolderFilter?: string;
  availableFolders?: string[];
  onSelectFolder?: (folder: string) => void;
  savedSearchQuery?: string;
  onSavedSearchChange?: (val: string) => void;
  savedReadFilter?: 'all' | 'unread' | 'read';
  onSelectReadFilter?: (val: 'all' | 'unread' | 'read') => void;
  savedTagFilter?: string;
  availableTags?: string[];
  onSelectTagFilter?: (tag: string) => void;
  onOpenImport?: () => void;
  onExportJson: () => void;
}) {
  return (
    <section className="p-4 rounded-2xl bg-zinc-900/60 border border-white/5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-zinc-300 flex items-center gap-1.5 font-semibold">
            <BookmarkCheck className="w-4 h-4 text-cyan-400" />
            Filtrar por:
          </span>
          {['Todas', 'Noticias', 'Deportes', 'Pastelería', 'Cazador de Precios', 'Bóveda Oscura'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectFilter(cat)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                savedCategoryFilter === cat
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-semibold'
                  : 'bg-zinc-800/60 text-zinc-400 hover:text-white border border-white/5'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {onOpenImport && (
            <button
              type="button"
              onClick={onOpenImport}
              className="px-3.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-semibold flex items-center gap-1.5 transition-all"
            >
              <span>+ Importar URL</span>
            </button>
          )}
          <button
            type="button"
            onClick={onExportJson}
            className="px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-white/10 text-xs font-semibold flex items-center gap-1.5 transition-all"
            title="Descargar copia de seguridad de todos tus artículos y notas en JSON"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Exportar Colección (JSON)</span>
          </button>
        </div>
      </div>

      {(onSavedSearchChange || onSelectReadFilter) && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2 border-t border-white/5">
          {onSavedSearchChange && (
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={savedSearchQuery}
                onChange={(e) => onSavedSearchChange(e.target.value)}
                placeholder="Buscar en títulos, notas personales, etiquetas o texto guardado..."
                className="w-full bg-zinc-950/80 border border-white/10 rounded-xl pl-9 pr-8 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-cyan-400"
              />
              {savedSearchQuery && (
                <button
                  type="button"
                  onClick={() => onSavedSearchChange('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {onSelectReadFilter && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-950/80 border border-white/5 shrink-0">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'unread', label: 'Pendientes' },
                  { id: 'read', label: 'Leídos' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onSelectReadFilter(st.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    savedReadFilter === st.id
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {onSelectFolder && availableFolders.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/5">
          <span className="text-[11px] font-mono text-zinc-500 mr-1">Carpetas:</span>
          {['Todas', ...availableFolders].map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => onSelectFolder(f)}
              className={`px-2.5 py-0.5 rounded-md text-[11px] border transition-colors ${
                savedFolderFilter === f
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-semibold'
                  : 'bg-zinc-950/70 text-zinc-400 hover:text-white border-white/5'
              }`}
            >
              📁 {f}
            </button>
          ))}
        </div>
      )}

      {onSelectTagFilter && availableTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] font-mono text-zinc-500 mr-1">Etiquetas:</span>
          {['Todas', ...availableTags.slice(0, 14)].map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onSelectTagFilter(tag)}
              className={`px-2 py-0.5 rounded-md text-[11px] border transition-colors ${
                savedTagFilter === tag
                  ? 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40 font-semibold'
                  : 'bg-zinc-950/70 text-zinc-400 hover:text-white border-white/5'
              }`}
            >
              {tag === 'Todas' ? 'Todas' : `#${tag}`}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
