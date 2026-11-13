import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { FeedCard } from './FeedCard';
import { VaultPreferencesModal } from './VaultPreferencesModal';
import { ReaderModal } from './ReaderModal';
import { VideoPlayerModal } from './VideoPlayerModal';
import { fetchLiveFeedByCategory, fetchPastry, parseDurationToSeconds } from '@/lib/sentinel/liveFetcher';
import { 
  getSavedItems, 
  saveItemToSupabase, 
  deleteSavedItemFromSupabase,
  updateSavedItemNotes,
  exportSavedItemsJson
} from '@/lib/sentinel/savedItemsService';
import { 
  Bike, 
  Cpu, 
  FlaskConical, 
  ShieldAlert, 
  BookmarkCheck, 
  Radio, 
  Database, 
  SearchX, 
  Sparkles, 
  SlidersHorizontal, 
  Lock, 
  Unlock,
  Search, 
  Check, 
  AlertCircle,
  RefreshCw,
  X,
  TrendingUp,
  Globe,
  Film,
  Heart,
  ExternalLink,
  Flame,
  Star,
  MessageSquare,
  AlertTriangle,
  Download,
  FileEdit,
  Sun,
  ChevronDown,
  ChevronUp,
  Utensils,
  BookOpen,
  Newspaper,
  Trophy,
  ShoppingBag,
  Tag,
  Compass,
  MapPin,
  Sliders,
  DollarSign,
  Layers,
  Clock,
  ShieldCheck,
  ArrowRight,
  Plus,
  Terminal,
  Zap,
  LayoutDashboard
} from 'lucide-react';

const CATEGORY_ICONS = {
  'all': BookmarkCheck,
  'Todo': BookmarkCheck,
  'Noticias': Newspaper,
  'Deportes': Trophy,
  'Ciclismo MTB': Bike,
  'Tecnología': Cpu,
  'Laboratorio (Pastelería)': FlaskConical,
  'Laboratorio': FlaskConical,
  'Bóveda Oscura': ShieldAlert,
  'Bóveda': ShieldAlert,
};

const RECIPE_SUGGESTIONS = [
  'Tiramisú', 'Tarta de queso', 'Macarons', 'Pan brioche', 
  'Croissant', 'Chocolate', 'Brownie', 'Masa madre', 'Alfajores'
];

const PASTRY_PRESET_FILTERS = [
  { id: 'all', label: 'Todos los postres' },
  { id: 'rapidas', label: '⚡ Rápidas (<30m)', term: 'postre facil rapido' },
  { id: 'pro', label: '🎂 Repostería Pro', term: 'tarta gourmet masterchef' },
  { id: 'singluten', label: '🌾 Sin Gluten', term: 'sin gluten postre' },
  { id: 'chocolate', label: '🍫 Puro Chocolate', term: 'chocolate brownie' },
  { id: 'masas', label: '🥐 Masas & Panadería', term: 'brioche pan masa madre' },
];

const VAULT_TOPIC_PILLS = [
  'Todos', 'Amateur', 'Milf', 'POV', 'Lesbiana', 
  'Latina', 'Anal', 'Trío', 'Masaje', 'Creampie', 
  'Cosplay', 'Vintage', 'BDSM', 'HD 4K'
];

const DEFAULT_SPEED_DIALS = [
  { id: 'vercel', name: 'Vercel', icon: '▲', url: 'https://vercel.com/dashboard', desc: 'Deployments & Analytics', color: 'from-zinc-800 to-zinc-900 border-zinc-700/60' },
  { id: 'firebase', name: 'Firebase', icon: '🔥', url: 'https://console.firebase.google.com/', desc: 'Firestore & Auth', color: 'from-amber-950/60 to-zinc-900 border-amber-500/30' },
  { id: 'supabase', name: 'Supabase', icon: '⚡', url: 'https://supabase.com/dashboard', desc: 'Sentinel Database', color: 'from-emerald-950/60 to-zinc-900 border-emerald-500/30' },
  { id: 'github', name: 'GitHub', icon: '🐙', url: 'https://github.com', desc: 'Repositorios & Código', color: 'from-zinc-900 to-zinc-950 border-white/10' },
  { id: 'chatgpt', name: 'ChatGPT', icon: '🤖', url: 'https://chatgpt.com', desc: 'Inteligencia Artificial', color: 'from-teal-950/50 to-zinc-900 border-teal-500/30' },
  { id: 'gdrive', name: 'Google Drive', icon: '📁', url: 'https://drive.google.com', desc: 'Documentos en la nube', color: 'from-blue-950/50 to-zinc-900 border-blue-500/30' },
  { id: 'youtube', name: 'YouTube', icon: '▶️', url: 'https://youtube.com', desc: 'Videos & Tutoriales', color: 'from-rose-950/50 to-zinc-900 border-rose-500/30' }
];

export function Hub({ 
  activeCategory, 
  onSelectCategory, 
  searchQuery: propSearchQuery, 
  setSearchQuery: propSetSearchQuery,
  onSearchChange,
  privacyBlur, 
  setPrivacyBlur,
  onCategoryCountsChange,
  refreshTrigger,
  panicTrigger,
  isAdultVerified = false,
  isVaultLocked = false,
  onVerifyAdult = () => {},
  onLockVault = () => {},
  onUnlockVault = () => {}
}) {
  const [internalSearchQuery, setInternalSearchQuery] = useState('');
  const searchQuery = propSearchQuery !== undefined ? propSearchQuery : internalSearchQuery;
  const setSearchQuery = propSetSearchQuery || onSearchChange || setInternalSearchQuery;

  // Estado de Camuflaje / Pantalla de Emergencia (Modo Pánico)
  const [isCamouflaged, setIsCamouflaged] = useState(false);

  // Datos en vivo
  const [liveData, setLiveData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [toastMessage, setToastMessage] = useState('');

  // Artículos guardados en Bóveda Personal (saved_items)
  const [savedItems, setSavedItems] = useState([]);
  const [savedUrls, setSavedUrls] = useState(new Set());
  const [savedCategoryFilter, setSavedCategoryFilter] = useState('Todas');

  // Modal Lector In-App (Recetas & Noticias)
  const [readerModalOpen, setReaderModalOpen] = useState(false);
  const [selectedReaderItem, setSelectedReaderItem] = useState(null);

  // Modal Reproductor de Video In-App
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [selectedVideoItem, setSelectedVideoItem] = useState(null);

  // Modal / Popover para Notas Personales
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [editingNoteItem, setEditingNoteItem] = useState(null);
  const [noteTextInput, setNoteTextInput] = useState('');

  // Estado del "Sentinel Daily Briefing" (desplegado/plegado)
  const [briefingOpen, setBriefingOpen] = useState(true);

  // Estado del "Ultra-Administrador Speed Dial" (Barra de Enlaces Rápidos)
  const [speedDialOpen, setSpeedDialOpen] = useState(true);
  const [isEditingSpeedDials, setIsEditingSpeedDials] = useState(false);
  const [speedDials, setSpeedDials] = useState(() => {
    try {
      const stored = localStorage.getItem('sentinel_speed_dials');
      return stored ? JSON.parse(stored) : DEFAULT_SPEED_DIALS;
    } catch {
      return DEFAULT_SPEED_DIALS;
    }
  });
  const [newDialName, setNewDialName] = useState('');
  const [newDialUrl, setNewDialUrl] = useState('');
  const [newDialIcon, setNewDialIcon] = useState('🔗');
  const [showAddDialModal, setShowAddDialModal] = useState(false);

  const handleResetSpeedDials = () => {
    setSpeedDials(DEFAULT_SPEED_DIALS);
    try {
      localStorage.setItem('sentinel_speed_dials', JSON.stringify(DEFAULT_SPEED_DIALS));
    } catch {}
    setToastMessage('Accesos directos restaurados');
    setTimeout(() => setToastMessage(''), 2500);
  };

  // 1. Estado para Noticias Generales y Temáticas
  const [newsCountry, setNewsCountry] = useState('mundial'); // 'mundial' | 'es' | 'ar' | 'mx'
  const [newsTopic, setNewsTopic] = useState('general'); // 'general' | 'tecnologia' | 'economia' | 'ciencia'
  const [newsLanguage, setNewsLanguage] = useState('es'); // 'es' | 'all'
  const [newsSort, setNewsSort] = useState('interesting'); // 'interesting' | 'recent'

  // 2. Estado para Deportes Hub
  const [sportsDiscipline, setSportsDiscipline] = useState('mtb'); // 'mtb' | 'futbol' | 'motor' | 'basket' | 'fitness'
  const [sportsLanguage, setSportsLanguage] = useState('es'); // 'es' | 'all'

  // 3. Estado para Cazador de Precios / Buscador de Ofertas Baratas
  const [dealsInput, setDealsInput] = useState('silla gamer');
  const [dealsQuery, setDealsQuery] = useState('silla gamer');

  // 4. Estado para Pastelería
  const [pastryInput, setPastryInput] = useState('Tiramisú');
  const [pastrySearchTerm, setPastrySearchTerm] = useState('Tiramisú');
  const [pastrySearchMode, setPastrySearchMode] = useState('name'); // 'name' | 'ingredients'
  const [activePastryFilter, setActivePastryFilter] = useState('all');

  // 5. Estado para Bóveda Oscura
  const [vaultProvider, setVaultProvider] = useState('all');
  const [vaultActiveTopic, setVaultActiveTopic] = useState('Todos');
  const [vaultDuration, setVaultDuration] = useState('all'); // 'all' | 'short' | 'medium' | 'long'
  const [vaultCustomSearch, setVaultCustomSearch] = useState('');
  const [vaultAppliedSearch, setVaultAppliedSearch] = useState('');
  const [vaultPrefsModalOpen, setVaultPrefsModalOpen] = useState(false);
  const [vaultPreferences, setVaultPreferences] = useState(() => {
    try {
      const stored = localStorage.getItem('sentinel_vault_preferences');
      return stored ? JSON.parse(stored) : { orientation: 'Todo', provider: 'all', tags: [] };
    } catch {
      return { orientation: 'Todo', provider: 'all', tags: [] };
    }
  });

  const isAll = activeCategory === 'all' || activeCategory === 'Todo' || activeCategory === 'Colección (Guardados)';
  const isNews = activeCategory === 'Noticias' || activeCategory === 'Tecnología' || activeCategory === 'Finanzas' || activeCategory === 'Economía';
  const isSports = activeCategory === 'Deportes' || activeCategory === 'Ciclismo MTB';
  const isPastryLab = activeCategory === 'Laboratorio' || activeCategory === 'Laboratorio (Pastelería)';
  const isVault = activeCategory === 'Bóveda' || activeCategory === 'Bóveda Oscura';
  const isShopperVault = activeCategory === 'Cazador de Ofertas' || activeCategory === 'Ofertas' || activeCategory === 'Shopper';

  // Cargar marcadores guardados
  const loadSavedCollection = useCallback(async () => {
    try {
      const saved = await getSavedItems();
      setSavedItems(saved);
      const urls = new Set(saved.map(i => i.url || i.url_origen).filter(Boolean));
      setSavedUrls(urls);
      return saved;
    } catch (e) {
      console.warn('Error cargando colección guardada:', e);
      return [];
    }
  }, []);

  useEffect(() => {
    loadSavedCollection();
  }, [loadSavedCollection, refreshTrigger]);

  // Manejador ultra-rápido de Modo Pánico (Camuflaje total & Cambio inmediato a Noticias)
  const handleTriggerPanic = useCallback(() => {
    // 1. Activar pantalla de camuflaje total 100% convincente
    setIsCamouflaged(true);

    // 2. Detener inmediatamente cualquier reproducción de video o audio
    try {
      document.querySelectorAll('video, audio').forEach((el) => {
        el.pause();
        el.currentTime = 0;
      });
    } catch {}

    // 3. Cerrar todos los reproductores de video y modales
    setVideoModalOpen(false);
    setSelectedVideoItem(null);
    setReaderModalOpen(false);
    
    // 4. Activar desenfoque total de privacidad
    if (setPrivacyBlur) setPrivacyBlur(true);
    
    // 5. Cambiar inmediatamente a noticias seguras (Noticias)
    if (onSelectCategory) onSelectCategory('Noticias');

    // 6. Camuflaje instantáneo del título de la pestaña del navegador
    const prevTitle = document.title;
    document.title = 'Documentos - Google Drive';
    setTimeout(() => {
      document.title = prevTitle || 'Clarity';
    }, 30000);

    // 7. Limpiar cualquier búsqueda de la bóveda
    setVaultCustomSearch('');
    if (setSearchQuery) setSearchQuery('');

    // 8. Notificación visual discreta
    setToastMessage('🚨 Modo Pánico: Camuflaje total activado');
    setTimeout(() => setToastMessage(''), 3000);
  }, [setPrivacyBlur, onSelectCategory, setSearchQuery]);

  // Listener para disparador de pánico externo (desde Header)
  useEffect(() => {
    if (panicTrigger && panicTrigger > 0) {
      handleTriggerPanic();
    }
  }, [panicTrigger, handleTriggerPanic]);

  // Listener global ultra-sensible de Tecla de Pánico (ESC, Espacio, Q, P, B, F2)
  useEffect(() => {
    function handleKeyDown(e) {
      // Si la pantalla de camuflaje está activa y presiona Escape o Espacio, desactiva el camuflaje
      if (isCamouflaged) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setIsCamouflaged(false);
        }
        return;
      }

      const isTyping = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable;

      // Tecla Escape: SIEMPRE activa el pánico en cualquier lugar de Sentinel
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleTriggerPanic();
        return;
      }

      // Si no está escribiendo texto en un campo, las teclas rápidas activan el pánico al instante:
      if (!isTyping) {
        if (
          (isVault && (e.key === ' ' || e.code === 'Space')) ||
          e.key === 'p' || e.key === 'P' ||
          e.key === 'q' || e.key === 'Q' ||
          e.key === 'F2' || e.key === 'F4'
        ) {
          e.preventDefault();
          e.stopPropagation();
          handleTriggerPanic();
        }
      }
    }

    // Usar 'capture: true' para interceptar el teclado antes que cualquier iframe o elemento hijo
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isVault, videoModalOpen, handleTriggerPanic, isCamouflaged]);

  // Manejador para el buscador de Cazador de Precios
  const handleSearchDeals = useCallback((termToSearch) => {
    const q = (termToSearch !== undefined ? termToSearch : dealsInput)?.trim() || 'silla gamer';
    setDealsInput(q);
    setDealsQuery(q);
  }, [dealsInput]);

  // Añadir enlace personalizado a Ultra-Administrador
  const handleAddSpeedDial = (e) => {
    e.preventDefault();
    if (!newDialName.trim() || !newDialUrl.trim()) return;
    let url = newDialUrl.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }
    const newEntry = {
      id: 'custom_' + Date.now(),
      name: newDialName.trim(),
      icon: newDialIcon || '🔗',
      url,
      desc: 'Enlace personalizado',
      color: 'from-zinc-900 to-zinc-950 border-cyan-500/30'
    };
    const updated = [...speedDials, newEntry];
    setSpeedDials(updated);
    try {
      localStorage.setItem('sentinel_speed_dials', JSON.stringify(updated));
    } catch {}
    setNewDialName('');
    setNewDialUrl('');
    setNewDialIcon('🔗');
    setShowAddDialModal(false);
    setToastMessage(`Enlace "${newEntry.name}" añadido al Ultra-Administrador`);
    setTimeout(() => setToastMessage(''), 2500);
  };

  const handleDeleteSpeedDial = (idToDelete, e) => {
    e.stopPropagation();
    const updated = speedDials.filter(d => d.id !== idToDelete);
    setSpeedDials(updated);
    try {
      localStorage.setItem('sentinel_speed_dials', JSON.stringify(updated));
    } catch {}
    setToastMessage('Enlace eliminado');
    setTimeout(() => setToastMessage(''), 2000);
  };

  // Manejador para el buscador de recetas
  const handleSearchPastry = useCallback(async (termToSearch) => {
    const term = (termToSearch !== undefined ? termToSearch : pastryInput)?.trim() || 'Tiramisú';
    setPastryInput(term);
    setPastrySearchTerm(term);
    setLoading(true);
    setErrorMessage(null);

    if (searchQuery) setSearchQuery('');

    try {
      const recipes = await fetchPastry(term);
      setLiveData(recipes);
    } catch (err) {
      console.error('Error al consultar recetas de pastelería:', err);
      setErrorMessage('Error al consultar recetas');
      setLiveData([]);
    } finally {
      setLoading(false);
    }
  }, [pastryInput, searchQuery, setSearchQuery]);

  // Manejador para filtros predefinidos de pastelería
  const handlePastryPresetFilter = (preset) => {
    setActivePastryFilter(preset.id);
    if (preset.id === 'all') {
      handleSearchPastry('Tiramisú');
    } else {
      handleSearchPastry(preset.term);
    }
  };

  // Fetcher principal de datos según canal
  const loadActiveChannel = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    setErrorMessage(null);

    try {
      if (isAll) {
        const collection = await loadSavedCollection();
        setLiveData(collection);
      } else if (isPastryLab) {
        const recipes = await fetchPastry(pastrySearchTerm);
        setLiveData(recipes);
      } else if (isNews) {
        const items = await fetchLiveFeedByCategory('Noticias', {
          country: newsCountry,
          topic: newsTopic,
          sort: newsSort,
          language: newsLanguage
        });
        setLiveData(items);
      } else if (isSports) {
        const items = await fetchLiveFeedByCategory('Deportes', {
          discipline: sportsDiscipline,
          language: sportsLanguage,
          sort: 'recent'
        });
        setLiveData(items);
      } else if (isShopperVault) {
        setLiveData([]);
        setLoading(false);
      } else if (isVault) {
        const activeTopic = vaultActiveTopic === 'Todos' ? '' : vaultActiveTopic;
        const effectiveSearch = (vaultAppliedSearch || '').trim();
        const items = await fetchLiveFeedByCategory('Bóveda Oscura', {
          provider: vaultProvider,
          orientation: vaultPreferences.orientation,
          topic: activeTopic,
          searchTerm: effectiveSearch,
          duration: vaultDuration,
        });
        setLiveData(items);
      }
    } catch (err) {
      console.error('Error al obtener canal activo:', err);
      setErrorMessage(err.message || 'Error al conectar con el canal en vivo');
      setLiveData([]);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [
    isAll, 
    isPastryLab, 
    isNews,
    isSports,
    isShopperVault,
    isVault, 
    newsCountry,
    newsTopic,
    newsSort,
    newsLanguage,
    sportsDiscipline,
    sportsLanguage,
    dealsQuery,
    pastrySearchTerm, 
    vaultProvider, 
    vaultPreferences.orientation, 
    vaultActiveTopic, 
    vaultAppliedSearch, 
    vaultDuration, 
    loadSavedCollection
  ]);

  useEffect(() => {
    if (isVault) {
      const q = (searchQuery || '').trim();
      const applied = (vaultAppliedSearch || '').trim();
      if (q !== applied) {
        const timer = setTimeout(() => {
          setVaultCustomSearch(q);
          setVaultAppliedSearch(q);
          setVaultActiveTopic(q ? '' : 'Todos');
        }, 450);
        return () => clearTimeout(timer);
      }
    }
    loadActiveChannel();
  }, [loadActiveChannel, activeCategory, refreshTrigger, isVault, searchQuery, vaultAppliedSearch]);

  // Manejo de '❤️ Me gusta'
  const handleToggleSave = async (item) => {
    const itemUrl = item.url || item.url_origen;
    if (!itemUrl) return;

    const isAlreadySaved = savedUrls.has(itemUrl);

    if (isAlreadySaved) {
      await deleteSavedItemFromSupabase(itemUrl);
      setSavedUrls(prev => {
        const next = new Set(prev);
        next.delete(itemUrl);
        return next;
      });
      setSavedItems(prev => prev.filter(i => (i.url || i.url_origen) !== itemUrl));

      if (isAll) {
        setLiveData(prev => prev.filter(i => (i.url || i.url_origen) !== itemUrl));
      }

      setToastMessage('Eliminado de tu colección');
    } else {
      const savedRecord = await saveItemToSupabase(item);
      setSavedUrls(prev => new Set([...prev, itemUrl]));
      setSavedItems(prev => [savedRecord, ...prev]);

      if (isAll) {
        setLiveData(prev => [savedRecord, ...prev]);
      }

      setToastMessage('❤️ ¡Guardado en tu Colección!');
    }

    setTimeout(() => setToastMessage(''), 3000);
  };

  // Abrir Modal de Nota
  const handleOpenNoteEditor = (item) => {
    setEditingNoteItem(item);
    setNoteTextInput(item.notes || '');
    setNoteModalOpen(true);
  };

  // Guardar Nota
  const handleSaveNoteSubmit = async () => {
    if (!editingNoteItem) return;
    const url = editingNoteItem.url || editingNoteItem.url_origen;
    await updateSavedItemNotes(url, noteTextInput);

    setSavedItems(prev => prev.map(i => {
      if ((i.url || i.url_origen) === url) return { ...i, notes: noteTextInput };
      return i;
    }));

    setLiveData(prev => prev.map(i => {
      if ((i.url || i.url_origen) === url) return { ...i, notes: noteTextInput };
      return i;
    }));

    setNoteModalOpen(false);
    setToastMessage('📝 Nota personal guardada');
    setTimeout(() => setToastMessage(''), 2500);
  };

  useEffect(() => {
    if (onCategoryCountsChange) {
      onCategoryCountsChange({
        all: savedItems.length,
      });
    }
  }, [savedItems.length, onCategoryCountsChange]);

  const ActiveIcon = CATEGORY_ICONS[activeCategory] || Radio;

  const searchTerm = (searchQuery || '').trim().toLowerCase();
  const displayedItems = liveData.filter((item) => {
    if (isAll && savedCategoryFilter !== 'Todas') {
      const cat = item.category || '';
      if (!cat.toLowerCase().includes(savedCategoryFilter.toLowerCase())) return false;
    }

    if (isVault) {
      // En Bóveda Oscura, las búsquedas por temática y palabras clave se ejecutan directamente en los motores de video.
      // Aplicamos filtros locales estrictos de Duración y Proveedor para respuesta instantánea y garantizada:
      if (vaultDuration !== 'all') {
        const sec = item.duration_sec || parseDurationToSeconds(item.badge);
        if (!sec) return false;
        if (vaultDuration === 'short' && sec >= 600) return false;
        if (vaultDuration === 'medium' && (sec < 600 || sec > 1200)) return false;
        if (vaultDuration === 'long' && sec <= 1200) return false;
      }
      if (vaultProvider !== 'all') {
        const src = (item.source_name || '').toLowerCase();
        if (vaultProvider === 'xvideos' && !src.includes('xvideos')) return false;
        if (vaultProvider === 'xhamster' && !src.includes('xhamster')) return false;
        if (vaultProvider === 'redtube' && !src.includes('redtube')) return false;
        if (vaultProvider === 'eporner' && !src.includes('eporner')) return false;
        if (vaultProvider === 'pornhub' && !src.includes('pornhub')) return false;
      }
      return true;
    }

    if (!searchTerm) return true;
    const titleMatch = item.title ? item.title.toLowerCase().includes(searchTerm) : false;
    const tagMatch = Array.isArray(item.tags)
      ? item.tags.some((t) => typeof t === 'string' && t.toLowerCase().includes(searchTerm))
      : false;
    const notesMatch = item.notes ? item.notes.toLowerCase().includes(searchTerm) : false;
    return titleMatch || tagMatch || notesMatch;
  });

  return (
    <div className="w-full min-w-0 space-y-6">
      
      {/* Toast de confirmación */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-2xl bg-zinc-900 border border-white/20 text-white text-xs font-semibold shadow-2xl backdrop-blur-xl flex items-center gap-2 animate-bounce">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. SENTINEL DAILY BRIEFING (Resumen Diario en 3 Minutos) */}
      {/* ========================================================================= */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-zinc-900/90 via-zinc-900/70 to-zinc-950/90 border border-amber-500/20 backdrop-blur-xl transition-all">
        <div className="p-4 sm:p-5 flex items-center justify-between gap-4 cursor-pointer" onClick={() => setBriefingOpen(!briefingOpen)}>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <Sun className="w-5 h-5 animate-spin-slow" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono uppercase font-bold tracking-wider text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                  Sentinel Morning Briefing
                </span>
                <span className="text-xs text-zinc-400 hidden sm:inline">&bull; 3 minutos de lectura</span>
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-white mt-0.5">
                Lo imprescindible del día: Tecnología, Repostería y Ciclismo
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {briefingOpen ? <ChevronUp className="w-5 h-5 text-zinc-400" /> : <ChevronDown className="w-5 h-5 text-zinc-400" />}
          </div>
        </div>

        {/* Contenido desplegable del Briefing */}
        {briefingOpen && (
          <div className="px-4 pb-5 sm:px-6 sm:pb-6 pt-1 border-t border-white/5 grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {/* Cápsula 1: Noticia Tech/Economía */}
            <div 
              onClick={() => onSelectCategory('Noticias')}
              className="p-3.5 rounded-2xl bg-zinc-950/60 border border-cyan-500/20 hover:border-cyan-400/50 cursor-pointer transition-all space-y-1.5"
            >
              <div className="flex items-center justify-between text-[11px] font-mono text-cyan-400">
                <span>💻 TENDENCIA DIGITAL</span>
                <span className="text-zinc-500">Debate del día</span>
              </div>
              <h4 className="text-xs sm:text-sm font-bold text-white line-clamp-2">
                Avance en IA y mercados: Xataka y Forbes reportan alta actividad en infraestructura local
              </h4>
              <p className="text-[11px] text-zinc-400">Ver análisis con comentarios de lectores &rarr;</p>
            </div>

            {/* Cápsula 2: Receta Recomendada */}
            <div 
              onClick={() => onSelectCategory('Laboratorio (Pastelería)')}
              className="p-3.5 rounded-2xl bg-zinc-950/60 border border-amber-500/20 hover:border-amber-400/50 cursor-pointer transition-all space-y-1.5"
            >
              <div className="flex items-center justify-between text-[11px] font-mono text-amber-400">
                <span>🧁 RECETA DEL DÍA</span>
                <span className="text-amber-300 font-bold">⭐ 4.9 ★</span>
              </div>
              <h4 className="text-xs sm:text-sm font-bold text-white line-clamp-2">
                Tiramisú Tradicional Cremoso con Sabayón: La receta más probada por la comunidad
              </h4>
              <p className="text-[11px] text-zinc-400">Ver ingredientes y modo cocina in-app &rarr;</p>
            </div>

            {/* Cápsula 3: Deportes */}
            <div 
              onClick={() => onSelectCategory('Deportes')}
              className="p-3.5 rounded-2xl bg-zinc-950/60 border border-emerald-500/20 hover:border-emerald-400/50 cursor-pointer transition-all space-y-1.5"
            >
              <div className="flex items-center justify-between text-[11px] font-mono text-emerald-400">
                <span>🚵 RADAR DEPORTIVO</span>
                <span className="text-zinc-500">Brújula Bike & Marca</span>
              </div>
              <h4 className="text-xs sm:text-sm font-bold text-white line-clamp-2">
                Nuevas pruebas de suspensiones, MTB y fútbol: Últimos resultados de la temporada
              </h4>
              <p className="text-[11px] text-zinc-400">Ver cobertura en español &rarr;</p>
            </div>
          </div>
        )}
      </section>

      {/* Header Banner Dinámico */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-zinc-900/90 via-zinc-900/60 to-zinc-950/80 border border-white/5 p-6 sm:p-8 backdrop-blur-xl">
        <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-medium bg-zinc-800/80 border border-white/10 text-cyan-300">
              <ActiveIcon className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {isAll 
                  ? 'Colección Personal // Marcadores con Me Gusta' 
                  : `Transmisión en Vivo: ${activeCategory}`}
              </span>
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
              {isAll ? '❤️ Mis Artículos & Recetas Guardadas' : 'Sentinel Live Aggregator'}
            </h2>

            <p className="text-sm text-zinc-400 leading-relaxed">
              {isAll 
                ? 'Tu repositorio privado. Guarda recetas con lista de ingredientes, añade notas personales y exporta toda tu colección en un clic.'
                : 'Consumo en tiempo real con lector in-app sin publicidad, reproductor flotante y botón de pánico.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="px-4 py-2.5 rounded-2xl bg-zinc-950/60 border border-white/5 backdrop-blur-md">
              <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block">
                {isAll ? 'Favoritos Guardados' : 'Artículos Visibles'}
              </span>
              <span className="text-lg font-bold font-mono text-zinc-100">{displayedItems.length}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                setIsRefreshing(true);
                loadActiveChannel(true);
              }}
              disabled={isRefreshing}
              className="p-3 rounded-2xl bg-zinc-950/60 hover:bg-zinc-800 border border-white/10 text-zinc-300 hover:text-white transition-all disabled:opacity-50"
              title="Refrescar feed en vivo"
            >
              <RefreshCw className={`w-4 h-4 text-cyan-400 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 0. ULTRA-ADMINISTRADOR COMMAND DOCK (Enlaces Rápidos / Speed Dial)       */}
      {/* ========================================================================= */}
      <section className="rounded-3xl bg-zinc-900/60 border border-white/10 p-4 sm:p-5 backdrop-blur-xl space-y-3">
        <div className="flex items-center justify-between gap-3 cursor-pointer" onClick={() => setSpeedDialOpen(!speedDialOpen)}>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
              <LayoutDashboard className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs sm:text-sm font-bold text-white">
                  Ultra-Administrador // Speed Dial Dock
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                  {speedDials.length} accesos directos
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 hidden sm:block">
                Tu centro de comando rápido para abrir Vercel, Firebase, repositorios y marketplaces en 1 clic.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowAddDialModal(true);
              }}
              className="px-2.5 py-1 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-[11px] font-semibold flex items-center gap-1 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Añadir Enlace</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsEditingSpeedDials(!isEditingSpeedDials);
              }}
              className={`px-2.5 py-1 rounded-xl border text-[11px] font-semibold flex items-center gap-1 transition-all ${
                isEditingSpeedDials 
                  ? 'bg-rose-500/25 text-rose-300 border-rose-500/50 shadow-sm' 
                  : 'bg-zinc-800 text-zinc-300 hover:text-white border-white/10'
              }`}
            >
              <span>{isEditingSpeedDials ? '✓ Listo' : '🗑️ Eliminar Enlaces'}</span>
            </button>

            {speedDials.length < DEFAULT_SPEED_DIALS.length && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleResetSpeedDials();
                }}
                className="px-2 py-1 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 text-[10px] border border-white/5 transition-all hidden sm:block"
                title="Restaurar accesos directos originales"
              >
                Restaurar
              </button>
            )}

            <div className="text-zinc-400 p-1">
              {speedDialOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </div>
          </div>
        </div>

        {speedDialOpen && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 pt-1">
            {speedDials.map((dial) => (
              <div key={dial.id} className="relative group">
                <a
                  href={dial.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`block p-3 rounded-2xl bg-gradient-to-b ${dial.color || 'from-zinc-900 to-zinc-950 border-white/5'} border hover:border-cyan-400/50 hover:scale-[1.02] active:scale-95 transition-all text-left flex flex-col justify-between h-full`}
                >
                  <div className="text-xl mb-1">{dial.icon}</div>
                  <div>
                    <div className="text-xs font-bold text-white group-hover:text-cyan-300 transition-colors truncate">
                      {dial.name}
                    </div>
                    <div className="text-[10px] text-zinc-500 truncate">
                      {dial.desc}
                    </div>
                  </div>
                </a>

                {/* Botón de eliminación universal (visible en hover o en modo edición) */}
                <button
                  type="button"
                  onClick={(e) => handleDeleteSpeedDial(dial.id, e)}
                  className={`absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-xl border border-rose-400/60 transition-all z-20 ${
                    isEditingSpeedDials 
                      ? 'opacity-100 scale-100 animate-bounce' 
                      : 'opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100'
                  }`}
                  title={`Eliminar enlace "${dial.name}"`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal para Añadir Enlace a Ultra-Administrador */}
      {showAddDialModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-sm rounded-2xl bg-zinc-900 border border-cyan-500/40 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-cyan-400" />
                Añadir Enlace Rápido
              </h3>
              <button 
                type="button" 
                onClick={() => setShowAddDialModal(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSpeedDial} className="space-y-3">
              <div>
                <label className="text-[11px] font-mono uppercase text-zinc-400 block mb-1">
                  Nombre del Enlace
                </label>
                <input
                  type="text"
                  value={newDialName}
                  onChange={(e) => setNewDialName(e.target.value)}
                  placeholder="ej: Clarity App, Banco Galicia, ChatGPT..."
                  className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-mono uppercase text-zinc-400 block mb-1">
                  URL o Enlace Web
                </label>
                <input
                  type="text"
                  value={newDialUrl}
                  onChange={(e) => setNewDialUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-mono uppercase text-zinc-400 block mb-1">
                  Ícono o Emoji
                </label>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {['🔗', '⚡', '🔥', '🛒', '📈', '🚀', '💻', '🎯', '📁', '🚴'].map((ico) => (
                    <button
                      key={ico}
                      type="button"
                      onClick={() => setNewDialIcon(ico)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm border transition-all ${
                        newDialIcon === ico 
                          ? 'bg-cyan-500/25 border-cyan-400 text-white' 
                          : 'bg-zinc-950 border-white/10 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {ico}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddDialModal(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-bold transition-colors"
                >
                  Guardar Enlace
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1. CONTROLES PARA NOTICIAS (Geográficas + Temáticas)                      */}
      {/* ========================================================================= */}
      {isNews && (
        <section className="p-4 sm:p-5 rounded-2xl bg-zinc-900/80 border border-cyan-500/20 backdrop-blur-md space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            
            {/* Región Geográfica */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                <Globe className="w-3.5 h-3.5 text-cyan-400" />
                Cobertura Geográfica:
              </span>
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
                {[
                  { id: 'mundial', label: '🌍 Mundial' },
                  { id: 'es', label: '🇪🇸 España' },
                  { id: 'ar', label: '🇦🇷 Argentina' },
                  { id: 'mx', label: '🇲🇽 México' }
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setNewsCountry(c.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      newsCountry === c.id 
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Subtema */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                Sección temática:
              </span>
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
                {[
                  { id: 'general', label: '📰 General' },
                  { id: 'tecnologia', label: '💻 Tecnología & IA' },
                  { id: 'economia', label: '📈 Economía & Finanzas' },
                  { id: 'ciencia', label: '🔬 Ciencia' }
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setNewsTopic(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      newsTopic === t.id 
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Idioma */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
                Idioma de la fuente:
              </span>
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
                {[
                  { id: 'es', label: '🇪🇸 Español' },
                  { id: 'all', label: '🌍 Todos los idiomas' }
                ].map((lang) => (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => setNewsLanguage(lang.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      newsLanguage === lang.id 
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Curaduría */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
                Curaduría del momento:
              </span>
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
                {[
                  { id: 'interesting', label: '🔥 Más interesantes' },
                  { id: 'recent', label: '⚡ Última hora' }
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setNewsSort(s.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      newsSort === s.id 
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 2. CONTROLES PARA DEPORTES HUB (MTB, Fútbol, F1/Motor, Básquet, Fitness)  */}
      {/* ========================================================================= */}
      {isSports && (
        <section className="p-4 sm:p-5 rounded-2xl bg-zinc-900/80 border border-emerald-500/20 backdrop-blur-md space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            
            {/* Disciplinas deportivas */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5" />
                Disciplina Deportiva:
              </span>
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
                {[
                  { id: 'mtb', label: '🚵 Ciclismo MTB & Gravel' },
                  { id: 'futbol', label: '⚽ Fútbol' },
                  { id: 'motor', label: '🏎️ F1 & Motor' },
                  { id: 'basket', label: '🏀 Baloncesto / NBA' },
                  { id: 'fitness', label: '🏃 Running & Fitness' }
                ].map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSportsDiscipline(d.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      sportsDiscipline === d.id 
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Idioma */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
                Idioma de la fuente:
              </span>
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
                {[
                  { id: 'es', label: '🇪🇸 Español' },
                  { id: 'all', label: '🌍 Global' }
                ].map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setSportsLanguage(l.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      sportsLanguage === l.id 
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

          </div>
        </section>
      )}



      {/* ========================================================================= */}
      {/* 3. BUSCADOR DE PASTELERÍA AVANZADO (Filtros Rápidos + Buscador Ingredientes) */}
      {/* ========================================================================= */}
      {isPastryLab && (
        <section className="p-5 rounded-2xl bg-amber-950/30 border border-amber-500/30 backdrop-blur-md space-y-4">
          
          {/* Fila 1: Píldoras de Filtro Rápido (Tiempo / Dificultad / Dieta) */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-amber-400 block flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              Categorías Rápidas de Repostería:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {PASTRY_PRESET_FILTERS.map(preset => {
                const isSel = activePastryFilter === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePastryPresetFilter(preset)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                      isSel 
                        ? 'bg-amber-500/25 text-amber-300 border-amber-400/60 shadow-sm'
                        : 'bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 border-white/5'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fila 2: Formulario de Búsqueda con Modo Ingredientes */}
          <form 
            onSubmit={(e) => { 
              e.preventDefault(); 
              handleSearchPastry(pastryInput); 
            }}
            className="flex flex-col sm:flex-row items-stretch gap-2.5 pt-1"
          >
            {/* Toggle de Modo: Nombre vs Ingredientes */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => setPastrySearchMode('name')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  pastrySearchMode === 'name' ? 'bg-amber-500/20 text-amber-300' : 'text-zinc-400 hover:text-white'
                }`}
              >
                🔍 Por Receta
              </button>
              <button
                type="button"
                onClick={() => {
                  setPastrySearchMode('ingredients');
                  setPastryInput('manzanas, harina, canela');
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  pastrySearchMode === 'ingredients' ? 'bg-amber-500/20 text-amber-300' : 'text-zinc-400 hover:text-white'
                }`}
              >
                🍳 Tengo estos ingredientes
              </button>
            </div>

            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={pastryInput}
                onChange={(e) => setPastryInput(e.target.value)}
                placeholder={
                  pastrySearchMode === 'ingredients'
                    ? "Escribe los ingredientes de tu cocina (ej: manzana, canela, nueces, hojaldre)..."
                    : "Busca cualquier receta en español (ej: Tiramisú, Tarta de queso, Alfajores)..."
                }
                className="w-full bg-zinc-900/90 border border-amber-500/30 rounded-xl pl-11 pr-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400 transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 font-bold text-xs shadow-md transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Search className="w-4 h-4" />
              <span>{loading ? 'Buscando...' : 'Buscar'}</span>
            </button>
          </form>

          {/* Sugerencias Rápidas */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-zinc-500 text-[11px] font-mono">Popular:</span>
            {RECIPE_SUGGESTIONS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  setPastryInput(tag);
                  handleSearchPastry(tag);
                }}
                className={`px-2.5 py-1 rounded-lg border text-xs transition-all ${
                  pastrySearchTerm.toLowerCase() === tag.toLowerCase() 
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 font-semibold'
                    : 'bg-zinc-900 hover:bg-amber-500/10 text-zinc-400 hover:text-amber-300 border-white/5'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 4. CONTROLES PARA BÓVEDA OSCURA XXX (Botón de Pánico + Plataformas) */}
      {/* ========================================================================= */}
      {isVault && isAdultVerified && !isVaultLocked && (
        <section className="p-5 rounded-2xl bg-zinc-900/80 border border-rose-500/30 backdrop-blur-md space-y-4">
          
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            
            {/* Plataformas */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
                Plataforma de video gratis:
              </span>
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
                {[
                  { id: 'all', label: '🌐 Todas las páginas' },
                  { id: 'xvideos', label: '🎬 XVideos' },
                  { id: 'xhamster', label: '🐹 xHamster' },
                  { id: 'redtube', label: '⚡ RedTube' },
                  { id: 'eporner', label: '💎 Eporner HD' },
                  { id: 'pornhub', label: '🔥 Pornhub' }
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setVaultProvider(p.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      vaultProvider === p.id 
                        ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Orientación */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
                Orientación:
              </span>
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
                {['Todo', 'Hetero', 'Gay', 'Bi', 'Trans'].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      const updated = { ...vaultPreferences, orientation: opt };
                      setVaultPreferences(updated);
                      try {
                        localStorage.setItem('sentinel_vault_preferences', JSON.stringify(updated));
                      } catch {}
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      (vaultPreferences.orientation || 'Todo') === opt
                        ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* Filtro por Tiempo / Duración */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block flex items-center gap-1">
                <Clock className="w-3 h-3 text-rose-400" />
                Duración:
              </span>
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-zinc-950/60 border border-white/5">
                {[
                  { id: 'all', label: 'Cualquiera' },
                  { id: 'short', label: '⏱️ <10m' },
                  { id: 'medium', label: '⏱️ 10-20m' },
                  { id: 'long', label: '⏱️ >20m' }
                ].map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setVaultDuration(d.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      vaultDuration === d.id
                        ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* BOTÓN DE PÁNICO Y AJUSTES */}
            <div className="flex items-center gap-2 self-start lg:self-center shrink-0">
              <button
                type="button"
                onClick={onLockVault}
                className="px-3 py-2 rounded-xl bg-zinc-800/90 text-zinc-300 hover:text-white hover:bg-zinc-700 border border-white/10 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
                title="Bloquear la Bóveda Oscura y salir a Noticias"
              >
                <Lock className="w-3.5 h-3.5 text-rose-400" />
                <span>Bloquear</span>
              </button>

              <button
                type="button"
                onClick={handleTriggerPanic}
                className="px-3.5 py-2 rounded-xl bg-rose-600/30 hover:bg-rose-600/50 text-rose-200 border border-rose-500/50 text-xs font-bold flex items-center gap-1.5 transition-all shadow-md"
                title="Presiona 'P' o 'Esc' en cualquier momento para ocultar y cambiar a noticias"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                <span>🚨 Pánico (P / Esc)</span>
              </button>

              <button
                type="button"
                onClick={() => setVaultPrefsModalOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white border border-white/10 text-xs font-semibold flex items-center gap-1.5 transition-all"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Ajustes</span>
              </button>
            </div>
          </div>

          {/* Fila 2: Tópicos Dinámicos */}
          <div className="space-y-2 pt-2 border-t border-white/5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 block">
              Explorar por temática:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {VAULT_TOPIC_PILLS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => {
                    setVaultActiveTopic(topic);
                    setVaultCustomSearch('');
                    setVaultAppliedSearch('');
                    if (setSearchQuery) setSearchQuery('');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs transition-all border ${
                    vaultActiveTopic === topic 
                      ? 'bg-rose-500/30 text-rose-200 border-rose-500/60 font-semibold shadow-sm'
                      : 'bg-zinc-950/50 hover:bg-rose-500/10 text-zinc-400 hover:text-rose-300 border-white/5'
                  }`}
                >
                  #{topic}
                </button>
              ))}
            </div>
          </div>

          {/* Fila 3: Buscador de Actriz o Tópico Libre */}
          <form 
            onSubmit={(e) => {
              e.preventDefault();
              const term = vaultCustomSearch.trim();
              if (term) {
                setVaultActiveTopic('');
                setVaultAppliedSearch(term);
                if (setSearchQuery) setSearchQuery(term);
              }
            }}
            className="flex items-center gap-2 pt-1"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={vaultCustomSearch}
                onChange={(e) => setVaultCustomSearch(e.target.value)}
                placeholder="Buscar actriz o categoría en XVideos, xHamster, RedTube, Eporner y Pornhub..."
                className="w-full bg-zinc-950/80 border border-rose-500/25 rounded-xl pl-10 pr-4 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-400"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-xs font-semibold transition-all cursor-pointer"
            >
              Explorar Videos
            </button>
            {vaultAppliedSearch && (
              <button
                type="button"
                onClick={() => {
                  setVaultCustomSearch('');
                  setVaultAppliedSearch('');
                  if (setSearchQuery) setSearchQuery('');
                  setVaultActiveTopic('Todos');
                }}
                className="px-3 py-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white text-xs border border-white/10 transition-colors"
                title="Limpiar búsqueda"
              >
                Limpiar
              </button>
            )}
          </form>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 5. VISTA DE COLECCIÓN CON NOTAS Y EXPORTACIÓN */}
      {/* ========================================================================= */}
      {isAll && (
        <section className="p-4 rounded-2xl bg-zinc-900/60 border border-white/5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-zinc-300 flex items-center gap-1.5 font-semibold">
              <BookmarkCheck className="w-4 h-4 text-cyan-400" />
              Filtrar por:
            </span>
            {['Todas', 'Noticias', 'Deportes', 'Pastelería', 'Cazador de Precios', 'Bóveda Oscura'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSavedCategoryFilter(cat)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                  savedCategoryFilter === cat 
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-semibold'
                    : 'bg-zinc-800/60 text-zinc-400 hover:text-white border border-white/5'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={exportSavedItemsJson}
            className="px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-white/10 text-xs font-semibold flex items-center gap-1.5 transition-all"
            title="Descargar copia de seguridad de todos tus artículos y notas en JSON"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Exportar Colección (JSON)</span>
          </button>
        </section>
      )}

      {/* Modal Lector In-App */}
      <ReaderModal
        item={selectedReaderItem}
        isOpen={readerModalOpen}
        onClose={() => setReaderModalOpen(false)}
        isSaved={selectedReaderItem ? savedUrls.has(selectedReaderItem.url || selectedReaderItem.url_origen) : false}
        onToggleSave={handleToggleSave}
      />

      {/* Modal Reproductor de Video In-App */}
      <VideoPlayerModal
        item={selectedVideoItem}
        isOpen={videoModalOpen}
        onClose={() => setVideoModalOpen(false)}
        isSaved={selectedVideoItem ? savedUrls.has(selectedVideoItem.url || selectedVideoItem.url_origen) : false}
        onToggleSave={handleToggleSave}
        onTriggerPanic={handleTriggerPanic}
      />

      {/* Modal para Editar Nota Personal */}
      {noteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-amber-500/40 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FileEdit className="w-4 h-4 text-amber-400" />
                Nota Personal Privada
              </h3>
              <button 
                type="button" 
                onClick={() => setNoteModalOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-400 truncate">
              {editingNoteItem?.title}
            </p>

            <textarea
              value={noteTextInput}
              onChange={(e) => setNoteTextInput(e.target.value)}
              placeholder="Ej: Para el cumple de mamá, usar molde de 20cm, reemplazar azúcar por miel..."
              rows={4}
              className="w-full bg-zinc-950 border border-white/10 rounded-xl p-3 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
            />

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNoteModalOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveNoteSubmit}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold transition-colors"
              >
                Guardar Nota
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Preferencias Bóveda */}
      <VaultPreferencesModal
        isOpen={vaultPrefsModalOpen}
        onClose={() => setVaultPrefsModalOpen(false)}
        onSave={(newPrefs) => {
          setVaultPreferences(newPrefs);
          if (newPrefs.provider) setVaultProvider(newPrefs.provider);
        }}
        onDisableVault={() => {
          if (onToggleVaultEnabled) {
            onToggleVaultEnabled(false);
          } else if (onLockVault) {
            onLockVault();
          }
          onSelectCategory('Noticias');
        }}
        currentPreferences={vaultPreferences}
      />

      {/* ========================================================================= */}
      {/* 1. MODAL DE VERIFICACIÓN DE EDAD (+18 ONBOARDING - SE PIDE UNA SOLA VEZ)   */}
      {/* ========================================================================= */}
      {isVault && !isAdultVerified && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl animate-fadeIn">
          <div 
            className="w-full max-w-xl rounded-3xl bg-zinc-950 border border-rose-500/40 shadow-2xl shadow-rose-950/60 overflow-hidden flex flex-col relative"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Ambient background glow */}
            <div className="absolute -top-24 -right-24 w-72 h-72 bg-rose-500/15 rounded-full blur-3xl pointer-events-none" />

            {/* Header */}
            <div className="p-6 border-b border-white/5 bg-zinc-900/60 flex items-start gap-4">
              <div className="p-3 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 shrink-0 shadow-lg">
                <ShieldAlert className="w-8 h-8 animate-pulse" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40">
                    Control de Acceso • +18
                  </span>
                  <span className="text-xs font-mono text-zinc-500">Sentinel Vault Security</span>
                </div>
                <h2 className="text-lg font-bold text-white tracking-tight">
                  Bóveda Oscura // Verificación de Mayoría de Edad (+18)
                </h2>
              </div>
            </div>

            {/* Body Explanation */}
            <div className="p-6 space-y-4 text-xs text-zinc-300 max-h-[65vh] overflow-y-auto">
              {/* ¿Qué es? */}
              <div className="p-4 rounded-2xl bg-zinc-900/70 border border-white/5 space-y-2">
                <h3 className="font-semibold text-rose-300 text-sm flex items-center gap-1.5">
                  <Film className="w-4 h-4 text-rose-400" />
                  ¿Qué es Bóveda Oscura?
                </h3>
                <p className="leading-relaxed text-zinc-300">
                  Es un canal privado de Sentinel para consumo de material multimedia para adultos (+18) recopilado mediante scraping de portales abiertos (XVideos, xHamster, RedTube, Eporner HD), sin publicidad invasiva ni rastreo comercial.
                </p>
              </div>

              {/* Protocolos de Seguridad y Privacidad */}
              <div className="space-y-2">
                <h4 className="font-semibold text-zinc-200 uppercase tracking-wider text-[11px] font-mono">
                  Privacidad y Seguridad Garantizadas:
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-xl bg-zinc-900/50 border border-white/5 space-y-1">
                    <span className="font-bold text-zinc-100 flex items-center gap-1">🔒 Cero Rastreo</span>
                    <p className="text-zinc-400 text-[10px] leading-tight">No se guarda historial en tu base de datos de Clarity.</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-zinc-900/50 border border-white/5 space-y-1">
                    <span className="font-bold text-zinc-100 flex items-center gap-1">👁️ Desenfoque</span>
                    <p className="text-zinc-400 text-[10px] leading-tight">Miniaturas protegidas hasta interactuar con ellas.</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-zinc-900/50 border border-white/5 space-y-1">
                    <span className="font-bold text-zinc-100 flex items-center gap-1">🚨 Pánico Inmediato</span>
                    <p className="text-zinc-400 text-[10px] leading-tight">Tecla Esc o P para camuflar la pantalla al instante.</p>
                  </div>
                </div>
              </div>

              {/* Requisito de Edad */}
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-200 text-[11px] leading-relaxed">
                <strong>Confirmación Única de Edad:</strong> Para acceder a este canal, debes confirmar que eres mayor de 18 años. <strong>Solo te lo pediremos esta única vez</strong> para tu cuenta de Clarity. Podrás bloquear o desbloquear la Bóveda en cualquier momento desde los controles de seguridad.
              </div>
            </div>

            {/* Actions Footer */}
            <div className="p-5 border-t border-white/5 bg-zinc-900/60 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onSelectCategory('Noticias')}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                Soy menor / Salir a Noticias
              </button>

              <button
                type="button"
                onClick={onVerifyAdult}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-xs font-bold shadow-lg shadow-rose-950 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Soy mayor de 18 años (Confirmar y Entrar)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. PANTALLA DE DESBLOQUEO (CUANDO LA BÓVEDA ESTÁ BLOQUEADA POR EL USUARIO)  */}
      {/* ========================================================================= */}
      {isVault && isAdultVerified && isVaultLocked && (
        <div className="py-16 flex flex-col items-center justify-center text-center p-8 rounded-3xl bg-zinc-900/60 border border-white/10 backdrop-blur-xl max-w-lg mx-auto shadow-2xl space-y-5 animate-fadeIn">
          <div className="relative">
            <div className="w-16 h-16 rounded-2xl bg-zinc-800/90 border border-rose-500/30 flex items-center justify-center text-rose-400 shadow-lg shadow-rose-950/50">
              <Lock className="w-8 h-8 animate-pulse text-rose-400" />
            </div>
            <span className="absolute -top-1 -right-1 w-3 h-3 bg-rose-500 rounded-full" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-white tracking-tight flex items-center justify-center gap-2">
              Bóveda Oscura Bloqueada
            </h2>
            <p className="text-xs text-zinc-400 max-w-sm leading-relaxed">
              Este canal se encuentra protegido contra miradas curiosas. Haz clic en desbloquear para acceder a tus contenidos.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full pt-2">
            <button
              type="button"
              onClick={() => onSelectCategory('Noticias')}
              className="w-full sm:flex-1 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold transition-colors"
            >
              Volver a Noticias
            </button>
            <button
              type="button"
              onClick={onUnlockVault}
              className="w-full sm:flex-1 px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-xs font-bold shadow-lg shadow-rose-950 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>Desbloquear Bóveda</span>
            </button>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-center gap-3 text-sm">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">Aviso de conexión en vivo</p>
            <p className="text-xs text-rose-400/80 font-mono mt-0.5">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Grilla Asimétrica Bento Box (Solo si no está en Bóveda bloqueada o no verificada) */}
      {!(isVault && (!isAdultVerified || isVaultLocked)) && (
        <section className="pt-2">
          {loading ? (
            <div className="py-24 flex flex-col items-center justify-center gap-3">
              <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-mono text-zinc-400">
                {isAll ? 'Cargando tu colección con Me Gusta...' : `Sintonizando canal en vivo: ${activeCategory}...`}
              </p>
            </div>
          ) : displayedItems.length === 0 ? (
            <div className="py-20 flex flex-col items-center justify-center text-center p-8 rounded-3xl bg-zinc-900/40 border border-white/5 backdrop-blur-md">
              <div className="w-14 h-14 rounded-2xl bg-zinc-800/80 border border-zinc-700/50 flex items-center justify-center text-zinc-400 mb-4 shadow-inner">
                <SearchX className="w-7 h-7 text-zinc-500" />
              </div>

              <h3 className="text-lg font-semibold text-zinc-200 mb-1">
                {isAll ? 'No tienes elementos guardados con Me Gusta' : 'No se encontraron artículos'}
              </h3>

              <p className="text-sm text-zinc-400 max-w-md mb-5 leading-relaxed">
                {isAll 
                  ? 'Navega por Pastelería, MTB, Tecnología o Bóveda Oscura y haz clic en "❤️ Me gusta" en cualquier tarjeta para guardarla aquí y acceder a su enlace directo en cualquier momento.' 
                  : searchQuery
                    ? `No hay artículos que coincidan con "${searchQuery}".`
                    : 'No se recibieron elementos del servidor en este momento con los filtros seleccionados.'}
              </p>

              {isAll ? (
                <button
                  type="button"
                  onClick={() => onSelectCategory('Laboratorio (Pastelería)')}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-all flex items-center gap-2"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Explorar recetas de Pastelería
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => loadActiveChannel()}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/25 transition-all flex items-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reintentar conexión
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 auto-rows-fr">
              {displayedItems.map((item, index) => {
                const isFeatured = index === 0;
                const itemUrl = item.url || item.url_origen;
                const isSaved = savedUrls.has(itemUrl);

                return (
                  <div
                    key={item.id || itemUrl || index}
                    className={
                      isFeatured 
                        ? "col-span-1 sm:col-span-2 md:col-span-2 md:row-span-2" 
                        : "col-span-1"
                    }
                  >
                    <FeedCard
                      item={item}
                      privacyBlur={privacyBlur}
                      isFeatured={isFeatured}
                      isSaved={isSaved}
                      onToggleSave={handleToggleSave}
                      onOpenReader={(it) => {
                        setSelectedReaderItem(it);
                        setReaderModalOpen(true);
                      }}
                      onOpenVideo={(it) => {
                        setSelectedVideoItem(it);
                        setVideoModalOpen(true);
                      }}
                      onEditNotes={handleOpenNoteEditor}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Botón Flotante Permanente de Pánico Rápido (En Bóveda Oscura activa) */}
      {isVault && isAdultVerified && !isVaultLocked && (
        <button
          type="button"
          onClick={handleTriggerPanic}
          className="fixed bottom-8 right-8 z-50 px-4 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-2.5 shadow-2xl shadow-rose-950 border-2 border-rose-400 backdrop-blur-xl animate-pulse hover:animate-none transition-all hover:scale-105 active:scale-95 cursor-pointer"
          title="Pánico Inmediato: Camufla la pantalla y cambia a noticias (Teclas: ESC, Espacio, P, F2)"
        >
          <AlertTriangle className="w-4 h-4 text-white" />
          <span>🚨 PÁNICO [ESC / P]</span>
        </button>
      )}

      {/* Pantalla de Camuflaje Ultrarrápida (Modo Pánico) */}
      {isCamouflaged && (
        <div 
          className="fixed inset-0 z-[9999] bg-white text-zinc-900 flex flex-col font-sans select-none animate-fadeIn cursor-default"
          onClick={() => setIsCamouflaged(false)}
        >
          {/* Top fake Google Docs / Spreadsheet header */}
          <div className="h-14 border-b border-zinc-200 px-6 flex items-center justify-between bg-zinc-50 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded bg-emerald-600 flex items-center justify-center text-white font-bold text-sm shadow-sm">
                📊
              </div>
              <div>
                <h2 className="text-sm font-semibold text-zinc-800 flex items-center gap-2">
                  Planilla Presupuestaria Consolidada Q4 2026.xlsx
                  <span className="text-[10px] font-normal px-2 py-0.5 rounded bg-zinc-200 text-zinc-700">Solo lectura</span>
                </h2>
                <p className="text-[11px] text-zinc-500">Guardado automáticamente en Google Drive • Última edición hace 2 minutos</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-medium">
                ✓ Sincronizado
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsCamouflaged(false);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-all cursor-pointer shadow-md"
                title="Presiona Esc o haz clic para volver"
              >
                Volver a Sentinel (Esc)
              </button>
            </div>
          </div>

          {/* Realistic Spreadsheet Document */}
          <div className="flex-1 p-6 overflow-auto bg-zinc-100 font-mono text-xs space-y-4">
            <div className="bg-white rounded-xl border border-zinc-200 p-6 shadow-sm space-y-4 max-w-5xl mx-auto">
              <div className="flex justify-between items-center border-b pb-4">
                <div>
                  <h3 className="font-bold text-base text-zinc-800 font-sans tracking-tight">AUDITORÍA FINANCIERA • BALANCE GENERAL 2026</h3>
                  <p className="text-zinc-500 font-sans text-xs">Sistema Clarity v2.4 • Reporte oficial de flujo de caja</p>
                </div>
                <div className="text-right font-sans text-xs text-zinc-500">
                  <span>Período: Noviembre 2026</span>
                  <div className="text-emerald-600 font-semibold text-sm font-mono">+12.4% vs Mes Anterior</div>
                </div>
              </div>

              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b text-zinc-500 text-[11px] uppercase tracking-wider">
                    <th className="py-2.5">Ref.</th>
                    <th className="py-2.5">Centro de Costo / Concepto</th>
                    <th className="py-2.5">Regla 50/30/20</th>
                    <th className="py-2.5 text-right">Presupuesto</th>
                    <th className="py-2.5 text-right">Ejecutado</th>
                    <th className="py-2.5 text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-zinc-700">
                  <tr>
                    <td className="py-2.5 text-zinc-400">#081</td>
                    <td className="py-2.5 font-medium">Honorarios Profesionales / Salario</td>
                    <td className="py-2.5 text-blue-600 font-sans font-medium">Ingresos</td>
                    <td className="py-2.5 text-right">$1.800.000</td>
                    <td className="py-2.5 text-right font-semibold text-emerald-600">+$1.850.000</td>
                    <td className="py-2.5 text-right text-emerald-600 font-sans text-[11px]">Auditado</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-zinc-400">#082</td>
                    <td className="py-2.5 font-medium">Vivienda, Servicios Básicos e Internet</td>
                    <td className="py-2.5 text-amber-600 font-sans font-medium">50% Necesidades</td>
                    <td className="py-2.5 text-right">$450.000</td>
                    <td className="py-2.5 text-right font-semibold text-rose-600">-$420.000</td>
                    <td className="py-2.5 text-right text-zinc-500 font-sans text-[11px]">Pagado</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-zinc-400">#083</td>
                    <td className="py-2.5 font-medium">Alimentos, Salud y Seguros Médicos</td>
                    <td className="py-2.5 text-amber-600 font-sans font-medium">50% Necesidades</td>
                    <td className="py-2.5 text-right">$300.000</td>
                    <td className="py-2.5 text-right font-semibold text-rose-600">-$285.000</td>
                    <td className="py-2.5 text-right text-zinc-500 font-sans text-[11px]">En orden</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 text-zinc-400">#084</td>
                    <td className="py-2.5 font-medium">Aporte Cartera Indexada S&P 500</td>
                    <td className="py-2.5 text-purple-600 font-sans font-medium">20% Inversión F.I.R.E.</td>
                    <td className="py-2.5 text-right">$350.000</td>
                    <td className="py-2.5 text-right font-semibold text-blue-600">+$370.000</td>
                    <td className="py-2.5 text-right text-blue-600 font-sans text-[11px]">Liquidado</td>
                  </tr>
                </tbody>
              </table>

              <div className="pt-4 border-t border-zinc-200 text-[11px] text-zinc-400 flex justify-between items-center font-sans">
                <span>Certificado de auditoría financiera generado por Clarity Platform.</span>
                <span className="text-zinc-600 font-medium">Haz clic en cualquier punto o presiona [Esc] para regresar.</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Hub;
