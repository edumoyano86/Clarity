'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  ExternalLink,
  Calendar,
  Eye,
  EyeOff,
  ShieldAlert,
  Cpu,
  Bike,
  FlaskConical,
  Layers,
  Flame,
  Heart,
  TrendingUp,
  Globe,
  BookOpen,
  Play,
  FileEdit,
  ChefHat,
  Trophy,
  Newspaper,
  Tag,
  ShoppingBag,
  Sparkles,
  UserPlus,
  Check,
  Folder,
  ThumbsUp,
  ThumbsDown,
  VolumeX,
  CheckCircle2,
  Clock,
  type LucideIcon,
} from 'lucide-react';
import type { FeedItem, TasteFeedbackAction } from '@/lib/sentinel/types';
import { getVaultPlaybackMode } from '@/lib/sentinel/vaultParsers';

interface CategoryStyle {
  badge: string;
  dot: string;
  icon: LucideIcon;
  cta: string;
}

const CATEGORY_STYLES: Record<string, CategoryStyle> = {
  Noticias: {
    badge: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
    dot: 'bg-cyan-400',
    icon: Newspaper,
    cta: 'Leer noticia',
  },
  Deportes: {
    badge: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    dot: 'bg-emerald-400',
    icon: Trophy,
    cta: 'Ver reporte',
  },
  'Ciclismo MTB': {
    badge: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    dot: 'bg-emerald-400',
    icon: Bike,
    cta: 'Leer noticia',
  },
  Tecnología: {
    badge: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
    dot: 'bg-cyan-400',
    icon: Cpu,
    cta: 'Leer artículo',
  },
  Finanzas: {
    badge: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
    dot: 'bg-blue-400',
    icon: TrendingUp,
    cta: 'Ver análisis',
  },
  Economía: {
    badge: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30',
    dot: 'bg-indigo-400',
    icon: Globe,
    cta: 'Leer reporte',
  },
  'Laboratorio (Pastelería)': {
    badge: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
    dot: 'bg-amber-400',
    icon: FlaskConical,
    cta: 'Cocinar receta',
  },
  'Bóveda Oscura': {
    badge: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
    dot: 'bg-rose-400',
    icon: ShieldAlert,
    cta: 'Reproducir video',
  },
  default: {
    badge: 'bg-zinc-800 text-zinc-300 border-zinc-700',
    dot: 'bg-zinc-400',
    icon: Layers,
    cta: 'Abrir enlace',
  },
};

function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    const diffSecs = Math.floor((Date.now() - date.getTime()) / 1000);
    if (!Number.isFinite(diffSecs) || diffSecs < 60) return 'hace un momento';
    const diffMins = Math.floor(diffSecs / 60);
    if (diffMins < 60) return `hace ${diffMins}m`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `hace ${diffHours}h`;
    const diffDays = Math.floor(diffHours / 24);
    return `hace ${diffDays}d`;
  } catch {
    return 'reciente';
  }
}

export interface FeedCardProps {
  item: FeedItem;
  privacyBlur?: boolean;
  isFeatured?: boolean;
  isSaved?: boolean;
  isFollowingSource?: boolean;
  onToggleSave?: (item: FeedItem) => void;
  onToggleFollowSource?: (item: FeedItem) => void;
  onOpenReader?: (item: FeedItem) => void;
  onOpenVideo?: (item: FeedItem) => void;
  onEditNotes?: (item: FeedItem) => void;
  onSendToWishlist?: (item: FeedItem) => void;
  onTasteFeedback?: (item: FeedItem, action: TasteFeedbackAction) => void;
  onMuteSource?: (item: FeedItem) => void;
  onToggleReadStatus?: (item: FeedItem) => void;
}

export function FeedCard({
  item,
  privacyBlur = false,
  isFeatured = false,
  isSaved = false,
  isFollowingSource = false,
  onToggleSave,
  onToggleFollowSource,
  onOpenReader,
  onOpenVideo,
  onEditNotes,
  onSendToWishlist,
  onTasteFeedback,
  onMuteSource,
  onToggleReadStatus,
}: FeedCardProps) {
  const [revealed, setRevealed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFallback, setImgFallback] = useState<string | null>(null);
  const [swipeHint, setSwipeHint] = useState<string | null>(null);
  const touchStartRef = React.useRef<{ x: number; y: number } | null>(null);

  const displayCategory = item.sub_category || item.category || 'default';
  const styleConfig =
    CATEGORY_STYLES[displayCategory] || CATEGORY_STYLES[item.category] || CATEGORY_STYLES.default;
  const CategoryIcon = styleConfig.icon;
  const isVault = item.category === 'Bóveda Oscura';
  const vaultPlaybackMode = isVault ? getVaultPlaybackMode(item) : null;
  const isRecipe = item.category === 'Laboratorio (Pastelería)';
  const isDeal = item.category === 'Cazador de Precios' || Boolean(item.price);
  const shouldBlur = isVault && privacyBlur && !revealed;
  const imageSrc =
    item.image_url ||
    'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80';
  const targetUrl = item.url || item.url_origen || '#';

  const aspectClass = isFeatured
    ? 'aspect-[16/10] sm:aspect-[16/9]'
    : item.aspect === 'tall'
      ? 'aspect-[3/4]'
      : item.aspect === 'square'
        ? 'aspect-square'
        : isVault
          ? 'aspect-[16/10]'
          : 'aspect-[16/9]';

  const handleCardClick = (e: React.MouseEvent<HTMLElement>) => {
    if (isDeal) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (isVault && onOpenVideo) {
      e.preventDefault();
      onOpenVideo(item);
    } else if (onOpenReader) {
      e.preventDefault();
      onOpenReader(item);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;

    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 75 || Math.abs(dx) <= Math.abs(dy) * 1.6) return;

    if (dx > 0 && onToggleSave) {
      onToggleSave(item);
      setSwipeHint(isSaved ? 'Quitado' : 'Guardado');
      setTimeout(() => setSwipeHint(null), 1500);
    } else if (dx < 0 && !isSaved && onTasteFeedback) {
      onTasteFeedback(item, 'less');
      setSwipeHint('Menos de esto');
      setTimeout(() => setSwipeHint(null), 1500);
    }
  };

  return (
    <article
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`group rounded-3xl bg-zinc-900/60 backdrop-blur-md transition-all duration-300 hover:shadow-2xl hover:shadow-black/70 overflow-hidden flex flex-col justify-between relative h-full ${
        isFeatured
          ? 'border border-cyan-500/30 hover:border-cyan-400/60 bg-gradient-to-br from-zinc-900/90 via-zinc-900/70 to-zinc-950/90'
          : 'border border-white/5 hover:border-zinc-600/50'
      }`}
    >
      {swipeHint && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-zinc-950/95 border border-white/20 text-[11px] font-semibold text-white shadow-lg">
          {swipeHint}
        </div>
      )}
      {/* Media Header Container */}
      <div
        onClick={handleCardClick}
        className="relative w-full overflow-hidden bg-zinc-950/80 cursor-pointer"
        title={
          isVault
            ? 'Click para reproducir in-app'
            : isRecipe
              ? 'Click para ver receta limpia e ingredientes'
              : 'Click para leer artículo'
        }
      >
        <div className={`w-full overflow-hidden relative ${aspectClass}`}>
          {!imgLoaded && <div className="absolute inset-0 bg-zinc-800/40 animate-pulse" />}

          <Image
            src={imgFallback || imageSrc}
            alt=""
            fill
            unoptimized
            sizes="(max-width: 768px) 100vw, 50vw"
            referrerPolicy="no-referrer"
            onLoad={() => setImgLoaded(true)}
            onError={() => {
              setImgLoaded(true);
              const fallback = isRecipe
                ? 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=1200&q=80'
                : isVault
                  ? 'https://images.unsplash.com/photo-1508739773434-c26b3d09e071?auto=format&fit=crop&w=1200&q=80'
                  : 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80';
              if (imgFallback !== fallback) {
                setImgFallback(fallback);
              }
            }}
            className={`object-cover transition-all duration-500 group-hover:scale-105 ${
              shouldBlur ? 'blur-2xl brightness-50 scale-110' : 'blur-0 brightness-100'
            }`}
          />

          <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/80 via-transparent to-transparent opacity-70 group-hover:opacity-40 transition-opacity pointer-events-none" />

          {/* Header Superior */}
          <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
            <div className="flex items-center gap-1.5 shrink-0 pointer-events-auto">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border backdrop-blur-md shadow-sm ${styleConfig.badge}`}
              >
                <CategoryIcon className="w-3 h-3" />
                {displayCategory}
              </span>

              {item.badge && !item.badge.includes('⏱️') && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide bg-zinc-950/90 text-amber-300 border border-amber-500/40 backdrop-blur-md shadow-sm">
                  {item.badge}
                </span>
              )}

              {isFeatured && !item.badge && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-gradient-to-r from-amber-500/20 to-orange-500/20 text-amber-300 border border-amber-500/40 backdrop-blur-md shadow-sm">
                  <Flame className="w-3.5 h-3.5 text-amber-400" />
                  Destacado
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 pointer-events-auto">
              {isVault && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setRevealed(!revealed);
                  }}
                  title={revealed ? 'Ocultar / Desenfocar imagen sensible' : 'Revelar / Ver imagen directa'}
                  className={`px-2.5 py-1.5 rounded-xl border backdrop-blur-md transition-all flex items-center gap-1 text-[11px] font-semibold ${
                    revealed
                      ? 'bg-rose-500/30 text-rose-200 border-rose-400/60 shadow-sm'
                      : 'bg-zinc-950/90 text-zinc-300 hover:text-white border-white/15 hover:border-rose-400/50'
                  }`}
                >
                  {revealed ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5 text-rose-300" />
                      <span className="hidden sm:inline">Ocultar</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5 text-rose-400" />
                      <span className="hidden sm:inline">Ver imagen</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (onToggleSave) onToggleSave(item);
                }}
                title={isSaved ? 'Quitar de tus guardados' : 'Guardar en tu colección personal'}
                className={`px-3 py-1.5 rounded-xl border backdrop-blur-md text-xs font-bold flex items-center gap-1.5 shadow-lg transition-all ${
                  isSaved
                    ? 'bg-rose-500/25 text-rose-300 border-rose-400/60 shadow-rose-500/20'
                    : 'bg-zinc-950/90 hover:bg-rose-500/20 text-zinc-200 hover:text-rose-300 border-white/15 hover:border-rose-400/50'
                }`}
              >
                <Heart
                  className={`w-3.5 h-3.5 transition-transform ${
                    isSaved ? 'fill-rose-500 text-rose-500 scale-110' : 'text-zinc-400'
                  }`}
                />
                <span className="hidden sm:inline">{isSaved ? 'Te gusta' : 'Me gusta'}</span>
              </button>
            </div>
          </div>

          {/* Barra Inferior del Thumbnail */}
          <div className="absolute bottom-2.5 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
            {isVault && vaultPlaybackMode ? (
              <div className="flex items-center gap-1.5 pointer-events-auto">
                {item.badge && item.badge.includes('⏱️') && (
                  <span className="text-[11px] font-mono font-bold tracking-wider text-amber-300 bg-black/90 border border-amber-500/40 px-2.5 py-0.5 rounded-md backdrop-blur-md shadow-md flex items-center gap-1">
                    {item.badge}
                  </span>
                )}
                <span
                  className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border backdrop-blur-md shadow-md ${
                    vaultPlaybackMode === 'in_app'
                      ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500/40'
                      : 'bg-amber-950/90 text-amber-300 border-amber-500/40'
                  }`}
                  title={
                    vaultPlaybackMode === 'in_app'
                      ? 'Reproducible dentro del reproductor modal de Sentinel'
                      : 'Este portal bloquea embeds; abrirá en portal oficial o fallback'
                  }
                >
                  {vaultPlaybackMode === 'in_app' ? '▶ In-App' : '↗ Portal oficial'}
                </span>
              </div>
            ) : item.price ? (
              <span className="text-xs font-mono font-bold tracking-wider text-emerald-300 bg-black/90 border border-emerald-500/40 px-2.5 py-0.5 rounded-md backdrop-blur-md shadow-md flex items-center gap-1 pointer-events-auto">
                <Tag className="w-3 h-3 text-emerald-400" />
                <span>{item.price}</span>
              </span>
            ) : (
              <div />
            )}

            {item.source_name && (
              <div className="flex items-center gap-1 pointer-events-auto">
                <span className="text-[10px] font-mono tracking-wider uppercase text-zinc-300 bg-zinc-950/90 border border-white/10 px-2.5 py-0.5 rounded-md backdrop-blur-sm">
                  {item.source_name}
                </span>
                {onToggleFollowSource && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onToggleFollowSource(item);
                    }}
                    title={
                      isFollowingSource
                        ? `Dejar de seguir a ${item.source_name}`
                        : `Seguir canal / fuente: ${item.source_name}`
                    }
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border backdrop-blur-sm transition-all flex items-center gap-1 ${
                      isFollowingSource
                        ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/50'
                        : 'bg-zinc-950/90 text-zinc-300 hover:text-cyan-300 border-white/15 hover:border-cyan-400/50'
                    }`}
                  >
                    {isFollowingSource ? (
                      <>
                        <Check className="w-2.5 h-2.5" />
                        <span>Siguiendo</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-2.5 h-2.5" />
                        <span>Seguir</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Card Body */}
      <div className={`${isFeatured ? 'p-5 sm:p-6' : 'p-4'} flex flex-col flex-1 justify-between gap-3`}>
        <div>
          <div onClick={handleCardClick} className="cursor-pointer group/title block" title={item.title}>
            <h3
              title={item.title}
              className={`${
                isFeatured
                  ? 'text-lg sm:text-xl md:text-2xl font-bold leading-tight text-white group-hover/title:text-cyan-300'
                  : 'text-sm sm:text-base font-semibold text-zinc-100 group-hover/title:text-cyan-400 leading-snug'
              } transition-colors`}
            >
              {item.title}
            </h3>
          </div>

          {item.description && (
            <p className="text-xs text-zinc-400 mt-2 line-clamp-2 leading-relaxed">{item.description}</p>
          )}

          {!isSaved && item._affinityScore && item._affinityScore >= 8 && item._affinityReasons?.[0] && (
            <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-fuchsia-500/10 border border-fuchsia-500/30 text-[10px] font-medium text-fuchsia-300">
              <Sparkles className="w-3 h-3 text-fuchsia-400 shrink-0" />
              <span>{item._affinityReasons[0]}</span>
            </div>
          )}

          {isSaved && item.folder && item.folder !== 'General' && (
            <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-[10px] font-medium text-cyan-300 ml-1">
              <Folder className="w-3 h-3 text-cyan-400 shrink-0" />
              <span>{item.folder}</span>
            </div>
          )}

          {item.notes && (
            <div className="mt-2.5 p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2">
              <FileEdit className="w-3.5 h-3.5 text-amber-400 mt-0.5 shrink-0" />
              <div className="flex-1">
                <span className="text-[10px] uppercase font-mono text-amber-400/80 block">Tu Nota:</span>
                <p className="italic">{item.notes}</p>
              </div>
            </div>
          )}
        </div>

        {item.tags && item.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {item.tags.slice(0, 4).map((tag, idx) => (
              <span
                key={idx}
                className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-zinc-800/70 text-zinc-400 border border-zinc-700/40 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}

        <div className="pt-3 border-t border-white/5 flex items-center justify-between text-xs text-zinc-400 gap-2">
          <div className="flex items-center gap-1 font-mono text-[11px] text-zinc-500">
            <Calendar className="w-3 h-3 text-zinc-600" />
            <span>{formatRelativeTime(item.created_at)}</span>
          </div>

          <div className="flex items-center gap-2">
            {isDeal && onSendToWishlist && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSendToWishlist(item);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 transition-all"
                title="Enviar producto a tu Lista de Deseos de Clarity"
              >
                <Sparkles className="w-3 h-3" />
                <span>+ Deseos</span>
              </button>
            )}

            {isSaved && onToggleReadStatus && !isVault && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleReadStatus(item);
                }}
                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg border transition-colors ${
                  item.readStatus === 'read'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border-white/10'
                }`}
                title="Marcar como Leído o Pendiente"
              >
                {item.readStatus === 'read' ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Leído</span>
                  </>
                ) : (
                  <>
                    <Clock className="w-3 h-3" />
                    <span>Pendiente</span>
                  </>
                )}
              </button>
            )}

            {isSaved && onEditNotes && (
              <button
                type="button"
                onClick={() => onEditNotes(item)}
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-amber-300 transition-colors"
                title="Añadir o editar nota personal"
              >
                <FileEdit className="w-3.5 h-3.5" />
              </button>
            )}

            {!isSaved && onTasteFeedback && (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTasteFeedback(item, 'more');
                  }}
                  className="p-1.5 rounded-lg bg-zinc-800/70 hover:bg-emerald-500/20 text-zinc-400 hover:text-emerald-300 transition-colors"
                  title="Más como esto (Para Ti)"
                >
                  <ThumbsUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTasteFeedback(item, 'less');
                  }}
                  className="p-1.5 rounded-lg bg-zinc-800/70 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 transition-colors"
                  title="Menos de esto (Para Ti)"
                >
                  <ThumbsDown className="w-3 h-3" />
                </button>
                {onMuteSource && item.source_name && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMuteSource(item);
                    }}
                    className="p-1.5 rounded-lg bg-zinc-800/70 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 transition-colors"
                    title={`Silenciar fuente "${item.source_name}"`}
                  >
                    <VolumeX className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleCardClick}
              title={
                isVault
                  ? 'Ver video in-app'
                  : isRecipe
                    ? 'Abrir receta limpia y adaptar moldes o raciones'
                    : isDeal
                      ? 'Ver producto y comprar oferta en la tienda'
                      : 'Leer noticia completa sin salir de la página'
              }
              className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border transition-all ${
                isVault
                  ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-500/40'
                  : isRecipe
                    ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                    : isDeal
                      ? 'bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border-purple-500/40'
                      : 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border-cyan-500/40'
              }`}
            >
              {isVault ? (
                <>
                  <Play className="w-3 h-3 fill-rose-300" />
                  <span>Ver in-app</span>
                </>
              ) : isRecipe ? (
                <>
                  <ChefHat className="w-3.5 h-3.5 text-amber-400" />
                  <span>Cocinar & Adaptar</span>
                </>
              ) : isDeal ? (
                <>
                  <ShoppingBag className="w-3.5 h-3.5 text-purple-400" />
                  <span>Ver Oferta</span>
                </>
              ) : (
                <>
                  <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Leer completo</span>
                </>
              )}
            </button>

            <a
              href={targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 rounded-lg bg-zinc-800/60 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors"
              title="Abrir web externa original"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}
