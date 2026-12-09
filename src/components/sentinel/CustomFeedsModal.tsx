'use client';

import React, { useState } from 'react';
import { Loader2, Plus, Rss, ShieldCheck, Trash2, X } from 'lucide-react';
import { fetchWithFirebaseAuth } from '@/lib/sentinel/authFetch';
import type { CustomRssFeed } from '@/lib/sentinel/types';

interface CustomFeedsModalProps {
  isOpen: boolean;
  onClose: () => void;
  feeds: CustomRssFeed[];
  onSaveFeeds: (next: CustomRssFeed[]) => Promise<void>;
}

const FEED_CATEGORIES = [
  'Noticias',
  'Tecnología',
  'Finanzas',
  'Deportes',
  'Laboratorio (Pastelería)',
];

export function CustomFeedsModal({
  isOpen,
  onClose,
  feeds,
  onSaveFeeds,
}: CustomFeedsModalProps) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('Noticias');
  const [isValidating, setIsValidating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleAddFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanUrl = url.trim();
    if (!cleanUrl) {
      setErrorMsg('Ingresa la URL del feed RSS o Atom.');
      return;
    }

    setIsValidating(true);
    try {
      const res = await fetchWithFirebaseAuth('/api/sentinel/custom-feeds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          feeds: [{ name: name.trim() || undefined, url: cleanUrl, category }],
        }),
      });
      const data = (await res.json()) as {
        results?: Array<{ url: string; ok: boolean; count: number; error?: string }>;
        error?: string;
      };
      const first = data.results?.[0];
      if (!res.ok || !first?.ok) {
        setErrorMsg(first?.error || data.error || 'No se pudo validar ese feed RSS.');
        return;
      }

      const nextFeed: CustomRssFeed = {
        id: `rss_${Date.now().toString(36)}`,
        name: name.trim() || new URL(first.url).hostname,
        url: first.url,
        category,
        createdAt: new Date().toISOString(),
      };

      const deduped = [nextFeed, ...feeds.filter((f) => f.url !== first.url)].slice(0, 25);
      await onSaveFeeds(deduped);
      setName('');
      setUrl('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error validando feed RSS.');
    } finally {
      setIsValidating(false);
    }
  };

  const handleRemoveFeed = async (id: string) => {
    await onSaveFeeds(feeds.filter((f) => f.id !== id));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl bg-zinc-900 border border-cyan-500/35 p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Rss className="w-4 h-4 text-cyan-400" />
            Mis Fuentes RSS y Canales Propios
          </h3>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed flex items-start gap-2 bg-zinc-950/70 border border-white/5 rounded-xl p-3">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            Agrega blogs, medios o podcasts RSS/Atom externos. Sentinel los valida contra reglas anti-SSRF
            (bloqueando IPs internas y puertos no estándar) antes de mezclarlos en tu feed.
          </span>
        </p>

        <form onSubmit={handleAddFeed} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre (ej: Mi Blog Tech)"
              className="bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-cyan-400"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-cyan-400"
            >
              {FEED_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2">
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://ejemplo.com/feed.xml"
              className="flex-1 bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={isValidating}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              {isValidating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{isValidating ? 'Validando...' : 'Agregar'}</span>
            </button>
          </div>

          {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
        </form>

        <div className="space-y-2 max-h-56 overflow-y-auto pt-1">
          {feeds.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-4">
              Todavía no agregaste fuentes RSS personalizadas.
            </p>
          ) : (
            feeds.map((feed) => (
              <div
                key={feed.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-950/70 border border-white/5"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-100 truncate">
                    {feed.name}{' '}
                    <span className="text-[10px] font-normal text-cyan-400 ml-1">({feed.category})</span>
                  </p>
                  <p className="text-[11px] text-zinc-500 truncate">{feed.url}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemoveFeed(feed.id)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                  title="Eliminar fuente"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
