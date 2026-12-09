'use client';

import React from 'react';
import { Lock, Unlock } from 'lucide-react';

export interface VaultLockedCardProps {
  onBackToNews: () => void;
  onUnlock: () => void;
}

export function VaultLockedCard({ onBackToNews, onUnlock }: VaultLockedCardProps) {
  return (
    <div className="py-16 flex flex-col items-center justify-center text-center p-8 rounded-3xl bg-zinc-900/60 border border-white/10 backdrop-blur-xl max-w-lg mx-auto shadow-2xl space-y-5 animate-fadeIn">
      <div className="relative">
        <div className="w-16 h-16 rounded-2xl bg-zinc-800/90 border border-rose-500/30 flex items-center justify-center text-rose-400 shadow-lg shadow-rose-950/50">
          <Lock className="w-8 h-8 animate-pulse text-rose-400" />
        </div>
        <span className="absolute -top-1 -right-1 w-3 h-3 bg-rose-500 rounded-full" />
      </div>

      <div className="space-y-1.5">
        <h2 className="text-lg font-bold text-white tracking-tight flex items-center justify-center gap-2">
          Bóveda Oscura Bloqueada
        </h2>
        <p className="text-xs text-zinc-400 max-w-sm leading-relaxed">
          Este canal se encuentra protegido contra miradas curiosas. Haz clic en desbloquear para acceder a tus contenidos.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full pt-2">
        <button
          type="button"
          onClick={onBackToNews}
          className="w-full sm:flex-1 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold transition-colors"
        >
          Volver a Noticias
        </button>
        <button
          type="button"
          onClick={onUnlock}
          className="w-full sm:flex-1 px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-xs font-bold shadow-lg shadow-rose-950 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Unlock className="w-4 h-4" />
          <span>Desbloquear Bóveda</span>
        </button>
      </div>
    </div>
  );
}
