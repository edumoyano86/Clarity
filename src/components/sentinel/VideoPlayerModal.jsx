import React, { useEffect, useState } from 'react';
import { 
  X, 
  ExternalLink, 
  Heart, 
  ShieldAlert, 
  AlertTriangle, 
  Play, 
  Film,
  Lock
} from 'lucide-react';

export function VideoPlayerModal({ 
  item, 
  isOpen, 
  onClose, 
  isSaved, 
  onToggleSave,
  onTriggerPanic 
}) {
  const [embedUrl, setEmbedUrl] = useState('');
  const [iframeError, setIframeError] = useState(false);

  const targetUrl = item?.url || item?.url_origen || '';
  const isVault = item?.category === 'Bóveda Oscura';

  // Listener ultra-sensible para Tecla de Pánico (Esc, Espacio, Q, P, B)
  useEffect(() => {
    function handleKeyDown(e) {
      if (!isOpen) return;
      if (
        e.key === 'Escape' || 
        e.key === ' ' || e.code === 'Space' ||
        e.key === 'q' || e.key === 'Q' ||
        e.key === 'p' || e.key === 'P' ||
        e.key === 'b' || e.key === 'B'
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
      return;
    }

    setIframeError(false);

    if (item?.embed_url) {
      setEmbedUrl(item.embed_url);
      return;
    }

    // 1. Eporner
    if (targetUrl.includes('eporner.com')) {
      const match = targetUrl.match(/video-([a-zA-Z0-9]+)/) || targetUrl.match(/eporner\.com\/([a-zA-Z0-9]+)/);
      if (match) {
        setEmbedUrl(`https://www.eporner.com/embed/${match[1]}/`);
        return;
      }
    }

    // 2. RedTube
    if (targetUrl.includes('redtube.com')) {
      const match = targetUrl.match(/([0-9]{5,})/);
      if (match) {
        setEmbedUrl(`https://embed.redtube.com/?id=${match[1]}`);
        return;
      }
    }

    // 3. Pornhub
    if (targetUrl.includes('pornhub.com')) {
      const match = targetUrl.match(/viewkey=([a-zA-Z0-9]+)/);
      if (match) {
        setEmbedUrl(`https://www.pornhub.com/embed/${match[1]}`);
        return;
      }
    }

    // 4. XVideos
    if (targetUrl.includes('xvideos.com')) {
      const match = targetUrl.match(/video\.([a-zA-Z0-9]+)/) || targetUrl.match(/video([0-9]+)/);
      if (match) {
        setEmbedUrl(`https://www.xvideos.com/embedframe/${match[1]}`);
        return;
      }
    }

    // 5. xHamster
    if (targetUrl.includes('xhamster.com')) {
      const match = targetUrl.match(/-([a-zA-Z0-9]+)(?:[/?#]|$)/) || targetUrl.match(/([a-zA-Z0-9]+)$/);
      if (match) {
        setEmbedUrl(`https://xhamster.com/embed/${match[1]}`);
        return;
      }
    }

    // Fallback: usar targetUrl
    setEmbedUrl(targetUrl);
  }, [isOpen, targetUrl]);

  if (!isOpen || !item) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-2xl animate-fadeIn">
      <div 
        className="w-full max-w-4xl max-h-[92vh] rounded-3xl bg-zinc-950 border border-rose-500/30 shadow-2xl shadow-rose-950/40 overflow-hidden flex flex-col relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Glow ambient background */}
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
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                {item.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* BOTÓN DE PÁNICO DE EMERGENCIA */}
            <button
              type="button"
              onClick={onTriggerPanic}
              className="px-3 py-1.5 rounded-xl bg-rose-600/30 hover:bg-rose-600/50 text-rose-200 border border-rose-500/50 text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm"
              title="Tecla rápida: Presiona 'Esc' o 'P' para ocultar y cambiar a noticias de inmediato"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
              <span className="hidden sm:inline">Pánico (Esc)</span>
            </button>

            {/* Botón ❤️ Me gusta */}
            <button
              type="button"
              onClick={() => onToggleSave && onToggleSave(item)}
              className={`p-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                isSaved 
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/50' 
                  : 'bg-zinc-900 text-zinc-400 hover:text-rose-300 border-white/10'
              }`}
              title={isSaved ? "Quitar de tus guardados" : "Guardar en tu colección"}
            >
              <Heart className={`w-4 h-4 ${isSaved ? 'fill-rose-500 text-rose-500' : ''}`} />
            </button>

            {/* Enlace original */}
            <a
              href={targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/10 transition-colors"
              title="Abrir en pestaña externa"
            >
              <ExternalLink className="w-4 h-4" />
            </a>

            {/* Cerrar modal */}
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
          {embedUrl && !iframeError ? (
            <iframe
              src={embedUrl}
              title={item.title}
              frameBorder="0"
              allowFullScreen
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              sandbox="allow-same-origin allow-scripts allow-popups-to-escape-sandbox allow-forms allow-presentation"
              className="w-full h-full border-0"
              onError={() => setIframeError(true)}
            />
          ) : (
            <div className="p-8 text-center space-y-3 text-zinc-400">
              <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
              <p className="text-sm font-semibold text-zinc-200">
                Esta plataforma solicita reproducción en pestaña directa para mayor calidad.
              </p>
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-lg transition-all"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>Reproducir en {item.source_name || 'Portal Oficial'}</span>
              </a>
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

