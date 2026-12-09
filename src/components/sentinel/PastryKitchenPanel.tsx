'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { addDoc, collection, doc, runTransaction } from 'firebase/firestore';
import {
  BookmarkPlus,
  Check,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShoppingCart,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Timer,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import type { Categoria, WalletAccount } from '@/lib/definitions';
import { fetchWithFirebaseAuth } from '@/lib/sentinel/authFetch';
import {
  buildShoppingItemsFromIngredients,
  extractTimersFromSteps,
  formatTimerCountdown,
  parseBakingNotes,
  serializeBakingNotes,
  type BakingVersionEntry,
  type ShoppingListItem,
} from '@/lib/sentinel/pastryKitchen';
import type { FeedItem } from '@/lib/sentinel/types';

function playKitchenBell() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + idx * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.18 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.18);
      osc.stop(ctx.currentTime + idx * 0.18 + 0.46);
    });
  } catch {
    // Audio playback optional
  }
}

interface ActiveTimerState {
  id: string;
  label: string;
  remainingSec: number;
  running: boolean;
  finished: boolean;
}

export function PastryStepsKitchenMode({
  steps,
  fallbackDescription,
  sourceUrl,
  sourceName,
  blockedReason,
  fromRssFallback,
}: {
  steps: string[];
  fallbackDescription?: string;
  sourceUrl?: string;
  sourceName?: string;
  blockedReason?: string;
  fromRssFallback?: boolean;
}) {
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [timers, setTimers] = useState<ActiveTimerState[]>([]);
  const [customMinutes, setCustomMinutes] = useState('15');
  const [timerBanner, setTimerBanner] = useState<string | null>(null);
  const speakIndexRef = useRef(0);

  const detectedTimers = useMemo(() => extractTimersFromSteps(steps), [steps]);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    const anyRunning = timers.some((t) => t.running && t.remainingSec > 0);
    if (!anyRunning) return;
    const interval = window.setInterval(() => {
      setTimers((prev) =>
        prev.map((t) => {
          if (!t.running) return t;
          if (t.remainingSec <= 1) {
            playKitchenBell();
            setTimerBanner(`¡Timer finalizado: ${t.label}!`);
            return { ...t, remainingSec: 0, running: false, finished: true };
          }
          return { ...t, remainingSec: t.remainingSec - 1 };
        })
      );
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timers]);

  const speakStepAt = (idx: number, rate = speechRate) => {
    if (!ttsSupported || idx < 0 || idx >= steps.length) {
      setIsSpeaking(false);
      setIsPaused(false);
      return;
    }
    window.speechSynthesis.cancel();
    speakIndexRef.current = idx;
    setActiveStepIdx(idx);

    const utterance = new SpeechSynthesisUtterance(`Paso ${idx + 1}. ${steps[idx]}`);
    utterance.lang = 'es-AR';
    utterance.rate = rate;
    utterance.onend = () => {
      const next = speakIndexRef.current + 1;
      if (next < steps.length) {
        speakStepAt(next, rate);
      } else {
        setIsSpeaking(false);
        setIsPaused(false);
      }
    };
    utterance.onerror = () => {
      setIsSpeaking(false);
      setIsPaused(false);
    };

    setIsSpeaking(true);
    setIsPaused(false);
    window.speechSynthesis.speak(utterance);
  };

  const handleToggleTts = () => {
    if (!ttsSupported || steps.length === 0) return;
    if (isSpeaking && !isPaused) {
      window.speechSynthesis.pause();
      setIsPaused(true);
    } else if (isSpeaking && isPaused) {
      window.speechSynthesis.resume();
      setIsPaused(false);
    } else {
      speakStepAt(activeStepIdx);
    }
  };

  const handleStopTts = () => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
    setIsPaused(false);
  };

  const startTimer = (id: string, label: string, durationSec: number) => {
    setTimerBanner(null);
    setTimers((prev) => {
      const exists = prev.find((t) => t.id === id);
      if (exists) {
        return prev.map((t) =>
          t.id === id ? { ...t, remainingSec: durationSec, running: true, finished: false } : t
        );
      }
      return [...prev, { id, label, remainingSec: durationSec, running: true, finished: false }];
    });
  };

  if (steps.length === 0) {
    return (
      <div className="p-6 rounded-2xl bg-zinc-900/60 border border-white/5 text-center text-xs text-zinc-400 space-y-2.5">
        {blockedReason && <p className="text-amber-300/90 font-medium">{blockedReason}</p>}
        <p>{fallbackDescription || 'Instrucciones disponibles en la fuente original.'}</p>
        {sourceUrl && (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-amber-400 font-semibold hover:underline"
          >
            <span>Ver pasos detallados en {sourceName}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Hands-free TTS + Quick Timers Bar */}
      <div className="p-3.5 rounded-2xl bg-zinc-900/90 border border-amber-500/30 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
            <Volume2 className="w-4 h-4" />
            <span>Modo Cocina Manos Libres (TTS)</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {ttsSupported && (
              <>
                <button
                  type="button"
                  onClick={() => speakStepAt(Math.max(0, activeStepIdx - 1))}
                  className="p-1.5 rounded-lg bg-zinc-950 border border-white/10 text-zinc-300 hover:text-white"
                  title="Paso anterior"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleTts}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-semibold flex items-center gap-1.5"
                >
                  {isSpeaking && !isPaused ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pausar voz</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>{isPaused ? 'Reanudar' : `Leer Paso ${activeStepIdx + 1}`}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => speakStepAt(Math.min(steps.length - 1, activeStepIdx + 1))}
                  className="p-1.5 rounded-lg bg-zinc-950 border border-white/10 text-zinc-300 hover:text-white"
                  title="Paso siguiente"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
                {isSpeaking && (
                  <button
                    type="button"
                    onClick={handleStopTts}
                    className="p-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300"
                    title="Detener lectura"
                  >
                    <Square className="w-3.5 h-3.5" />
                  </button>
                )}
                <select
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="bg-zinc-950 border border-white/10 rounded-lg px-2 py-1 text-[11px] text-zinc-300"
                  title="Velocidad de lectura"
                >
                  <option value={0.85}>0.85x</option>
                  <option value={1}>1x</option>
                  <option value={1.2}>1.2x</option>
                </select>
              </>
            )}
          </div>
        </div>

        {/* Custom timer + active timers */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5 text-xs">
          <div className="flex items-center gap-1.5">
            <Timer className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-zinc-400">Timer rápido:</span>
            <input
              type="number"
              min={1}
              max={240}
              value={customMinutes}
              onChange={(e) => setCustomMinutes(e.target.value)}
              className="w-14 bg-zinc-950 border border-white/10 rounded-lg px-2 py-1 text-xs text-white"
            />
            <span className="text-zinc-400">min</span>
            <button
              type="button"
              onClick={() => {
                const mins = Math.max(1, Number(customMinutes) || 10);
                startTimer(`custom-${mins}`, `${mins} min (Horno)`, mins * 60);
              }}
              className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/35 font-semibold"
            >
              Iniciar
            </button>
          </div>

          {timers.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {timers.map((t) => (
                <div
                  key={t.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono text-[11px] ${
                    t.finished
                      ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/50 animate-pulse'
                      : 'bg-zinc-950 text-amber-300 border-amber-500/30'
                  }`}
                >
                  <span>
                    {t.label}: {formatTimerCountdown(t.remainingSec)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setTimers((prev) =>
                        prev.map((x) => (x.id === t.id ? { ...x, running: !x.running, finished: false } : x))
                      )
                    }
                    className="text-zinc-300 hover:text-white"
                  >
                    {t.running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimers((prev) => prev.filter((x) => x.id !== t.id))}
                    className="text-zinc-500 hover:text-rose-300"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {timerBanner && (
          <div className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold">
            {timerBanner}
          </div>
        )}
      </div>

      {fromRssFallback && (
        <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300 font-medium">
          Vista previa del feed RSS{blockedReason ? ` · ${blockedReason}` : ''}
        </div>
      )}

      {steps.map((step, idx) => {
        const stepTimer = detectedTimers.find((t) => t.stepIndex === idx);
        const isActive = idx === activeStepIdx;
        return (
          <div
            key={idx}
            onClick={() => setActiveStepIdx(idx)}
            className={`p-4 rounded-2xl border space-y-2 transition-all cursor-pointer ${
              isActive
                ? 'bg-amber-500/10 border-amber-500/40 shadow-sm'
                : 'bg-zinc-900/70 border-white/5 hover:border-amber-500/20'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-400">
                Paso {idx + 1}
              </span>
              {stepTimer && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    startTimer(
                      `step-${idx}`,
                      `Paso ${idx + 1} (${stepTimer.label})`,
                      stepTimer.durationSec
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 text-[11px] font-semibold flex items-center gap-1"
                >
                  <Timer className="w-3 h-3" />
                  <span>Timer {stepTimer.label}</span>
                </button>
              )}
            </div>
            <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">{step}</p>
          </div>
        );
      })}
    </div>
  );
}

export function PastryAiAdapterPanel({
  item,
  ingredients,
  savedNotes,
  hasAdaptedOverride,
  onApplyAdaptedIngredients,
  onResetAdaptedIngredients,
  onSaveBakingNotes,
}: {
  item: FeedItem;
  ingredients: string[];
  savedNotes?: string;
  hasAdaptedOverride: boolean;
  onApplyAdaptedIngredients: (next: string[]) => void;
  onResetAdaptedIngredients: () => void;
  onSaveBakingNotes: (item: FeedItem, formattedNotes: string) => Promise<void>;
}) {
  const [missingIngredient, setMissingIngredient] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [adaptationResult, setAdaptationResult] = useState<{
    title: string;
    summary: string;
    adaptedIngredients: string[];
    bakingTips: string[];
    aiGenerated: boolean;
  } | null>(null);

  const parsedInitial = useMemo(() => parseBakingNotes(savedNotes), [savedNotes]);
  const [versions, setVersions] = useState<BakingVersionEntry[]>(parsedInitial.versions);
  const [plainNotes, setPlainNotes] = useState(parsedInitial.plainNotes);
  const [versionTitle, setVersionTitle] = useState('');
  const [versionNote, setVersionNote] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    const p = parseBakingNotes(savedNotes);
    setVersions(p.versions);
    setPlainNotes(p.plainNotes);
  }, [savedNotes, item.url]);

  const runAdapt = async (
    mode: 'substitute' | 'dietary',
    dietaryProfile?: 'sin_tacc' | 'sin_lactosa' | 'vegano' | 'bajo_azucar',
    label?: string
  ) => {
    if (ingredients.length === 0) {
      setAiError('Esta receta no expuso ingredientes detallados para adaptar.');
      return;
    }
    setLoadingAi(true);
    setAiError(null);
    try {
      const res = await fetchWithFirebaseAuth('/api/sentinel/pastry-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          title: item.title,
          ingredients,
          missingIngredient: mode === 'substitute' ? missingIngredient.trim() : undefined,
          dietaryProfile,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Error adaptando receta.');
      setAdaptationResult({
        title: label || `Sustitución: ${missingIngredient}`,
        summary: json.summary,
        adaptedIngredients: json.adaptedIngredients || [],
        bakingTips: json.bakingTips || [],
        aiGenerated: Boolean(json.aiGenerated),
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'No se pudo adaptar la receta.');
    } finally {
      setLoadingAi(false);
    }
  };

  const handleSaveVersion = async () => {
    const title = versionTitle.trim() || adaptationResult?.title || 'Mi versión de horneado';
    const note =
      versionNote.trim() ||
      adaptationResult?.summary ||
      'Ajuste personal de horno/ingredientes.';
    if (!note) return;

    const entry: BakingVersionEntry = {
      id: `v-${Date.now()}`,
      createdAt: new Date().toISOString().slice(0, 10),
      title,
      note,
    };
    const nextVersions = [entry, ...versions];
    setVersions(nextVersions);
    setSavingNotes(true);
    try {
      await onSaveBakingNotes(item, serializeBakingNotes(plainNotes, nextVersions));
      setVersionTitle('');
      setVersionNote('');
      setSavedNotice('Versión guardada en tu colección de Sentinel.');
      setTimeout(() => setSavedNotice(null), 2800);
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Dietary Presets & Substitution */}
      <div className="p-4 rounded-2xl bg-zinc-900/90 border border-amber-500/30 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
            <Wand2 className="w-4 h-4" />
            <span>Adaptador Culinario IA (Sin TACC / Vegana / Reemplazos)</span>
          </div>
          {hasAdaptedOverride && (
            <button
              type="button"
              onClick={onResetAdaptedIngredients}
              className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restaurar originales</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'sin_tacc', label: 'Sin TACC' },
              { id: 'sin_lactosa', label: 'Sin lactosa' },
              { id: 'vegano', label: 'Vegana' },
              { id: 'bajo_azucar', label: 'Reducida en azúcar' },
            ] as const
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={loadingAi}
              onClick={() => void runAdapt('dietary', preset.id, preset.label)}
              className="px-3 py-1.5 rounded-xl bg-zinc-950 hover:bg-amber-500/20 text-zinc-200 hover:text-amber-300 border border-white/10 hover:border-amber-500/40 text-xs font-semibold transition-all disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            type="text"
            value={missingIngredient}
            onChange={(e) => setMissingIngredient(e.target.value)}
            placeholder="¿Te falta un ingrediente? Ej: manteca, crema, huevo, harina 0000"
            className="flex-1 bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500/50"
          />
          <button
            type="button"
            disabled={loadingAi || !missingIngredient.trim()}
            onClick={() => void runAdapt('substitute')}
            className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {loadingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Sustituir ingrediente</span>
          </button>
        </div>

        {aiError && <p className="text-xs text-rose-300">{aiError}</p>}

        {adaptationResult && (
          <div className="p-3.5 rounded-xl bg-zinc-950/90 border border-amber-500/30 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-amber-300">{adaptationResult.title}</span>
              <button
                type="button"
                onClick={() => onApplyAdaptedIngredients(adaptationResult.adaptedIngredients)}
                className="px-3 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-semibold"
              >
                Aplicar a Ingredientes y Compras
              </button>
            </div>
            <p className="text-zinc-300">{adaptationResult.summary}</p>
            <ul className="space-y-1 text-zinc-400 list-disc pl-4">
              {adaptationResult.bakingTips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Personal Versions & Baking Notes */}
      <div className="p-4 rounded-2xl bg-zinc-900/70 border border-white/10 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-white flex items-center gap-2">
            <BookmarkPlus className="w-4 h-4 text-cyan-400" />
            <span>Mis versiones y notas de horneado</span>
          </h4>
          {savedNotice && <span className="text-[11px] text-emerald-400">{savedNotice}</span>}
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={versionTitle}
            onChange={(e) => setVersionTitle(e.target.value)}
            placeholder="Nombre versión (ej: Molde 24cm 170°C)"
            className="bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
          />
          <input
            type="text"
            value={versionNote}
            onChange={(e) => setVersionNote(e.target.value)}
            placeholder="Nota (ej: Salió más húmeda con 38 min)"
            className="bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
          />
        </div>
        <button
          type="button"
          disabled={savingNotes || (!versionNote.trim() && !adaptationResult)}
          onClick={() => void handleSaveVersion()}
          className="px-3.5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
        >
          {savingNotes ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          <span>Guardar mi versión en Colección</span>
        </button>

        {versions.length > 0 && (
          <div className="space-y-2 pt-1">
            {versions.map((v) => (
              <div key={v.id} className="p-2.5 rounded-xl bg-zinc-950/70 border border-white/5 text-xs">
                <div className="flex items-center justify-between text-[11px] text-cyan-300 font-semibold">
                  <span>{v.title}</span>
                  <span className="text-zinc-500 font-mono">{v.createdAt}</span>
                </div>
                <p className="text-zinc-300 mt-1">{v.note}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function PastryShoppingToClarityPanel({
  recipeTitle,
  ingredients,
}: {
  recipeTitle: string;
  ingredients: string[];
}) {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const [items, setItems] = useState<ShoppingListItem[]>(() =>
    buildShoppingItemsFromIngredients(ingredients)
  );
  const [walletId, setWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);
  const [savedExpenseSuccess, setSavedExpenseSuccess] = useState(false);

  useEffect(() => {
    setItems(buildShoppingItemsFromIngredients(ingredients));
    setSavedExpenseSuccess(false);
  }, [ingredients]);

  const categoriesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'expenseCategories');
  }, [firestore, user]);
  const { data: categorias } = useCollection<Categoria>(categoriesQuery);

  const walletsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'wallets');
  }, [firestore, user]);
  const { data: wallets } = useCollection<WalletAccount>(walletsQuery);

  useEffect(() => {
    if (!categoryId && categorias && categorias.length > 0) {
      const preferred = categorias.find((c) =>
        /alimento|super|comida|pastel|cocina|mercado/i.test(c.name)
      );
      setCategoryId((preferred || categorias[0]).id);
    }
  }, [categorias, categoryId]);

  const selectedItems = items.filter((i) => i.checked);
  const totalEstimatedArs = selectedItems.reduce(
    (sum, i) => sum + (Number(i.estimatedPriceArs) || 0),
    0
  );

  const handleRegisterExpense = async () => {
    if (!firestore || !user?.uid) {
      toast({ title: 'Inicia sesión para guardar en Clarity', variant: 'destructive' });
      return;
    }
    if (totalEstimatedArs <= 0) {
      toast({
        title: 'Ingresa el costo estimado',
        description: 'Completa el monto en ARS de al menos un ingrediente o del total.',
        variant: 'destructive',
      });
      return;
    }

    setSavingExpense(true);
    try {
      const txCol = collection(firestore, 'users', user.uid, 'transactions');
      const txDoc: Record<string, unknown> = {
        type: 'gasto',
        amount: Math.round(totalEstimatedArs * 100) / 100,
        currency: 'ARS',
        date: Date.now(),
        description: `Ingredientes: ${recipeTitle.slice(0, 90)}`,
        source: 'sentinel-pastry',
        createdAt: Date.now(),
      };
      if (categoryId) txDoc.categoryId = categoryId;
      if (walletId) txDoc.walletId = walletId;

      if (walletId) {
        const walletRef = doc(firestore, 'users', user.uid, 'wallets', walletId);
        await runTransaction(firestore, async (tx) => {
          const wSnap = await tx.get(walletRef);
          if (wSnap.exists()) {
            const bal = Number((wSnap.data() as WalletAccount).balance) || 0;
            tx.update(walletRef, { balance: bal - totalEstimatedArs });
          }
          tx.set(doc(txCol), txDoc);
        });
      } else {
        await addDoc(txCol, txDoc);
      }

      setSavedExpenseSuccess(true);
      toast({
        title: 'Compra registrada en Clarity',
        description: `Se cargó un gasto de $${totalEstimatedArs.toLocaleString('es-AR')} ARS.`,
      });
    } catch (err) {
      console.error('Error enviando compra de pastelería a Clarity:', err);
      toast({ title: 'Error', description: 'No se pudo registrar el gasto.', variant: 'destructive' });
    } finally {
      setSavingExpense(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl bg-zinc-900/80 border border-amber-500/30 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-amber-400" />
              <span>Lista de Compras & Costo Estimado</span>
            </h4>
            <p className="text-[11px] text-zinc-400">
              Tilda lo que necesitas comprar, estima su costo en ARS y regístralo en Clarity en 1 clic.
            </p>
          </div>
          <div className="text-right">
            <span className="text-[10px] font-mono uppercase text-zinc-400 block">Total estimado</span>
            <span className="text-base font-bold text-emerald-400">
              ${totalEstimatedArs.toLocaleString('es-AR')} ARS
            </span>
          </div>
        </div>

        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {items.length === 0 ? (
            <p className="text-xs text-zinc-400 py-3 text-center">No hay ingredientes listados.</p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-zinc-950/70 border border-white/5 text-xs"
              >
                <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x) => (x.id === item.id ? { ...x, checked: e.target.checked } : x))
                      )
                    }
                    className="rounded border-zinc-600"
                  />
                  <span className={`truncate ${item.checked ? 'text-zinc-200' : 'text-zinc-500 line-through'}`}>
                    {item.label}
                  </span>
                </label>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-zinc-500">$</span>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={item.estimatedPriceArs || ''}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setItems((prev) =>
                        prev.map((x) => (x.id === item.id ? { ...x, estimatedPriceArs: val } : x))
                      );
                    }}
                    placeholder="0"
                    className="w-20 bg-zinc-900 border border-white/10 rounded-lg px-2 py-1 text-right text-xs text-white"
                  />
                </div>
              </div>
            ))
          )}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 pt-2 border-t border-white/5 text-xs">
          <div>
            <label className="text-[11px] text-zinc-400 block mb-1">Categoría en Clarity</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
            >
              <option value="">Sin categoría</option>
              {(categorias || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] text-zinc-400 block mb-1">Billetera de pago (opcional)</label>
            <select
              value={walletId}
              onChange={(e) => setWalletId(e.target.value)}
              className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
            >
              <option value="">No descontar de billetera</option>
              {(wallets || []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} (${w.balance.toLocaleString('es-AR')})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {savedExpenseSuccess ? (
            <Link
              href="/transacciones"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:underline"
            >
              <Check className="w-4 h-4" />
              <span>Registrado · Ver en Transacciones →</span>
            </Link>
          ) : (
            <span className="text-[11px] text-zinc-400">
              {selectedItems.length} ítem(s) seleccionado(s)
            </span>
          )}

          <button
            type="button"
            disabled={savingExpense || totalEstimatedArs <= 0}
            onClick={() => void handleRegisterExpense()}
            className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            {savingExpense ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShoppingCart className="w-3.5 h-3.5" />}
            <span>Registrar compra en Clarity</span>
          </button>
        </div>
      </div>
    </div>
  );
}
