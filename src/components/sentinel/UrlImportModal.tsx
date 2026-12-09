'use client';

import React, { useEffect, useState } from 'react';
import {
  Link2,
  X,
  Loader2,
  BookmarkPlus,
  ExternalLink,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  Folder,
} from 'lucide-react';
import { extractArticleDetails } from '@/lib/sentinel/articleExtractor';
import {
  buildImportedFeedItem,
  parseImportUrlCandidate,
} from '@/lib/sentinel/urlImportHelper';
import type { FeedItem } from '@/lib/sentinel/types';

export interface UrlImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategory?: string;
  existingFolders?: string[];
  onImport: (item: FeedItem, openImmediately: boolean) => Promise<void> | void;
}

const IMPORT_CATEGORIES = [
  { id: 'Noticias', label: 'Noticias / Artículo' },
  { id: 'Laboratorio (Pastelería)', label: 'Receta / Pastelería' },
  { id: 'Deportes', label: 'Deportes / Ciclismo' },
  { id: 'Bóveda Oscura', label: 'Video / Bóveda (+18)' },
  { id: 'Cazador de Precios', label: 'Oferta / Producto' },
];

export function UrlImportModal({
  isOpen,
  onClose,
  defaultCategory = 'Noticias',
  existingFolders = [],
  onImport,
}: UrlImportModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [imageInput, setImageInput] = useState('');
  const [category, setCategory] = useState(
    IMPORT_CATEGORIES.some((c) => c.id === defaultCategory) ? defaultCategory : 'Noticias'
  );
  const [folder, setFolder] = useState('General');
  const [embedUrl, setEmbedUrl] = useState<string | undefined>(undefined);
  const [contentParagraphs, setContentParagraphs] = useState<string[] | undefined>(undefined);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusNote, setStatusNote] = useState<{
    type: 'info' | 'warn' | 'ok';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (IMPORT_CATEGORIES.some((c) => c.id === defaultCategory)) {
      setCategory(defaultCategory);
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [defaultCategory, isOpen, onClose]);

  if (!isOpen) return null;

  const resetForm = () => {
    setUrlInput('');
    setTitleInput('');
    setDescriptionInput('');
    setImageInput('');
    setFolder('General');
    setEmbedUrl(undefined);
    setContentParagraphs(undefined);
    setStatusNote(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleInspect = async () => {
    const parsed = parseImportUrlCandidate(urlInput);
    if (!parsed.ok) {
      setStatusNote({ type: 'warn', text: parsed.error });
      return;
    }

    setCategory(parsed.suggestedCategory);
    if (!titleInput.trim()) setTitleInput(parsed.suggestedTitle);
    setEmbedUrl(parsed.embedUrl);
    setContentParagraphs(undefined);

    if (!parsed.canProxyExtract) {
      setStatusNote({
        type: 'info',
        text: `Portal detectado (${parsed.hostname}). Este dominio no admite extracción automática vía lector proxy, pero puedes guardarlo y abrirlo directamente en tu navegador con tu sesión activa.`,
      });
      return;
    }

    setIsInspecting(true);
    setStatusNote(null);
    try {
      const details = await extractArticleDetails(parsed.url);
      if (details?.title && !titleInput.trim()) setTitleInput(details.title);
      if (details?.image) setImageInput(details.image);
      if (details?.description) setDescriptionInput(details.description);
      if (details?.steps?.length) setContentParagraphs(details.steps);

      if (details?.blockedReason) {
        setStatusNote({
          type: 'warn',
          text: `${details.blockedReason} Igualmente puedes guardarlo en tu colección para abrirlo con un clic.`,
        });
      } else if (details?.title || details?.steps?.length) {
        setStatusNote({
          type: 'ok',
          text: `Vista previa extraída de ${parsed.hostname}${details.steps.length ? ` (${details.steps.length} bloques de contenido)` : ''}.`,
        });
      } else {
        setStatusNote({
          type: 'info',
          text: `Enlace validado (${parsed.hostname}). Completa o edita el título antes de guardar.`,
        });
      }
    } finally {
      setIsInspecting(false);
    }
  };

  const handleSubmit = async (openImmediately: boolean) => {
    const parsed = parseImportUrlCandidate(urlInput);
    if (!parsed.ok) {
      setStatusNote({ type: 'warn', text: parsed.error });
      return;
    }

    setIsSaving(true);
    try {
      const item = buildImportedFeedItem({
        url: parsed.url,
        title: titleInput.trim() || parsed.suggestedTitle,
        category,
        hostname: parsed.hostname,
        description: descriptionInput,
        image: imageInput,
        embedUrl: embedUrl || parsed.embedUrl,
        folder,
        contentParagraphs,
      });
      await onImport(item, openImmediately);
      handleClose();
    } finally {
      setIsSaving(false);
    }
  };

  const suggestedFolders = Array.from(
    new Set(['General', 'Recetas Favoritas', 'Lecturas', 'Videos', ...existingFolders])
  ).slice(0, 6);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sentinel-import-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-zinc-900 border border-cyan-500/30 p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 id="sentinel-import-title" className="text-sm font-bold text-white flex items-center gap-2">
            <Link2 className="w-4 h-4 text-cyan-400" />
            Importar por URL a Sentinel
          </h3>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar importador"
            className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed">
          Pega cualquier enlace de noticia, receta o video público (o de un perfil privado con sesión en tu navegador) para organizarlo en tu colección y abrirlo en el lector o reproductor.
        </p>

        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="sentinel-import-url" className="text-[11px] font-medium text-zinc-300">
              URL del enlace
            </label>
            <div className="flex gap-2">
              <input
                id="sentinel-import-url"
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.paulinacocina.net/... o enlace de video/perfil"
                className="flex-1 bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={handleInspect}
                disabled={isInspecting || !urlInput.trim()}
                className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-cyan-300 border border-cyan-500/30 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                {isInspecting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Analizar</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="sentinel-import-category" className="text-[11px] font-medium text-zinc-300">
                Sección
              </label>
              <select
                id="sentinel-import-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-cyan-400"
              >
                {IMPORT_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="sentinel-import-folder" className="text-[11px] font-medium text-zinc-300 flex items-center gap-1">
                <Folder className="w-3 h-3 text-cyan-400" />
                Carpeta / Lista
              </label>
              <input
                id="sentinel-import-folder"
                type="text"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                placeholder="General"
                className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {suggestedFolders.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFolder(f)}
                className={`px-2 py-0.5 rounded-md text-[10px] border transition-colors ${
                  folder === f
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-semibold'
                    : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200 border-white/10'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <label htmlFor="sentinel-import-name" className="text-[11px] font-medium text-zinc-300">
              Título personalizado (opcional)
            </label>
            <input
              id="sentinel-import-name"
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="Ej: Tarta de manzana rápida / Canal de referencia"
              className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-cyan-400"
            />
          </div>

          {statusNote && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                statusNote.type === 'warn'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  : statusNote.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-200'
              }`}
            >
              {statusNote.type === 'warn' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              )}
              <span>{statusNote.text}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={handleClose}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit(false)}
            disabled={isSaving || !urlInput.trim()}
            className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/10 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-cyan-400" />
            <span>Solo Guardar</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit(true)}
            disabled={isSaving || !urlInput.trim()}
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Guardar y Abrir</span>
          </button>
        </div>
      </div>
    </div>
  );
}
