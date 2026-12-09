'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  ExternalLink,
  Heart,
  ShieldAlert,
  AlertTriangle,
  Play,
  Film,
  Lock,
} from 'lucide-react';
import type { FeedItem } from '@/lib/sentinel/types';

export interface VideoPlayerModalProps {
  item: FeedItem | null;
  isOpen: boolean;
  onClose: () => void;
  isSaved: boolean;
  onToggleSave?: (item: FeedItem) => void;
  onTriggerPanic?: () => void;
}

export function VideoPlayerModal({
  item,
  isOpen,
  onClose,
  isSaved,
  onToggleSave,
  onTriggerPanic,
}: VideoPlayerModalProps) {
  const [embedUrl, setEmbedUrl] = useState('');
  const [iframeError, setIframeError] = useState(false);
  const [forceIframe, setForceIframe] = useState(false);

  const targetUrl = item?.url || item?.url_origen || '';
  const isXHamsterDirect = Boolean(
    item &&
      (targetUrl.includes('xhamster.com') ||
        item.source_name?.toLowerCase().includes('xhamster'))
  );

  // Listener ultra-sensible para Tecla de Pánico (Esc, Espacio, Q, P, B)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!isOpen) return;
      if (
        e.key === 'Escape' ||
        e.key === ' ' ||
        e.code === 'Space' ||
        e.key === 'q' ||
        e.key === 'Q' ||
        e.key === 'p' ||
        e.key === 'P' ||
        e.key === 'b' ||
        e.key === 'B'
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (onTriggerPanic) {
          onTriggerPanic();
        } else {
          onClose();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose, onTriggerPanic]);

  // Generación de URL Embed limpia según la plataforma
  useEffect(() => {
    if (!isOpen || !targetUrl) {
      setEmbedUrl('');
      setIframeError(false);
      setForceIframe(false);
      return;
    }

    setIframeError(false);
    setForceIframe(false);

    if (item?.embed_url) {
      setEmbedUrl(item.embed_url);
      return;
    }

    if (targetUrl.includes('youjizz.com')) {
      const match = targetUrl.match(/-(\d+)\.html/i) || targetUrl.match(/\/embed\/(\d+)/i);
      if (match) {
        setEmbedUrl(`https://www.youjizz.com/videos/embed/${match[1]}`);
        return;
      }
    }

    if (targetUrl.includes('redtube.com')) {
      const match = targetUrl.match(/([0-9]{5,})/);
      if (match) {
        setEmbedUrl(`https://embed.redtube.com/?id=${match[1]}`);
        return;
      }
    }

    if (targetUrl.includes('pornhub.com')) {
      const match = targetUrl.match(/viewkey=([a-zA-Z0-9]+)/);
      if (match) {
        setEmbedUrl(`https://www.pornhub.com/embed/${match[1]}`);
        return;
      }
    }

    if (targetUrl.includes('xvideos.com')) {
      const match = targetUrl.match(/video\.([a-zA-Z0-9]+)/) || targetUrl.match(/video([0-9]+)/);
      if (match) {
        setEmbedUrl(`https://www.xvideos.com/embedframe/${match[1]}`);
        return;
      }
    }

    if (targetUrl.includes('xhamster.com')) {
      const match = targetUrl.match(/-([a-zA-Z0-9]+)(?:[/?#]|$)/) || targetUrl.match(/([a-zA-Z0-9]+)$/);
      if (match) {
        setEmbedUrl(`https://xhamster.com/embed/${match[1]}`);
        return;
      }
    }

    setEmbedUrl(targetUrl);
  }, [isOpen, targetUrl, item?.embed_url]);

  if (!isOpen || !item) return null;

  const showIframe = Boolean(embedUrl && !iframeError && (!isXHamsterDirect || forceIframe));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-2xl animate-fadeIn">
      <div
        className="w-full max-w-4xl max-h-[92vh] rounded-3xl bg-zinc-950 border border-rose-500/30 shadow-2xl shadow-rose-950/40 overflow-hidden flex flex-col relative"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute -top-32 -right-32 w-80 h-80 bg-rose-500/15 rounded-full blur-3xl pointer-events-none" />

        {/* Header Bar */}
        <div className="p-4 sm:p-5 border-b border-white/5 flex items-center justify-between gap-4 bg-zinc-900/60 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <span className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
              <Film className="w-5 h-5" />
            </span>
            <div className="truncate">
              <span className="text-[11px] font-mono text-rose-400 uppercase tracking-wider block">
                Reproductor In-App // {item.source_name || 'Bóveda'}
              </span>
              <h2 className="text-sm sm:text-base font-bold text-white truncate">{item.title}</h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onTriggerPanic}
              className="px-3 py-1.5 rounded-xl bg-rose-600/30 hover:bg-rose-600/50 text-rose-200 border border-rose-500/50 text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm"
              title="Tecla rápida: Presiona 'Esc' o 'P' para ocultar y cambiar a noticias de inmediato"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
              <span className="hidden sm:inline">Pánico (Esc)</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSave && onToggleSave(item)}
              className={`p-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                isSaved
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                  : 'bg-zinc-900 text-zinc-400 hover:text-rose-300 border-white/10'
              }`}
              title={isSaved ? 'Quitar de tus guardados' : 'Guardar en tu colección'}
            >
              <Heart className={`w-4 h-4 ${isSaved ? 'fill-rose-500 text-rose-500' : ''}`} />
            </button>

            <a
              href={targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/10 transition-colors"
              title="Abrir en pestaña externa"
            >
              <ExternalLink className="w-4 h-4" />
            </a>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-zinc-900 text-zinc-400 hover:text-white border border-white/10 transition-colors"
              title="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Video Player Container */}
        <div className="relative w-full aspect-video bg-black flex items-center justify-center overflow-hidden">
          {showIframe ? (
            <iframe
              src={embedUrl}
              title={item.title}
              allowFullScreen
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              sandbox="allow-same-origin allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation"
              referrerPolicy="no-referrer-when-downgrade"
              className="w-full h-full border-0"
              onError={() => setIframeError(true)}
            />
          ) : (
            <div className="relative w-full h-full flex items-center justify-center p-8 text-center">
              {item.image_url && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.image_url}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-35 blur-xs scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/75 to-black/60" />
                </>
              )}
              <div className="relative z-10 max-w-md space-y-3 text-zinc-300">
                <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
                <p className="text-sm font-semibold text-zinc-100">
                  {isXHamsterDirect
                    ? 'xHamster deshabilitó su reproductor embebido externo y solo permite iniciar la reproducción en su portal oficial.'
                    : 'Esta plataforma solicita reproducción en pestaña directa para mayor calidad.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <a
                    href={targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-lg transition-all"
                  >
                    <Play className="w-4 h-4 fill-white" />
                    <span>Reproducir en {item.source_name || 'Portal Oficial'}</span>
                  </a>
                  {isXHamsterDirect && embedUrl && (
                    <button
                      type="button"
                      onClick={() => setForceIframe(true)}
                      className="px-4 py-2.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border border-white/15 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Probar visor embebido
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="p-4 border-t border-white/5 bg-zinc-900/40 flex flex-wrap items-center justify-between text-xs text-zinc-400 gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-rose-400" />
            <span>Modo incógnito seguro activo &bull; Sin rastros en historial de Sentinel</span>
          </div>

          <div className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-500">
            <span>Atajo de seguridad: presiona</span>
            <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-zinc-300">Esc</kbd>
            <span>o</span>
            <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-zinc-300">P</kbd>
            <span>para ocultar</span>
          </div>
        </div>
      </div>
    </div>
  );
}
