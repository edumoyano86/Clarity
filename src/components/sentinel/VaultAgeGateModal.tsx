'use client';

import React from 'react';
import { ShieldAlert, Film, Check } from 'lucide-react';

export interface VaultAgeGateModalProps {
  onExit: () => void;
  onVerify: () => void;
}

export function VaultAgeGateModal({ onExit, onVerify }: VaultAgeGateModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl animate-fadeIn">
      <div
        className="w-full max-w-xl rounded-3xl bg-zinc-950 border border-rose-500/40 shadow-2xl shadow-rose-950/60 overflow-hidden flex flex-col relative"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute -top-24 -right-24 w-72 h-72 bg-rose-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="p-6 border-b border-white/5 bg-zinc-900/60 flex items-start gap-4">
          <div className="p-3 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 shrink-0 shadow-lg">
            <ShieldAlert className="w-8 h-8 animate-pulse" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40">
                Control de Acceso &bull; +18
              </span>
              <span className="text-xs font-mono text-zinc-500">Sentinel Vault Security</span>
            </div>
            <h2 className="text-lg font-bold text-white tracking-tight">
              Bóveda Oscura // Verificación de Mayoría de Edad (+18)
            </h2>
          </div>
        </div>

        <div className="p-6 space-y-4 text-xs text-zinc-300 max-h-[65vh] overflow-y-auto">
          <div className="p-4 rounded-2xl bg-zinc-900/70 border border-white/5 space-y-2">
            <h3 className="font-semibold text-rose-300 text-sm flex items-center gap-1.5">
              <Film className="w-4 h-4 text-rose-400" />
              ¿Qué es Bóveda Oscura?
            </h3>
            <p className="leading-relaxed text-zinc-300">
              Es un canal privado de Sentinel para contenido audiovisual para adultos (+18) consultado directamente desde nuestro servidor BFF hacia plataformas abiertas sin publicidad invasiva ni rastreo comercial.
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-semibold text-zinc-200 uppercase tracking-wider text-[11px] font-mono">
              Privacidad y Seguridad Garantizadas:
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-zinc-900/50 border border-white/5 space-y-1">
                <span className="font-bold text-zinc-100 flex items-center gap-1">🔒 Cero Rastreo</span>
                <p className="text-zinc-400 text-[10px] leading-tight">
                  No se guarda historial de reproducción en tu base de datos de Clarity.
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-zinc-900/50 border border-white/5 space-y-1">
                <span className="font-bold text-zinc-100 flex items-center gap-1">👁️ Desenfoque</span>
                <p className="text-zinc-400 text-[10px] leading-tight">
                  Miniaturas protegidas hasta interactuar con ellas.
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-zinc-900/50 border border-white/5 space-y-1">
                <span className="font-bold text-zinc-100 flex items-center gap-1">🚨 Pánico Inmediato</span>
                <p className="text-zinc-400 text-[10px] leading-tight">
                  Tecla Esc o P para camuflar la pantalla al instante.
                </p>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-200 text-[11px] leading-relaxed">
            <strong>Confirmación Única de Edad:</strong> Para acceder a este canal, debes confirmar que eres mayor de 18 años.{' '}
            <strong>Solo te lo pediremos esta única vez</strong> para tu cuenta de Clarity. Podrás bloquear o desbloquear la Bóveda en cualquier momento desde los controles de seguridad.
          </div>
        </div>

        <div className="p-5 border-t border-white/5 bg-zinc-900/60 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onExit}
            className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
          >
            Soy menor / Salir a Noticias
          </button>

          <button
            type="button"
            onClick={onVerify}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-xs font-bold shadow-lg shadow-rose-950 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Soy mayor de 18 años (Confirmar y Entrar)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
export default VaultAgeGateModal;
