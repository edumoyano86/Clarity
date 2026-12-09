'use client';

import React from 'react';
import {
  Search,
  Menu,
  Filter,
  RefreshCw,
  X,
  AlertTriangle,
  Lock,
} from 'lucide-react';
import { CATEGORIES } from '@/data/sentinel/mockFeed';

export interface HeaderProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  activeCategory: string;
  onSelectCategory: (catId: string) => void;
  onOpenMobileMenu: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  onTriggerPanic?: () => void;
  isVaultLocked?: boolean;
  onLockVault?: () => void;
  onUnlockVault?: () => void;
}

export function Header({
  searchQuery,
  onSearchChange,
  activeCategory,
  onSelectCategory,
  onOpenMobileMenu,
  onRefresh,
  isRefreshing,
  onTriggerPanic,
  isVaultLocked = false,
  onLockVault = () => {},
}: HeaderProps) {
  const isVault = activeCategory === 'Bóveda Oscura' || activeCategory === 'Bóveda';

  return (
    <header className="sticky top-0 z-30 w-full bg-zinc-950/80 backdrop-blur-xl border-b border-white/5 px-4 sm:px-8 py-3.5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Left: Mobile trigger & Search Input */}
        <div className="flex items-center gap-3 flex-1 max-w-xl">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="xl:hidden p-2 rounded-xl bg-zinc-900 border border-white/10 text-zinc-300 hover:text-white"
            title="Abrir panel de canales Sentinel"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="relative w-full">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar por titular, tag (#MTB, #IA) o fuente..."
              className="w-full bg-zinc-900/80 border border-white/5 rounded-xl pl-9 pr-9 py-2 text-xs sm:text-sm text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 transition-all font-sans"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Right Action Bar */}
        <div className="flex items-center justify-between md:justify-end gap-2.5">
          {isVault && (
            <button
              type="button"
              onClick={onLockVault}
              className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              title="Bloquear Bóveda Oscura y volver a Noticias"
            >
              <Lock className="w-3.5 h-3.5 text-rose-400" />
              <span>Bloquear</span>
            </button>
          )}

          {onTriggerPanic && (
            <button
              type="button"
              onClick={onTriggerPanic}
              className="px-3 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              title="Pánico Inmediato: Camufla la pantalla al instante (Teclas: ESC, P, F2)"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
              <span className="hidden sm:inline">Pánico</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300 hover:text-white text-xs font-medium flex items-center gap-2 transition-all disabled:opacity-50"
            title="Sincronizar feeds en vivo"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Sincronizar</span>
          </button>
        </div>
      </div>

      {/* Horizontal Category Tabs for Top Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-3 mt-1 border-t border-white/5">
        <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 flex items-center gap-1 shrink-0 mr-1">
          <Filter className="w-3 h-3" />
          Filtrar:
        </span>
        {CATEGORIES.map((cat) => {
          const isActive = activeCategory === cat.id;
          const isCatVault = cat.id === 'Bóveda Oscura';

          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(cat.id)}
              className={`
                whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-medium transition-all shrink-0
                ${
                  isActive
                    ? isCatVault
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm'
                      : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 shadow-sm'
                    : 'bg-zinc-900/60 text-zinc-400 border border-white/5 hover:text-zinc-200 hover:bg-zinc-800'
                }
              `}
            >
              {isCatVault && isVaultLocked ? '🔒 Bóveda (+18)' : cat.label}
            </button>
          );
        })}
      </div>
    </header>
  );
}
