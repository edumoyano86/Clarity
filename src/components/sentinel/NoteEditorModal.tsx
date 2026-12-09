'use client';

import React from 'react';
import { CheckCircle2, Clock, FileEdit, Folder, Tag, X } from 'lucide-react';
import type { FeedItem } from '@/lib/sentinel/types';

export interface NoteEditorModalProps {
  item: FeedItem | null;
  noteText: string;
  folderText?: string;
  tagsText?: string;
  readStatus?: 'unread' | 'read';
  existingFolders?: string[];
  onNoteTextChange: (val: string) => void;
  onFolderTextChange?: (val: string) => void;
  onTagsTextChange?: (val: string) => void;
  onReadStatusChange?: (val: 'unread' | 'read') => void;
  onClose: () => void;
  onSave: () => void;
}

export function NoteEditorModal({
  item,
  noteText,
  folderText = 'General',
  tagsText = '',
  readStatus = 'unread',
  existingFolders = [],
  onNoteTextChange,
  onFolderTextChange,
  onTagsTextChange,
  onReadStatusChange,
  onClose,
  onSave,
}: NoteEditorModalProps) {
  if (!item) return null;

  const isVaultItem = item.category === 'Bóveda Oscura';
  const baseDefaults = isVaultItem
    ? ['Favoritos', 'Ver luego', 'Top HD', 'Series']
    : ['General', 'Favoritos', 'Recetas', 'Lecturas', 'Videos'];
  const folderOptions = Array.from(new Set([...baseDefaults, ...existingFolders])).slice(0, 8);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-amber-500/40 p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <FileEdit className="w-4 h-4 text-amber-400" />
            {isVaultItem ? 'Playlist Privada, Etiquetas y Nota' : 'Nota, Etiquetas y Carpeta Privada'}
          </h3>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-400 truncate">{item.title}</p>

        {onFolderTextChange && (
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-zinc-300 flex items-center gap-1">
              <Folder className="w-3 h-3 text-cyan-400" />
              {isVaultItem ? 'Playlist Privada / Colección' : 'Carpeta / Colección'}
            </label>
            <input
              type="text"
              value={folderText}
              onChange={(e) => onFolderTextChange(e.target.value)}
              placeholder="General"
              className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-cyan-400"
            />
            <div className="flex flex-wrap gap-1.5">
              {folderOptions.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => onFolderTextChange(f)}
                  className={`px-2 py-0.5 rounded-md text-[10px] border transition-colors ${
                    folderText === f
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-semibold'
                      : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200 border-white/10'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        )}

        {onTagsTextChange && (
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-zinc-300 flex items-center gap-1">
              <Tag className="w-3 h-3 text-fuchsia-400" />
              Etiquetas (separadas por coma)
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => onTagsTextChange(e.target.value)}
              placeholder="Ej: lectura-finde, ia, favorito"
              className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-fuchsia-400"
            />
          </div>
        )}

        {onReadStatusChange && !isVaultItem && (
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-zinc-950/70 border border-white/10">
            <span className="text-[11px] font-medium text-zinc-300">Estado de lectura</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onReadStatusChange('unread')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition-colors ${
                  readStatus !== 'read'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-zinc-900 text-zinc-400 border-white/5 hover:text-zinc-200'
                }`}
              >
                <Clock className="w-3 h-3" />
                Pendiente
              </button>
              <button
                type="button"
                onClick={() => onReadStatusChange('read')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition-colors ${
                  readStatus === 'read'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-zinc-900 text-zinc-400 border-white/5 hover:text-zinc-200'
                }`}
              >
                <CheckCircle2 className="w-3 h-3" />
                Leído
              </button>
            </div>
          </div>
        )}

        <textarea
          value={noteText}
          onChange={(e) => onNoteTextChange(e.target.value)}
          placeholder="Ej: Para el cumple de mamá, usar molde de 20cm, reemplazar azúcar por miel..."
          rows={3}
          className="w-full bg-zinc-950 border border-white/10 rounded-xl p-3 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
        />

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onSave}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold transition-colors"
          >
            Guardar Cambios
          </button>
        </div>
      </div>
    </div>
  );
}
