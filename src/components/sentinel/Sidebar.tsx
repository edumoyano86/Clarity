'use client';

import React from 'react';
import {
  Layers,
  Bike,
  Cpu,
  FlaskConical,
  ShieldAlert,
  Radio,
  Lock,
  Unlock,
  Database,
  Terminal,
  Trophy,
  Newspaper,
  X,
  type LucideIcon,
} from 'lucide-react';
import { CATEGORIES } from '@/data/sentinel/mockFeed';

const ICONS: Record<string, LucideIcon> = {
  all: Layers,
  Noticias: Newspaper,
  Deportes: Trophy,
  'Ciclismo MTB': Bike,
  Tecnología: Cpu,
  'Laboratorio (Pastelería)': FlaskConical,
  'Bóveda Oscura': ShieldAlert,
};

export interface SidebarProps {
  activeCategory: string;
  onSelectCategory: (catId: string) => void;
  categoryCounts?: Record<string, number>;
  privacyBlur: boolean;
  onTogglePrivacyBlur: () => void;
  isCloudSyncActive?: boolean;
  isLiveSupabase?: boolean;
  isOpen?: boolean;
  onCloseMobile?: () => void;
  inline?: boolean;
  isVaultLocked?: boolean;
  onLockVault?: () => void;
  onUnlockVault?: () => void;
}

export function Sidebar({
  activeCategory,
  onSelectCategory,
  categoryCounts = {},
  privacyBlur,
  onTogglePrivacyBlur,
  isCloudSyncActive,
  isLiveSupabase,
  isOpen = false,
  onCloseMobile = () => {},
  inline = false,
  isVaultLocked = false,
  onLockVault = () => {},
  onUnlockVault = () => {},
}: SidebarProps) {
  const syncActive = Boolean(isCloudSyncActive ?? isLiveSupabase);

  const content = (
    <div className="flex flex-col justify-between h-full">
      {/* Top Branding Section */}
      <div className="p-5 sm:p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-600/30 border border-cyan-500/40 text-cyan-400 shadow-neon-glow">
              <Radio className="w-5 h-5 animate-pulse text-cyan-300" />
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-cyan-400 rounded-full animate-ping" />
            </div>
            <div>
              <h1 className="text-base font-black tracking-widest uppercase bg-gradient-to-r from-zinc-100 via-zinc-200 to-zinc-400 bg-clip-text text-transparent">
                SENTINEL
              </h1>
              <p className="text-[10px] font-mono tracking-wider text-cyan-400/80 uppercase">
                Omni-Hub Aggregator
              </p>
            </div>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden p-1.5 rounded-lg bg-zinc-900 text-zinc-400 hover:text-white border border-white/10"
              title="Cerrar menú"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* System Status Pill */}
        <div className="mb-5 px-3 py-2 rounded-xl bg-zinc-900/80 border border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs text-zinc-300 font-mono">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>BFF Server Engine</span>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            Activo
          </span>
        </div>

        {/* Categories Navigation */}
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 px-3 mb-2 flex items-center justify-between">
            <span>Feeds & Canales</span>
            <Terminal className="w-3 h-3 text-zinc-600" />
          </div>

          <nav className="space-y-1">
            {CATEGORIES.map((cat) => {
              const isVault = cat.id === 'Bóveda Oscura';
              const IconComponent = isVault && isVaultLocked ? Lock : ICONS[cat.id] || Layers;
              const isActive = activeCategory === cat.id;
              const count = categoryCounts[cat.id] ?? 0;

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    onSelectCategory(cat.id);
                    if (onCloseMobile) onCloseMobile();
                  }}
                  className={`
                    w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium 
                    transition-all duration-200 group relative
                    ${
                      isActive
                        ? 'bg-zinc-800/90 text-white shadow-sm border border-white/10'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 border border-transparent'
                    }
                    ${isVault && !isActive ? 'hover:border-rose-500/20 hover:text-rose-300' : ''}
                  `}
                >
                  <div className="flex items-center gap-3">
                    <IconComponent
                      className={`w-4 h-4 transition-colors ${
                        isActive
                          ? isVault
                            ? isVaultLocked
                              ? 'text-zinc-400'
                              : 'text-rose-400'
                            : 'text-cyan-400'
                          : isVault
                            ? isVaultLocked
                              ? 'text-zinc-500 group-hover:text-zinc-300'
                              : 'text-rose-500/70 group-hover:text-rose-400'
                            : 'text-zinc-500 group-hover:text-zinc-300'
                      }`}
                    />
                    <span className="truncate">{cat.label}</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isVault && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                          isVaultLocked
                            ? 'bg-zinc-800 text-zinc-400 border border-white/10'
                            : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        {isVaultLocked ? '🔒 Bloqueada' : '18+'}
                      </span>
                    )}
                    <span
                      className={`text-[11px] font-mono px-2 py-0.5 rounded-md ${
                        isActive
                          ? 'bg-zinc-700 text-zinc-100 font-semibold'
                          : 'bg-zinc-900/80 text-zinc-500 group-hover:text-zinc-300'
                      }`}
                    >
                      {count}
                    </span>
                  </div>

                  {isActive && (
                    <span
                      className={`absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-r-full ${
                        isVault
                          ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]'
                          : 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom Panel: Security & Firestore Sync */}
      <div className="p-4 border-t border-white/5 bg-zinc-950/80 space-y-3">
        <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
              {isVaultLocked ? (
                <Lock className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-emerald-400" />
              )}
              Bóveda Oscura (+18)
            </span>
            <button
              type="button"
              onClick={isVaultLocked ? onUnlockVault : onLockVault}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition-all cursor-pointer ${
                isVaultLocked
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/30'
                  : 'bg-zinc-800 text-zinc-300 border border-white/10 hover:bg-zinc-700'
              }`}
              title={isVaultLocked ? 'Desbloquear Bóveda Oscura' : 'Bloquear Bóveda Oscura'}
            >
              {isVaultLocked ? '🔓 Desbloquear' : '🔒 Bloquear'}
            </button>
          </div>
          <p className="text-[11px] text-zinc-500 leading-tight">
            {isVaultLocked ? 'Canal bloqueado contra miradas indiscretas.' : 'Canal desbloqueado y visible.'}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
              {privacyBlur ? (
                <Lock className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Unlock className="w-3.5 h-3.5 text-zinc-400" />
              )}
              Filtro de Privacidad
            </span>
            <button
              type="button"
              onClick={onTogglePrivacyBlur}
              className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                privacyBlur ? 'bg-amber-500' : 'bg-zinc-700'
              }`}
              title="Activar/Desactivar desenfoque de Bóveda Oscura"
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  privacyBlur ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
          <p className="text-[11px] text-zinc-500 leading-tight">
            {privacyBlur ? 'Bóveda Oscura desenfocada hasta interactuar.' : 'Vista directa sin desenfoque.'}
          </p>
        </div>

        <div className="flex items-center justify-between px-2 text-[11px] font-mono text-zinc-400">
          <span className="flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-zinc-500" />
            {syncActive ? 'Firestore Sync (UID)' : 'Caché Local (Offline)'}
          </span>
          <span className={`w-2 h-2 rounded-full ${syncActive ? 'bg-emerald-400' : 'bg-cyan-400 animate-pulse'}`} />
        </div>
      </div>
    </div>
  );

  if (inline) {
    return (
      <aside className="w-72 shrink-0 bg-zinc-950/90 backdrop-blur-xl border-r border-white/5 hidden xl:flex flex-col justify-between">
        {content}
      </aside>
    );
  }

  return (
    <>
      {isOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 xl:hidden animate-fadeIn"
        />
      )}

      <aside
        className={`
          fixed top-0 bottom-0 left-0 z-50 w-72 bg-zinc-950/95 backdrop-blur-xl border-r border-white/10 shadow-2xl
          flex flex-col justify-between transition-transform duration-300 ease-in-out
          ${isOpen ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        {content}
      </aside>
    </>
  );
}
