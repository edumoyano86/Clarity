import React, { useState, useEffect } from 'react';
import { 
  ShieldAlert, 
  X, 
  Plus, 
  Check, 
  Lock, 
  Sparkles, 
  Film, 
  SlidersHorizontal,
  Compass,
  Globe
} from 'lucide-react';
import { supabase } from '@/lib/sentinel/supabaseClient';

const PROVIDERS = [
  { id: 'all', label: 'Todas las fuentes' },
  { id: 'xvideos', label: 'XVideos' },
  { id: 'xhamster', label: 'xHamster' },
  { id: 'redtube', label: 'RedTube' },
  { id: 'eporner', label: 'Eporner HD' },
  { id: 'pornhub', label: 'Pornhub' },
];

const ORIENTATIONS = ['Todo', 'Hetero', 'Gay', 'Bi', 'Trans'];

const TOPIC_SUGGESTIONS = [
  'Amateur', 'Milf', 'POV', 'Lesbiana', 'Latina', 
  'Anal', 'Trío', 'Masaje', 'Creampie', 'Cosplay', 
  'Vintage', 'BDSM', 'HD 4K', 'Japonesa'
];

export function VaultPreferencesModal({ isOpen, onClose, onSave, onDisableVault, currentPreferences }) {
  const [provider, setProvider] = useState(currentPreferences?.provider || 'all');
  const [orientation, setOrientation] = useState(currentPreferences?.orientation || 'Todo');
  const [tags, setTags] = useState(currentPreferences?.tags || ['Amateur', 'HD 4K']);
  const [tagInput, setTagInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (currentPreferences) {
      setProvider(currentPreferences.provider || 'all');
      setOrientation(currentPreferences.orientation || 'Todo');
      setTags(currentPreferences.tags || ['Amateur', 'HD 4K']);
    }
  }, [currentPreferences]);

  if (!isOpen) return null;

  function handleAddTag(tagToAdd) {
    const val = (tagToAdd || tagInput).trim();
    if (val && !tags.includes(val) && tags.length < 12) {
      setTags([...tags, val]);
      setTagInput('');
    }
  }

  function handleRemoveTag(tagToRemove) {
    setTags(tags.filter(t => t !== tagToRemove));
  }

  async function handleSave() {
    setIsSaving(true);
    const prefs = {
      provider,
      orientation,
      tags,
      updated_at: new Date().toISOString()
    };

    try {
      localStorage.setItem('sentinel_vault_preferences', JSON.stringify(prefs));
    } catch (e) {
      console.warn('Error al guardar en localStorage:', e);
    }

    if (supabase) {
      try {
        await supabase
          .from('sentinel_vault_preferences')
          .insert([prefs]);
      } catch (err) {}
    }

    setIsSaving(false);
    if (onSave) onSave(prefs);
    if (onClose) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div 
        className="w-full max-w-lg rounded-3xl bg-zinc-950/95 border border-rose-500/30 shadow-2xl shadow-rose-950/50 overflow-hidden flex flex-col relative"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute -top-24 -right-24 w-60 h-60 bg-rose-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="p-6 border-b border-white/5 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shadow-sm">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                Bóveda Oscura &bull; Configuración
              </h3>
              <p className="text-xs text-zinc-400">
                Selecciona plataformas gratis, orientaciones y temas favoritos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-zinc-900 text-zinc-400 hover:text-white border border-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* 1. Proveedor / Plataforma */}
          <div className="space-y-2.5">
            <label className="text-xs font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-rose-400" />
              Plataformas de Video
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProvider(p.id)}
                  className={`py-2 px-2.5 rounded-xl text-xs font-semibold transition-all border text-center ${
                    provider === p.id
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-sm'
                      : 'bg-zinc-900/70 text-zinc-400 border-white/5 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Orientación */}
          <div className="space-y-2.5">
            <label className="text-xs font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-rose-400" />
              Orientación de Contenido
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {ORIENTATIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setOrientation(opt)}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold transition-all border text-center ${
                    orientation === opt
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-sm'
                      : 'bg-zinc-900/70 text-zinc-400 border-white/5 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Tags & Tópicos de Búsqueda */}
          <div className="space-y-2.5">
            <label className="text-xs font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-rose-400" />
              Tópicos / Categorías Favoritas
            </label>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddTag(); } }}
                placeholder="Añade cualquier categoría o actriz (ej: Latina, Cosplay, POV)..."
                className="flex-1 bg-zinc-900/90 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-500/50"
              />
              <button
                type="button"
                onClick={() => handleAddTag()}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold flex items-center gap-1 transition-colors border border-white/5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Añadir</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 min-h-[32px] p-2 rounded-xl bg-zinc-900/50 border border-white/5">
              {tags.length === 0 ? (
                <span className="text-[11px] text-zinc-500 font-mono italic">Sin tópicos específicos (feed general)</span>
              ) : (
                tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30"
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      className="hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-mono text-zinc-500">Sugerencias:</span>
              {TOPIC_SUGGESTIONS.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => handleAddTag(sug)}
                  disabled={tags.includes(sug)}
                  className="text-[10px] px-2 py-0.5 rounded-md bg-zinc-800/80 hover:bg-rose-500/10 text-zinc-400 hover:text-rose-300 border border-white/5 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                >
                  +{sug}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Opciones de Seguridad y Desactivación Total */}
          <div className="pt-3 border-t border-white/5 space-y-2">
            <label className="text-xs font-mono uppercase tracking-wider text-zinc-400 block">
              Control del Canal (+18)
            </label>
            <div className="flex flex-col sm:flex-row items-center gap-2">
              {onDisableVault && (
                <button
                  type="button"
                  onClick={() => {
                    onDisableVault();
                    if (onClose) onClose();
                  }}
                  className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-semibold transition-colors text-center"
                >
                  🚫 Desactivar Canal por Completo
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.removeItem('sentinel_vault_age_verified');
                  } catch {}
                  if (onClose) onClose();
                  window.location.reload();
                }}
                className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-white/5 text-xs font-medium transition-colors text-center"
              >
                🔒 Bloquear con Verificación +18
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-white/5 bg-zinc-950/80 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-200"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-400 hover:to-pink-500 text-white font-semibold text-xs shadow-lg shadow-rose-500/20 transition-all flex items-center gap-2"
          >
            <Check className="w-4 h-4" />
            <span>{isSaving ? 'Guardando...' : 'Aplicar Preferencias'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
