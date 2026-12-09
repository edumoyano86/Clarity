'use client';

import React, { useState } from 'react';
import { LayoutDashboard, Plus, ChevronUp, ChevronDown, X } from 'lucide-react';
import { DEFAULT_SPEED_DIALS } from '@/lib/sentinel/savedItemsService';
import type { SpeedDialItem } from '@/lib/sentinel/types';

export interface SpeedDialDockProps {
  speedDials: SpeedDialItem[];
  onAddDial: (dial: SpeedDialItem) => void;
  onDeleteDial: (dialId: string) => void;
  onResetDials: () => void;
}

const DIAL_ICONS = ['🔗', '⚡', '🔥', '🛒', '📈', '🚀', '💻', '🎯', '📁', '🚴'];

export function SpeedDialDock({
  speedDials,
  onAddDial,
  onDeleteDial,
  onResetDials,
}: SpeedDialDockProps) {
  const [speedDialOpen, setSpeedDialOpen] = useState(true);
  const [isEditingSpeedDials, setIsEditingSpeedDials] = useState(false);
  const [showAddDialModal, setShowAddDialModal] = useState(false);
  const [newDialName, setNewDialName] = useState('');
  const [newDialUrl, setNewDialUrl] = useState('');
  const [newDialIcon, setNewDialIcon] = useState('🔗');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDialName.trim() || !newDialUrl.trim()) return;

    let cleanUrl = newDialUrl.trim();
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = `https://${cleanUrl}`;
    }

    onAddDial({
      id: `custom-${Date.now()}`,
      name: newDialName.trim(),
      url: cleanUrl,
      icon: newDialIcon || '🔗',
      desc: 'Acceso Rápido',
      color: 'from-zinc-800 to-zinc-900 border-white/10',
    });

    setNewDialName('');
    setNewDialUrl('');
    setNewDialIcon('🔗');
    setShowAddDialModal(false);
  };

  return (
    <>
      <section className="rounded-3xl bg-zinc-900/60 border border-white/10 p-4 sm:p-5 backdrop-blur-xl space-y-3">
        <div
          className="flex items-center justify-between gap-3 cursor-pointer"
          onClick={() => setSpeedDialOpen(!speedDialOpen)}
        >
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
              <LayoutDashboard className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs sm:text-sm font-bold text-white">
                  Ultra-Administrador // Speed Dial Dock
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                  {speedDials.length} accesos directos
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 hidden sm:block">
                Tu centro de comando rápido para abrir Vercel, Firebase, repositorios y herramientas en 1 clic.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowAddDialModal(true);
              }}
              className="px-2.5 py-1 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-[11px] font-semibold flex items-center gap-1 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Añadir Enlace</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsEditingSpeedDials(!isEditingSpeedDials);
              }}
              className={`px-2.5 py-1 rounded-xl border text-[11px] font-semibold flex items-center gap-1 transition-all ${
                isEditingSpeedDials
                  ? 'bg-rose-500/25 text-rose-300 border-rose-500/50 shadow-sm'
                  : 'bg-zinc-800 text-zinc-300 hover:text-white border-white/10'
              }`}
            >
              <span>{isEditingSpeedDials ? '✓ Listo' : '🗑️ Eliminar Enlaces'}</span>
            </button>

            {speedDials.length < DEFAULT_SPEED_DIALS.length && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onResetDials();
                }}
                className="px-2 py-1 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 text-[10px] border border-white/5 transition-all hidden sm:block"
                title="Restaurar accesos directos originales"
              >
                Restaurar
              </button>
            )}

            <div className="text-zinc-400 p-1">
              {speedDialOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </div>
          </div>
        </div>

        {speedDialOpen && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 pt-1">
            {speedDials.map((dial) => (
              <div key={dial.id} className="relative group">
                <a
                  href={dial.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`block p-3 rounded-2xl bg-gradient-to-b ${
                    dial.color || 'from-zinc-900 to-zinc-950 border-white/5'
                  } border hover:border-cyan-400/50 hover:scale-[1.02] active:scale-95 transition-all text-left flex flex-col justify-between h-full`}
                >
                  <div className="text-xl mb-1">{dial.icon}</div>
                  <div>
                    <div className="text-xs font-bold text-white group-hover:text-cyan-300 transition-colors truncate">
                      {dial.name}
                    </div>
                    <div className="text-[10px] text-zinc-500 truncate">{dial.desc}</div>
                  </div>
                </a>

                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onDeleteDial(dial.id);
                  }}
                  className={`absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-xl border border-rose-400/60 transition-all z-20 ${
                    isEditingSpeedDials
                      ? 'opacity-100 scale-100 animate-bounce'
                      : 'opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100'
                  }`}
                  title={`Eliminar enlace "${dial.name}"`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {showAddDialModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-sm rounded-2xl bg-zinc-900 border border-cyan-500/40 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-cyan-400" />
                Añadir Enlace Rápido
              </h3>
              <button
                type="button"
                onClick={() => setShowAddDialModal(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="text-[11px] font-mono uppercase text-zinc-400 block mb-1">
                  Nombre del Enlace
                </label>
                <input
                  type="text"
                  value={newDialName}
                  onChange={(e) => setNewDialName(e.target.value)}
                  placeholder="ej: Clarity App, Banco Galicia, ChatGPT..."
                  className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-mono uppercase text-zinc-400 block mb-1">
                  URL o Enlace Web
                </label>
                <input
                  type="text"
                  value={newDialUrl}
                  onChange={(e) => setNewDialUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-mono uppercase text-zinc-400 block mb-1">
                  Ícono o Emoji
                </label>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {DIAL_ICONS.map((ico) => (
                    <button
                      key={ico}
                      type="button"
                      onClick={() => setNewDialIcon(ico)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm border transition-all ${
                        newDialIcon === ico
                          ? 'bg-cyan-500/25 border-cyan-400 text-white'
                          : 'bg-zinc-950 border-white/10 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {ico}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddDialModal(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-bold transition-colors"
                >
                  Guardar Enlace
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
