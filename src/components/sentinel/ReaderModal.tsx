'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import {
  X,
  ExternalLink,
  Heart,
  Clock,
  Users,
  Sparkles,
  Check,
  Copy,
  ChefHat,
  BookOpen,
  Scale,
  Layers,
  CheckCircle2,
  Plus,
  Minus,
  RotateCcw,
  Sliders,
  Languages,
  FileText,
  Loader2,
  Wand2,
  ShoppingCart,
} from 'lucide-react';
import {
  extractArticleDetails,
  type ExtractedArticleDetails,
} from '@/lib/sentinel/articleExtractor';
import {
  PAN_PRESETS,
  calculatePanScaleFactor,
  scaleIngredientsList,
  calculatePanArea,
} from '@/lib/sentinel/recipeScaler';
import { fetchWithFirebaseAuth } from '@/lib/sentinel/authFetch';
import { estimateReadingTimeMinutes, looksLikeEnglishText } from '@/lib/sentinel/textUtils';
import type { FeedItem } from '@/lib/sentinel/types';
import {
  PastryAiAdapterPanel,
  PastryShoppingToClarityPanel,
  PastryStepsKitchenMode,
} from './PastryKitchenPanel';

export interface ReaderModalProps {
  item: FeedItem | null;
  isOpen: boolean;
  onClose: () => void;
  isSaved: boolean;
  savedNotes?: string;
  onToggleSave?: (item: FeedItem) => void;
  onSaveBakingNotes?: (item: FeedItem, notes: string) => Promise<void>;
  onReadingSignal?: (item: FeedItem, dwellMs: number) => void;
}

export function ReaderModal({
  item,
  isOpen,
  onClose,
  isSaved,
  savedNotes,
  onToggleSave,
  onSaveBakingNotes,
  onReadingSignal,
}: ReaderModalProps) {
  const [details, setDetails] = useState<ExtractedArticleDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'ingredients' | 'steps' | 'adapt' | 'shopping'>('ingredients');
  const [checkedIngredients, setCheckedIngredients] = useState<Record<number, boolean>>({});
  const [adaptedIngredientsOverride, setAdaptedIngredientsOverride] = useState<string[] | null>(null);
  const [copiedToast, setCopiedToast] = useState(false);
  const openedAtRef = React.useRef<number>(0);
  const onReadingSignalRef = React.useRef(onReadingSignal);
  useEffect(() => {
    onReadingSignalRef.current = onReadingSignal;
  }, [onReadingSignal]);

  const [isScalerOpen, setIsScalerOpen] = useState(true);
  const [scalerMode, setScalerMode] = useState<'mold' | 'servings' | 'quick'>('mold');
  const [originPanId, setOriginPanId] = useState('round-20');
  const [destPanId, setDestPanId] = useState('round-24');
  const [baseServings, setBaseServings] = useState(4);
  const [targetServings, setTargetServings] = useState(4);
  const [quickMultiplier, setQuickMultiplier] = useState(1.0);
  const [activeFactorType, setActiveFactorType] = useState<'none' | 'mold' | 'servings' | 'quick'>('none');

  // Reader AI state (summary & translation for articles)
  const [summaryData, setSummaryData] = useState<{
    headline: string;
    bullets: string[];
    takeaway: string;
    aiGenerated: boolean;
  } | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [translatedData, setTranslatedData] = useState<{
    translatedTitle: string;
    translatedParagraphs: string[];
  } | null>(null);
  const [translating, setTranslating] = useState(false);
  const [showTranslation, setShowTranslation] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  const isRecipe = item?.category === 'Laboratorio (Pastelería)';
  const targetUrl = item?.url || item?.url_origen;

  useEffect(() => {
    if (!isOpen || !targetUrl) {
      setDetails(null);
      setIsScalerOpen(false);
      setActiveFactorType('none');
      setAdaptedIngredientsOverride(null);
      setSummaryData(null);
      setTranslatedData(null);
      setShowTranslation(false);
      setAiNotice(null);
      return;
    }

    let isMounted = true;
    openedAtRef.current = Date.now();
    setLoading(true);
    setActiveTab('ingredients');
    setCheckedIngredients({});
    setAdaptedIngredientsOverride(null);
    setIsScalerOpen(Boolean(isRecipe));
    setActiveFactorType('none');
    setSummaryData(null);
    setTranslatedData(null);
    setShowTranslation(false);
    setAiNotice(null);

    extractArticleDetails(targetUrl)
      .then((data: ExtractedArticleDetails | null) => {
        if (isMounted) {
          setDetails(data);
          const detectedServings = data?.baseServings || 4;
          setBaseServings(detectedServings);
          setTargetServings(detectedServings);
          setLoading(false);
        }
      })
      .catch(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
      if (item && openedAtRef.current > 0) {
        const dwellMs = Date.now() - openedAtRef.current;
        openedAtRef.current = 0;
        onReadingSignalRef.current?.(item, dwellMs);
      }
    };
  }, [isOpen, targetUrl, isRecipe, item]);

  const activeFactor = useMemo(() => {
    if (activeFactorType === 'mold') {
      const orig = PAN_PRESETS.find((p) => p.id === originPanId);
      const dest = PAN_PRESETS.find((p) => p.id === destPanId);
      return calculatePanScaleFactor(orig, dest);
    }
    if (activeFactorType === 'servings') {
      if (!baseServings || baseServings <= 0) return 1.0;
      return Math.round((targetServings / baseServings) * 100) / 100;
    }
    if (activeFactorType === 'quick') {
      return quickMultiplier;
    }
    return 1.0;
  }, [activeFactorType, originPanId, destPanId, baseServings, targetServings, quickMultiplier]);

  const baseDisplayIngredients = useMemo(() => {
    if (!details?.ingredients || details.ingredients.length === 0) return [];
    if (activeFactor === 1.0) return details.ingredients;
    return scaleIngredientsList(details.ingredients, activeFactor);
  }, [details?.ingredients, activeFactor]);

  const displayIngredients = adaptedIngredientsOverride || baseDisplayIngredients;

  const articleParagraphs = useMemo(() => {
    const extracted = details?.steps && details.steps.length > 0 ? details.steps : [];
    const rssFallback =
      item?.content_paragraphs && item.content_paragraphs.length > 0
        ? item.content_paragraphs
        : [];
    if (extracted.length >= rssFallback.length && extracted.length > 0) {
      return { list: extracted, fromRssFallback: false };
    }
    if (rssFallback.length > 0) {
      return { list: rssFallback, fromRssFallback: true };
    }
    if (details?.description && details.description.length > (item?.description?.length ?? 0)) {
      return { list: [details.description], fromRssFallback: false };
    }
    return { list: extracted, fromRssFallback: false };
  }, [details?.steps, details?.description, item?.content_paragraphs, item?.description]);

  const readingMinutes = useMemo(() => {
    return estimateReadingTimeMinutes([
      item?.title || '',
      item?.description || '',
      ...articleParagraphs.list,
    ]);
  }, [item?.title, item?.description, articleParagraphs.list]);

  const isLikelyEnglish = useMemo(() => {
    const sample = `${item?.title || ''} ${item?.description || ''} ${articleParagraphs.list.slice(0, 2).join(' ')}`;
    return looksLikeEnglishText(sample);
  }, [item?.title, item?.description, articleParagraphs.list]);

  if (!isOpen || !item) return null;

  const handleSummarizeArticle = async () => {
    if (summaryData) {
      setSummaryData(null);
      return;
    }
    setSummarizing(true);
    setAiNotice(null);
    try {
      const paras =
        articleParagraphs.list.length > 0
          ? articleParagraphs.list
          : item.description
            ? [item.description]
            : [];
      const res = await fetchWithFirebaseAuth('/api/sentinel/reader-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'summarize',
          title: item.title,
          paragraphs: paras,
          url: targetUrl || '',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'No se pudo generar el resumen.');
      }
      setSummaryData(json);
    } catch (err) {
      setAiNotice(err instanceof Error ? err.message : 'No se pudo resumir el artículo.');
    } finally {
      setSummarizing(false);
    }
  };

  const handleTranslateArticle = async () => {
    if (translatedData) {
      setShowTranslation((prev) => !prev);
      return;
    }
    setTranslating(true);
    setAiNotice(null);
    try {
      const paras =
        articleParagraphs.list.length > 0
          ? articleParagraphs.list
          : item.description
            ? [item.description]
            : [];
      const res = await fetchWithFirebaseAuth('/api/sentinel/reader-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'translate',
          title: item.title,
          paragraphs: paras,
          url: targetUrl || '',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.translatedTitle) {
        throw new Error(json?.error || 'No se pudo traducir el artículo.');
      }
      setTranslatedData({
        translatedTitle: json.translatedTitle,
        translatedParagraphs: json.translatedParagraphs || [],
      });
      setShowTranslation(true);
    } catch (err) {
      setAiNotice(err instanceof Error ? err.message : 'No se pudo traducir el artículo.');
    } finally {
      setTranslating(false);
    }
  };

  const toggleIngredientCheck = (idx: number) => {
    setCheckedIngredients((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const handleResetScaling = () => {
    setActiveFactorType('none');
    setTargetServings(baseServings);
    setQuickMultiplier(1.0);
    setOriginPanId('round-20');
    setDestPanId('round-24');
  };

  const handleApplyMold = () => {
    setActiveFactorType('mold');
  };

  const handleApplyServings = (val: number) => {
    const nextVal = Math.max(1, Math.min(24, val));
    setTargetServings(nextVal);
    setActiveFactorType('servings');
  };

  const handleApplyQuick = (mult: number) => {
    setQuickMultiplier(mult);
    setActiveFactorType(mult === 1.0 ? 'none' : 'quick');
  };

  const handleCopyShoppingList = () => {
    const list =
      displayIngredients && displayIngredients.length > 0
        ? displayIngredients
        : details?.ingredients || (item.description ? [item.description] : ['Ingredientes de ' + item.title]);

    let scaleNote = '';
    if (activeFactor !== 1.0) {
      if (activeFactorType === 'mold') {
        const dest = PAN_PRESETS.find((p) => p.id === destPanId);
        scaleNote = `\n📐 Adaptada para ${dest?.label || 'molde modificado'} (Factor x${activeFactor})`;
      } else if (activeFactorType === 'servings') {
        scaleNote = `\n👥 Adaptada para ${targetServings} porciones (Factor x${activeFactor})`;
      } else {
        scaleNote = `\n⚡ Adaptada x${activeFactor}`;
      }
    }

    const formatted =
      `🛒 LISTA DE COMPRAS (Sentinel)\nReceta: ${item.title}${scaleNote}\n\n` +
      list.map((i: string) => `• ${i}`).join('\n') +
      `\n\nFuente: ${targetUrl || ''}`;

    navigator.clipboard.writeText(formatted).then(() => {
      setCopiedToast(true);
      setTimeout(() => setCopiedToast(false), 2500);
    });
  };

  const origPanObj = PAN_PRESETS.find((p) => p.id === originPanId);
  const destPanObj = PAN_PRESETS.find((p) => p.id === destPanId);
  const origArea = Math.round(calculatePanArea(origPanObj));
  const destArea = Math.round(calculatePanArea(destPanObj));
  const moldDiffPercent = origArea > 0 ? Math.round(((destArea - origArea) / origArea) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-xl animate-fadeIn">
      <div
        className="w-full max-w-3xl max-h-[92vh] rounded-3xl bg-zinc-950 border border-white/10 shadow-2xl overflow-hidden flex flex-col relative"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute -top-32 -right-32 w-80 h-80 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -left-32 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Modal Header */}
        <div className="p-4 sm:p-6 border-b border-white/5 flex items-center justify-between gap-4 bg-zinc-900/60 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2.5 overflow-hidden flex-1 min-w-0">
            <span className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
              {isRecipe ? <ChefHat className="w-5 h-5" /> : <BookOpen className="w-5 h-5" />}
            </span>
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-mono text-amber-400 uppercase tracking-wider block">
                {isRecipe ? 'Modo Cocina // Lectura Limpia Sin Publicidad' : 'Modo Lectura In-App // Sin Distracciones'}
              </span>
              <h2 className="text-sm sm:text-base font-bold text-white line-clamp-1 leading-snug" title={item.title}>
                {item.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
              <span className="hidden sm:inline">{isSaved ? 'Guardado' : 'Me gusta'}</span>
            </button>

            <a
              href={targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/10 transition-colors"
              title="Abrir en la web original"
            >
              <ExternalLink className="w-4 h-4" />
            </a>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-zinc-900 text-zinc-400 hover:text-white border border-white/10 transition-colors"
              title="Cerrar (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {(details?.image || item.image_url) && (
            <div className="relative w-full h-44 sm:h-56 rounded-2xl overflow-hidden bg-zinc-900 border border-white/5">
              <Image
                src={details?.image || item.image_url}
                alt={item.title}
                fill
                unoptimized
                sizes="(max-width: 768px) 100vw, 768px"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/20 to-transparent" />

              <div className="absolute bottom-3 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono px-3 py-1 rounded-full bg-zinc-950/80 border border-white/10 text-zinc-300 backdrop-blur-md">
                  Fuente: {item.source_name || details?.source || 'Web'}
                </span>

                {isRecipe && details && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 backdrop-blur-md flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {details.time}
                    </span>
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-orange-500/20 text-orange-300 border border-orange-500/40 backdrop-blur-md flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {activeFactor !== 1.0 && activeFactorType === 'servings'
                        ? `${targetServings} porciones (adaptado)`
                        : details.servings}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {copiedToast && (
            <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-2 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>¡Lista de compras copiada! Lista para enviar por WhatsApp o guardar en notas.</span>
            </div>
          )}

          {isRecipe && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-900/80 border border-white/5">
                <button
                  type="button"
                  onClick={() => setActiveTab('ingredients')}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeTab === 'ingredients'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <ChefHat className="w-3.5 h-3.5" />
                  <span>Ingredientes ({displayIngredients.length || 'Lista'})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('steps')}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeTab === 'steps'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Cocina / Pasos ({articleParagraphs.list.length || 'Guía'})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('adapt')}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeTab === 'adapt'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Adaptar IA</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('shopping')}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeTab === 'shopping'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>Compras → Clarity</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsScalerOpen(!isScalerOpen)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm ${
                    isScalerOpen || activeFactor !== 1.0
                      ? 'bg-amber-500/25 text-amber-300 border-amber-500/50 ring-1 ring-amber-500/30'
                      : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-white/10'
                  }`}
                  title="Adaptar ingredientes por porciones o tamaño de molde"
                >
                  <Scale className="w-3.5 h-3.5 text-amber-400" />
                  <span>{activeFactor !== 1.0 ? `Escalado: x${activeFactor}` : 'Adaptar Molde / Raciones'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyShoppingList}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500/20 to-orange-500/20 hover:from-amber-500/30 hover:to-orange-500/30 text-amber-300 border border-amber-500/40 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Copiar para WhatsApp</span>
                  <span className="sm:hidden">Copiar</span>
                </button>
              </div>
            </div>
          )}

          {isRecipe && isScalerOpen && (
            <div className="p-4 sm:p-5 rounded-2xl bg-zinc-900/90 border border-amber-500/30 shadow-xl space-y-4 animate-fadeIn">
              <div className="flex items-center justify-between gap-2 border-b border-white/5 pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-400">
                    <Scale className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                      <span>Adaptador de Cantidades & Conversor de Moldes</span>
                      {activeFactor !== 1.0 && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-[10px] font-mono text-amber-300">
                          x{activeFactor} ({moldDiffPercent >= 0 ? `+${moldDiffPercent}%` : `${moldDiffPercent}%`})
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      Calcula exactamente los ingredientes según tu molde o cantidad de comensales.
                    </p>
                  </div>
                </div>

                {activeFactor !== 1.0 && (
                  <button
                    type="button"
                    onClick={handleResetScaling}
                    className="p-1.5 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-white/10 text-xs flex items-center gap-1.5 transition-colors"
                    title="Restablecer a receta original"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Restablecer</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setScalerMode('mold')}
                  className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                    scalerMode === 'mold'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-sm'
                      : 'bg-zinc-950/60 text-zinc-400 border-white/5 hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>📐 Por Molde de Horneo</span>
                </button>

                <button
                  type="button"
                  onClick={() => setScalerMode('servings')}
                  className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                    scalerMode === 'servings'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-sm'
                      : 'bg-zinc-950/60 text-zinc-400 border-white/5 hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>👥 Por Raciones</span>
                </button>

                <button
                  type="button"
                  onClick={() => setScalerMode('quick')}
                  className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                    scalerMode === 'quick'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-sm'
                      : 'bg-zinc-950/60 text-zinc-400 border-white/5 hover:text-white'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>⚡ Multiplicador Libre</span>
                </button>
              </div>

              {scalerMode === 'mold' && (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-mono text-zinc-400 block">
                        Molde original de la receta:
                      </label>
                      <select
                        value={originPanId}
                        onChange={(e) => {
                          setOriginPanId(e.target.value);
                          handleApplyMold();
                        }}
                        className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500/50"
                      >
                        {PAN_PRESETS.map((pan) => (
                          <option key={pan.id} value={pan.id}>
                            {pan.label}
                          </option>
                        ))}
                      </select>
                      <span className="text-[10px] font-mono text-zinc-500 block">
                        Superficie base: ~{origArea} cm²
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-mono text-amber-400 font-semibold block">
                        Tu molde en casa (Destino):
                      </label>
                      <select
                        value={destPanId}
                        onChange={(e) => {
                          setDestPanId(e.target.value);
                          handleApplyMold();
                        }}
                        className="w-full bg-zinc-950 border border-amber-500/40 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                      >
                        {PAN_PRESETS.map((pan) => (
                          <option key={pan.id} value={pan.id}>
                            {pan.label}
                          </option>
                        ))}
                      </select>
                      <span className="text-[10px] font-mono text-zinc-500 block">
                        Superficie base: ~{destArea} cm²
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-950/80 border border-white/5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-zinc-300">
                      <Sparkles className="w-4 h-4 text-amber-400" />
                      <span>
                        Factor calculado por geometría: <strong className="text-amber-400">x{activeFactor}</strong>
                      </span>
                      <span className="text-zinc-500">
                        ({moldDiffPercent >= 0 ? `+${moldDiffPercent}%` : `${moldDiffPercent}%`} de masa)
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleApplyMold}
                      className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-semibold transition-all"
                    >
                      {activeFactorType === 'mold' ? '✓ Molde Aplicado' : 'Aplicar este Molde'}
                    </button>
                  </div>
                </div>
              )}

              {scalerMode === 'servings' && (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-zinc-950/80 border border-white/5">
                    <div>
                      <span className="text-xs text-zinc-400 block font-mono">
                        Raciones originales de la receta: <strong className="text-white">{baseServings} porciones</strong>
                      </span>
                      <span className="text-xs text-zinc-500">
                        Ajusta la cantidad de comensales que deseas servir:
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleApplyServings(targetServings - 1)}
                        className="w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 flex items-center justify-center transition-colors text-base font-bold"
                      >
                        <Minus className="w-4 h-4" />
                      </button>

                      <div className="text-center min-w-[70px]">
                        <span className="text-lg font-bold text-amber-400 block leading-tight">{targetServings}</span>
                        <span className="text-[10px] font-mono text-zinc-400 uppercase">Porciones</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleApplyServings(targetServings + 1)}
                        className="w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 flex items-center justify-center transition-colors text-base font-bold"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
                    <span>
                      Factor aplicado: <strong className="text-amber-400">x{activeFactor}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleApplyServings(baseServings)}
                      className="text-zinc-500 hover:text-white underline text-[11px]"
                    >
                      Volver a {baseServings} porciones
                    </button>
                  </div>
                </div>
              )}

              {scalerMode === 'quick' && (
                <div className="space-y-2 pt-1">
                  <span className="text-[11px] font-mono text-zinc-400 block">
                    Elige un multiplicador rápido para doblar, triplicar o reducir la receta:
                  </span>
                  <div className="grid grid-cols-5 gap-2">
                    {[
                      { mult: 0.5, label: '½x (Mitad)' },
                      { mult: 1.0, label: '1x (Original)' },
                      { mult: 1.5, label: '1.5x' },
                      { mult: 2.0, label: '2x (Doble)' },
                      { mult: 3.0, label: '3x (Triple)' },
                    ].map((btn) => (
                      <button
                        key={btn.mult}
                        type="button"
                        onClick={() => handleApplyQuick(btn.mult)}
                        className={`py-2 px-1 rounded-xl text-xs font-semibold border transition-all text-center ${
                          activeFactorType === 'quick' && quickMultiplier === btn.mult
                            ? 'bg-amber-500/25 text-amber-300 border-amber-500/50 shadow-sm'
                            : 'bg-zinc-950/60 text-zinc-300 border-white/5 hover:bg-zinc-800'
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3">
              <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-mono text-zinc-400">Extrayendo receta limpia sin publicidad...</p>
            </div>
          ) : (
            <>
              {isRecipe && activeTab === 'ingredients' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span className="font-mono flex items-center gap-1.5">
                      <span>Toca un ingrediente para tacharlo:</span>
                      {activeFactor !== 1.0 && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-400 font-semibold border border-amber-500/30">
                          Cantidades adaptadas x{activeFactor}
                        </span>
                      )}
                    </span>
                    <span className="font-semibold text-amber-400">
                      {Object.values(checkedIngredients).filter(Boolean).length} de {displayIngredients.length} listos
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {displayIngredients.length > 0 ? (
                      displayIngredients.map((ing: string, idx: number) => {
                        const isChecked = Boolean(checkedIngredients[idx]);
                        return (
                          <div
                            key={idx}
                            onClick={() => toggleIngredientCheck(idx)}
                            className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center gap-3 ${
                              isChecked
                                ? 'bg-zinc-900/40 border-emerald-500/40 text-zinc-500 line-through'
                                : 'bg-zinc-900/80 hover:bg-zinc-800 border-white/5 text-zinc-200 hover:border-amber-500/30'
                            }`}
                          >
                            <div
                              className={`w-5 h-5 rounded-lg border flex items-center justify-center transition-colors shrink-0 ${
                                isChecked ? 'bg-emerald-500 border-emerald-400 text-zinc-950' : 'border-zinc-700 bg-zinc-950'
                              }`}
                            >
                              {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </div>
                            <span className="text-xs sm:text-sm font-medium leading-snug">{ing}</span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="col-span-2 p-6 rounded-2xl bg-zinc-900/60 border border-white/5 text-center text-xs text-zinc-400 space-y-2.5">
                        {details?.blockedReason && (
                          <p className="text-amber-300/90 font-medium">{details.blockedReason}</p>
                        )}
                        <p>{item.description || 'Ingredientes detallados en la fuente original.'}</p>
                        <a
                          href={targetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-amber-400 font-semibold hover:underline"
                        >
                          <span>Ver receta completa en {item.source_name}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {isRecipe && activeTab === 'steps' && (
                <PastryStepsKitchenMode
                  steps={articleParagraphs.list}
                  fallbackDescription={item.description}
                  sourceUrl={targetUrl}
                  sourceName={item.source_name}
                  blockedReason={details?.blockedReason}
                  fromRssFallback={articleParagraphs.fromRssFallback}
                />
              )}

              {isRecipe && activeTab === 'adapt' && (
                <PastryAiAdapterPanel
                  item={item}
                  ingredients={displayIngredients}
                  savedNotes={savedNotes ?? item.notes}
                  hasAdaptedOverride={Boolean(adaptedIngredientsOverride)}
                  onApplyAdaptedIngredients={(next) => {
                    setAdaptedIngredientsOverride(next);
                    setActiveTab('ingredients');
                  }}
                  onResetAdaptedIngredients={() => setAdaptedIngredientsOverride(null)}
                  onSaveBakingNotes={async (target, formattedNotes) => {
                    if (onSaveBakingNotes) {
                      await onSaveBakingNotes(target, formattedNotes);
                    }
                  }}
                />
              )}

              {isRecipe && activeTab === 'shopping' && (
                <PastryShoppingToClarityPanel
                  recipeTitle={item.title}
                  ingredients={displayIngredients}
                />
              )}

              {!isRecipe && (
                <div className="space-y-4">
                  <div className="space-y-2 pb-3 border-b border-white/5">
                    <h1 className="text-lg sm:text-2xl font-extrabold text-white leading-tight tracking-tight">
                      {showTranslation && translatedData?.translatedTitle
                        ? translatedData.translatedTitle
                        : item.title}
                    </h1>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono">
                        <span>
                          Fuente: <strong className="text-cyan-400">{item.source_name || details?.source || 'Web'}</strong>
                        </span>
                        {item.created_at && (
                          <span>
                            •{' '}
                            {new Date(item.created_at).toLocaleDateString('es-ES', {
                              day: 'numeric',
                              month: 'long',
                              year: 'numeric',
                            })}
                          </span>
                        )}
                        {readingMinutes > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-900 border border-white/10 text-[11px] text-zinc-300">
                            <Clock className="w-3 h-3 text-cyan-400" />
                            ~{readingMinutes} min de lectura
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSummarizeArticle}
                          disabled={summarizing}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                            summaryData
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                              : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-white/10'
                          }`}
                        >
                          {summarizing ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                          )}
                          <span>{summaryData ? 'Ocultar resumen' : 'Resumir en 3 claves'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleTranslateArticle}
                          disabled={translating}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                            showTranslation
                              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                              : isLikelyEnglish
                                ? 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border-cyan-500/40'
                                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-white/10'
                          }`}
                        >
                          {translating ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                          ) : (
                            <Languages className="w-3.5 h-3.5 text-cyan-400" />
                          )}
                          <span>
                            {translatedData
                              ? showTranslation
                                ? 'Ver original'
                                : 'Ver traducción'
                              : 'Traducir al español'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {aiNotice && (
                    <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                      {aiNotice}
                    </div>
                  )}

                  {summaryData && (
                    <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-500/10 via-zinc-900/90 to-zinc-950 border border-amber-500/30 space-y-2.5 animate-fadeIn">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-amber-300">
                        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider">
                          <FileText className="w-3.5 h-3.5" />
                          {summaryData.aiGenerated ? 'Resumen IA en 3 Claves' : 'Resumen Extractivo (3 Claves)'}
                        </span>
                      </div>
                      <ul className="space-y-1.5 text-xs sm:text-sm text-zinc-200 list-disc pl-5">
                        {summaryData.bullets.map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                      <p className="text-[11px] text-amber-200/80 border-t border-white/5 pt-2 italic">
                        {summaryData.takeaway}
                      </p>
                    </div>
                  )}

                  <div className="prose prose-invert max-w-none space-y-3 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    {details?.blockedReason && (
                      <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300">
                        {articleParagraphs.list.length > 0
                          ? `Vista previa del feed RSS · ${details.blockedReason}`
                          : details.blockedReason}
                      </div>
                    )}

                    {!showTranslation &&
                      item.description &&
                      !articleParagraphs.list.some((p) =>
                        p.trim().toLowerCase().startsWith(item.description!.trim().slice(0, 60).toLowerCase())
                      ) && (
                        <div className="p-4 rounded-2xl bg-zinc-900/80 border border-cyan-500/20 font-medium text-zinc-200">
                          {item.description}
                        </div>
                      )}

                    {showTranslation && translatedData && translatedData.translatedParagraphs.length > 0 ? (
                      translatedData.translatedParagraphs.map((para: string, i: number) => (
                        <p key={i} className="text-zinc-200 leading-relaxed">
                          {para}
                        </p>
                      ))
                    ) : articleParagraphs.list.length > 0 ? (
                      articleParagraphs.list.map((para: string, i: number) => (
                        <p key={i} className="text-zinc-300 leading-relaxed">
                          {para}
                        </p>
                      ))
                    ) : (
                      <p className="text-zinc-400 italic">
                        {details?.blockedReason
                          ? 'El medio original limita la lectura automática dentro de la ventana; puedes abrir el artículo directamente en su sitio oficial.'
                          : 'Puedes continuar leyendo la cobertura completa y análisis multimedia directamente en la fuente.'}
                      </p>
                    )}
                  </div>

                  <div className="pt-4 border-t border-white/5 flex items-center justify-between">
                    <span className="text-xs font-mono text-zinc-500">
                      Publicado por {item.source_name || details?.source}
                    </span>
                    <a
                      href={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-xs font-semibold flex items-center gap-2 transition-all"
                    >
                      <span>Leer artículo completo en la fuente</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
