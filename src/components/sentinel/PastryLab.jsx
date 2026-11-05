import React, { useState, useEffect } from 'react';
import { 
  Search, 
  Sparkles, 
  Bookmark, 
  Check, 
  ExternalLink, 
  FlaskConical, 
  Trash2, 
  Clock, 
  UtensilsCrossed, 
  ChefHat 
} from 'lucide-react';
import { 
  searchPastryRecipes, 
  saveRecipeToSupabase, 
  getSavedRecipesFromSupabase, 
  deleteSavedRecipeFromSupabase 
} from '@/lib/sentinel/recipeSearch';

const SUGGESTIONS = ['Masa madre', 'Pan brioche', 'Croissant', 'Tarta de manzana', 'Ganache chocolate', 'Macarons'];

export function PastryLab() {
  const [query, setQuery] = useState('Pan brioche');
  const [recipes, setRecipes] = useState([]);
  const [savedRecipes, setSavedRecipes] = useState([]);
  const [activeTab, setActiveTab] = useState('search'); // 'search' | 'saved'
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [pinnedIds, setPinnedIds] = useState(new Set());
  const [feedbackMsg, setFeedbackMsg] = useState('');

  // Cargar recetas guardadas al iniciar
  useEffect(() => {
    async function loadSaved() {
      try {
        const saved = await getSavedRecipesFromSupabase();
        setSavedRecipes(saved);
        const urlSet = new Set(saved.map(r => r.url_origen));
        setPinnedIds(urlSet);
      } catch (err) {
        console.warn('No se pudieron cargar recetas guardadas:', err);
      }
    }
    loadSaved();
  }, []);

  // Realizar búsqueda inicial activa
  useEffect(() => {
    handleSearch('Pan brioche');
  }, []);

  async function handleSearch(searchQuery) {
    const q = searchQuery !== undefined ? searchQuery : query;
    if (!q || !q.trim()) return;

    setActiveTab('search');
    setLoading(true);
    setFeedbackMsg('');
    try {
      const results = await searchPastryRecipes(q);
      setRecipes(results);
    } catch (err) {
      console.error('Error buscando recetas reales:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handlePinRecipe(recipe) {
    setSavingId(recipe.id);
    try {
      await saveRecipeToSupabase(recipe);
      setPinnedIds(prev => new Set([...prev, recipe.url_origen]));
      
      // Actualizar lista guardada
      const updated = await getSavedRecipesFromSupabase();
      setSavedRecipes(updated);
      
      setFeedbackMsg(`✓ "${recipe.title.slice(0, 30)}..." guardada en tu Laboratorio.`);
      setTimeout(() => setFeedbackMsg(''), 4000);
    } catch (err) {
      console.error('Error al guardar receta:', err);
      setFeedbackMsg('❌ Error al guardar. Verifica la tabla saved_recipes en Supabase.');
    } finally {
      setSavingId(null);
    }
  }

  async function handleDeleteSaved(id, url) {
    try {
      await deleteSavedRecipeFromSupabase(id);
      setSavedRecipes(prev => prev.filter(r => r.id !== id));
      setPinnedIds(prev => {
        const next = new Set(prev);
        next.delete(url);
        return next;
      });
    } catch (err) {
      console.error('Error al eliminar receta:', err);
    }
  }

  const displayedList = activeTab === 'search' ? recipes : savedRecipes;

  return (
    <div className="w-full space-y-6">
      
      {/* Top Banner & Active Search Box */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-950/40 via-zinc-900/80 to-zinc-950 border border-amber-500/20 p-6 sm:p-8 backdrop-blur-xl">
        <div className="absolute -top-24 -right-24 w-80 h-80 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-medium bg-amber-500/10 border border-amber-500/30 text-amber-300">
            <FlaskConical className="w-3.5 h-3.5 text-amber-400" />
            <span>Laboratorio Culinario & Repostería de Precisión</span>
          </div>

          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
            <ChefHat className="w-8 h-8 text-amber-400" />
            Buscador Activo de Recetas (Español)
          </h2>

          <p className="text-sm text-zinc-400 leading-relaxed">
            Explora técnicas culinarias, fórmulas de fermentación y masas laminadas en tiempo real. Guarda tus recetas fijadas directamente en Supabase.
          </p>

          {/* Search Input Bar */}
          <form 
            onSubmit={(e) => { e.preventDefault(); handleSearch(); }}
            className="flex flex-col sm:flex-row items-stretch gap-2.5 pt-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Busca una receta (ej: Masa madre, Ganache 70%, Croissant, Macarons)..."
                className="w-full bg-zinc-900/90 border border-amber-500/30 rounded-2xl pl-11 pr-4 py-3 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all shadow-inner"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 font-semibold text-sm shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Search className="w-4 h-4" />
              <span>{loading ? 'Buscando...' : 'Buscar Receta'}</span>
            </button>
          </form>

          {/* Quick Suggestions Chips */}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-zinc-500 text-[11px] font-mono uppercase tracking-wider flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-400" />
              Sugerencias:
            </span>
            {SUGGESTIONS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => { setQuery(tag); handleSearch(tag); }}
                className="px-2.5 py-1 rounded-lg bg-zinc-900/80 hover:bg-amber-500/10 text-zinc-400 hover:text-amber-300 border border-white/5 hover:border-amber-500/30 transition-all text-xs"
              >
                {tag}
              </button>
            ))}
          </div>

          {/* Feedback Toast Notification */}
          {feedbackMsg && (
            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-medium animate-fadeIn flex items-center gap-2">
              <Check className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{feedbackMsg}</span>
            </div>
          )}
        </div>
      </section>

      {/* Tabs: Resultados de Búsqueda vs Recetas Guardadas (Pin) */}
      <div className="flex items-center justify-between border-b border-white/5 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('search')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 ${
              activeTab === 'search'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                : 'text-zinc-400 hover:text-white bg-zinc-900/50 border border-transparent'
            }`}
          >
            <UtensilsCrossed className="w-3.5 h-3.5" />
            <span>Resultados ({recipes.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 ${
              activeTab === 'saved'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                : 'text-zinc-400 hover:text-white bg-zinc-900/50 border border-transparent'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>Fijadas en Laboratorio</span>
            <span className="px-1.5 py-0.2 rounded-md bg-zinc-800 text-zinc-300 text-[10px] font-mono">
              {savedRecipes.length}
            </span>
          </button>
        </div>
      </div>

      {/* Grid de Recetas */}
      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-mono text-zinc-400">Consultando recetas en español...</p>
        </div>
      ) : displayedList.length === 0 ? (
        <div className="py-20 text-center rounded-3xl bg-zinc-900/40 border border-white/5 p-8">
          <ChefHat className="w-12 h-12 text-zinc-600 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-zinc-300">
            {activeTab === 'search' ? 'No se encontraron recetas' : 'No tienes recetas guardadas'}
          </h3>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto mt-1">
            {activeTab === 'search' 
              ? 'Prueba con otro ingrediente como "chocolate", "masa madre" o "hojaldre".'
              : 'Haz clic en el botón "Pin / Guardar" en cualquier receta para almacenarla en Supabase.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {displayedList.map((recipe) => {
            const isPinned = pinnedIds.has(recipe.url_origen);
            const isCurrentlySaving = savingId === recipe.id;

            return (
              <article
                key={recipe.id || recipe.url_origen}
                className="group rounded-2xl bg-zinc-900/60 backdrop-blur-md border border-white/5 hover:border-amber-500/30 transition-all duration-300 hover:shadow-xl hover:shadow-black/70 overflow-hidden flex flex-col justify-between"
              >
                {/* Media */}
                <div className="relative aspect-[16/10] overflow-hidden bg-zinc-950">
                  <img
                    src={recipe.image_url}
                    alt={recipe.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/20 to-transparent" />

                  {/* Insignia de origen */}
                  <div className="absolute top-3 left-3 z-10">
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/30 backdrop-blur-md">
                      {recipe.source_name || 'Pastry Lab'}
                    </span>
                  </div>

                  {/* Botón de Pin / Guardar en Supabase */}
                  <div className="absolute top-3 right-3 z-10">
                    {activeTab === 'saved' ? (
                      <button
                        type="button"
                        onClick={() => handleDeleteSaved(recipe.id, recipe.url_origen)}
                        title="Eliminar de recetas guardadas"
                        className="p-2 rounded-xl bg-zinc-950/80 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20 transition-all shadow-md"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handlePinRecipe(recipe)}
                        disabled={isCurrentlySaving}
                        title={isPinned ? "Receta ya fijada en Supabase" : "Fijar en Laboratorio"}
                        className={`p-2 rounded-xl border backdrop-blur-md transition-all shadow-md flex items-center gap-1.5 ${
                          isPinned
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            : 'bg-zinc-950/80 text-zinc-400 hover:text-white border-white/10 hover:border-amber-500/40'
                        }`}
                      >
                        {isPinned ? (
                          <>
                            <Check className="w-4 h-4 text-amber-400" />
                            <span className="text-[11px] font-semibold pr-1">Fijada</span>
                          </>
                        ) : (
                          <>
                            <Bookmark className="w-4 h-4" />
                            <span className="text-[11px] pr-1">{isCurrentlySaving ? 'Guardando...' : 'Pin'}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Content */}
                <div className="p-4 flex flex-col flex-1 justify-between gap-3">
                  <div>
                    <a
                      href={recipe.url_origen}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group/title block"
                    >
                      <h4 className="text-base font-semibold text-zinc-100 group-hover/title:text-amber-400 transition-colors leading-snug line-clamp-2">
                        {recipe.title}
                      </h4>
                    </a>

                    {recipe.intro && (
                      <p className="text-xs text-zinc-400 mt-2 line-clamp-3 leading-relaxed">
                        {recipe.intro}
                      </p>
                    )}
                  </div>

                  {/* Tags & Action */}
                  <div className="pt-3 border-t border-white/5 flex items-center justify-between text-xs">
                    <div className="flex flex-wrap gap-1">
                      {(recipe.tags || ['Pastelería']).slice(0, 3).map((t, i) => (
                        <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                          #{t}
                        </span>
                      ))}
                    </div>

                    <a
                      href={recipe.url_origen}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-amber-400/90 hover:text-amber-300 transition-colors"
                    >
                      <span>Ver receta</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

