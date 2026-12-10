'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  Bike,
  Cpu,
  FlaskConical,
  ShieldAlert,
  BookmarkCheck,
  Radio,
  SearchX,
  Sparkles,
  Check,
  AlertCircle,
  RefreshCw,
  AlertTriangle,
  Newspaper,
  Trophy,
  ChevronDown,
  Link2,
  UserCheck,
  ExternalLink,
  X,
  VolumeX,
  History,
  Folder,
  Rss,
  type LucideIcon,
} from 'lucide-react';
import { addDoc, collection } from 'firebase/firestore';
import { useFirestore, useUser } from '@/firebase';
import { useUserPreferences } from '@/context/user-preferences-context';
import { parseDealPriceToArs } from '@/lib/wishlist-budget';
import { fetchWithFirebaseAuth } from '@/lib/sentinel/authFetch';
import {
  DEFAULT_SPEED_DIALS,
  DEFAULT_VAULT_PREFERENCES,
  exportSavedItemsJson,
  loadSentinelUserSettings,
  saveCustomFeeds,
  saveItemToStorage,
  saveSpeedDials,
  saveVaultPreferences,
  updateSavedItemMetadata,
} from '@/lib/sentinel/savedItemsService';
import {
  DEFAULT_VAULT_SECURITY,
  type VaultSecurityConfig,
} from '@/lib/sentinel/vaultSecurity';
import {
  filterVaultItemsByBlacklist,
  parseDurationToSeconds,
} from '@/lib/sentinel/vaultParsers';
import { normalizeRecipeText } from '@/lib/sentinel/pastryMatcher';
import {
  DEFAULT_TASTE_PREFERENCES,
  normalizeTasteCategory,
  scoreFeedItemsByTaste,
  selectAffinityDiscoveryTerms,
} from '@/lib/sentinel/recommendationEngine';
import type {
  CustomRssFeed,
  FeedItem,
  FollowedCreator,
  SpeedDialItem,
  VaultDurationFilter,
  VaultOrientation,
  VaultPreferences,
  VaultProviderId,
} from '@/lib/sentinel/types';
import type { LiveFeedRequestOptions } from '@/lib/sentinel/liveFetcher';
import { FeedCard } from './FeedCard';
import { useSentinelFeed } from './hooks/useSentinelFeed';
import { useSentinelPersonalization } from './hooks/useSentinelPersonalization';
import { SpeedDialDock } from './SpeedDialDock';
import { MorningBriefing } from './MorningBriefing';
import {
  NewsFilterBar,
  PASTRY_PRESET_FILTERS,
  PastryFilterBar,
  SavedCollectionBar,
  SportsFilterBar,
  type PastryPreset,
} from './ChannelFilterBars';
import { VaultControlsBar } from './VaultControlsBar';
import { VaultLockedCard } from './VaultLockedCard';
import { PanicCamouflageOverlay } from './PanicCamouflageOverlay';
import { NoteEditorModal } from './NoteEditorModal';

const ReaderModal = dynamic(() => import('./ReaderModal').then((m) => m.ReaderModal), {
  ssr: false,
});
const VideoPlayerModal = dynamic(
  () => import('./VideoPlayerModal').then((m) => m.VideoPlayerModal),
  { ssr: false }
);
const VaultPreferencesModal = dynamic(
  () => import('./VaultPreferencesModal').then((m) => m.VaultPreferencesModal),
  { ssr: false }
);
const VaultAgeGateModal = dynamic(
  () => import('./VaultAgeGateModal').then((m) => m.VaultAgeGateModal),
  { ssr: false }
);
const UrlImportModal = dynamic(
  () => import('./UrlImportModal').then((m) => m.UrlImportModal),
  { ssr: false }
);
const CustomFeedsModal = dynamic(
  () => import('./CustomFeedsModal').then((m) => m.CustomFeedsModal),
  { ssr: false }
);

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  all: BookmarkCheck,
  Todo: BookmarkCheck,
  Noticias: Newspaper,
  Deportes: Trophy,
  'Ciclismo MTB': Bike,
  Tecnología: Cpu,
  'Laboratorio (Pastelería)': FlaskConical,
  Laboratorio: FlaskConical,
  'Bóveda Oscura': ShieldAlert,
  Bóveda: ShieldAlert,
};

export interface HubProps {
  activeCategory: string;
  onSelectCategory: (catId: string) => void;
  searchQuery?: string;
  setSearchQuery?: (val: string) => void;
  onSearchChange?: (val: string) => void;
  privacyBlur: boolean;
  setPrivacyBlur: (val: boolean) => void;
  onCategoryCountsChange?: (counts: Record<string, number>) => void;
  refreshTrigger?: number;
  panicTrigger?: number;
  isAdultVerified?: boolean;
  isVaultLocked?: boolean;
  onVerifyAdult?: () => void;
  onLockVault?: () => void;
  onUnlockVault?: () => void;
  onToggleVaultEnabled?: (enabled: boolean) => void;
  onRequireAgeReverify?: () => void;
  vaultSecurity?: VaultSecurityConfig;
  onVaultSecurityChange?: (next: VaultSecurityConfig) => void;
}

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
  onUnlockVault = () => {},
  onToggleVaultEnabled,
  onRequireAgeReverify,
  vaultSecurity: propVaultSecurity,
  onVaultSecurityChange,
}: HubProps) {
  const { user } = useUser();
  const firestore = useFirestore();
  const { dollarRate } = useUserPreferences();
  const storageCtx = useMemo(
    () => ({ uid: user?.uid, firestore }),
    [user?.uid, firestore]
  );

  const [internalSearchQuery, setInternalSearchQuery] = useState('');
  const searchQuery = propSearchQuery !== undefined ? propSearchQuery : internalSearchQuery;
  const setSearchQuery = propSetSearchQuery || onSearchChange || setInternalSearchQuery;

  const [isCamouflaged, setIsCamouflaged] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [savedCategoryFilter, setSavedCategoryFilter] = useState('Todas');
  const [savedFolderFilter, setSavedFolderFilter] = useState('Todas');
  const [savedSearchQuery, setSavedSearchQuery] = useState('');
  const [savedReadFilter, setSavedReadFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [savedTagFilter, setSavedTagFilter] = useState('Todas');

  // Personalization UI filters
  const [forYouEnabled, setForYouEnabled] = useState(true);
  const [visibleFeedCount, setVisibleFeedCount] = useState(12);
  const videoOpenedAtRef = useRef<number>(0);

  // Modals state
  const [readerModalOpen, setReaderModalOpen] = useState(false);
  const [selectedReaderItem, setSelectedReaderItem] = useState<FeedItem | null>(null);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [selectedVideoItem, setSelectedVideoItem] = useState<FeedItem | null>(null);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [editingNoteItem, setEditingNoteItem] = useState<FeedItem | null>(null);
  const [noteTextInput, setNoteTextInput] = useState('');
  const [noteFolderInput, setNoteFolderInput] = useState('General');
  const [noteTagsInput, setNoteTagsInput] = useState('');
  const [noteReadStatusInput, setNoteReadStatusInput] = useState<'unread' | 'read'>('unread');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [customFeedsModalOpen, setCustomFeedsModalOpen] = useState(false);
  const [customFeeds, setCustomFeeds] = useState<CustomRssFeed[]>([]);
  const [customFeedItems, setCustomFeedItems] = useState<FeedItem[]>([]);

  // Ephemeral Vault session history: STRICTLY RAM ONLY (never localStorage/sessionStorage/Firestore)
  const [ephemeralVaultHistory, setEphemeralVaultHistory] = useState<FeedItem[]>([]);
  const [vaultHistoryCollapsed, setVaultHistoryCollapsed] = useState(false);
  const [vaultPlaylistFilter, setVaultPlaylistFilter] = useState<'live' | string>('live');

  // Unified Firestore settings (Speed Dials, Vault Prefs & Security)
  const [speedDials, setSpeedDials] = useState<SpeedDialItem[]>(DEFAULT_SPEED_DIALS);
  const [vaultPreferences, setVaultPreferences] = useState<VaultPreferences>(DEFAULT_VAULT_PREFERENCES);
  const [localVaultSecurity, setLocalVaultSecurity] = useState<VaultSecurityConfig>(DEFAULT_VAULT_SECURITY);
  const [vaultPrefsModalOpen, setVaultPrefsModalOpen] = useState(false);

  const effectiveVaultSecurity = propVaultSecurity || localVaultSecurity;

  // Channel filters
  const [newsCountry, setNewsCountry] = useState('mundial');
  const [newsTopic, setNewsTopic] = useState('general');
  const [newsLanguage, setNewsLanguage] = useState('es');
  const [newsSort, setNewsSort] = useState('interesting');

  const [sportsDiscipline, setSportsDiscipline] = useState('mtb');
  const [sportsLanguage, setSportsLanguage] = useState('es');

  const [pastryInput, setPastryInput] = useState('');
  const [pastrySearchTerm, setPastrySearchTerm] = useState('');
  const [pastrySearchMode, setPastrySearchMode] = useState<'name' | 'ingredients'>('name');
  const [activePastryFilter, setActivePastryFilter] = useState('all');
  const prevPastryHeaderQueryRef = useRef('');

  const [vaultProvider, setVaultProvider] = useState<VaultProviderId>('all');
  const [vaultActiveTopic, setVaultActiveTopic] = useState('Todos');
  const [vaultDuration, setVaultDuration] = useState<VaultDurationFilter>('all');
  const [vaultCustomSearch, setVaultCustomSearch] = useState('');
  const [vaultAppliedSearch, setVaultAppliedSearch] = useState('');

  const isAll =
    activeCategory === 'all' ||
    activeCategory === 'Todo' ||
    activeCategory === 'Colección (Guardados)';
  const isNews =
    activeCategory === 'Noticias' ||
    activeCategory === 'Tecnología' ||
    activeCategory === 'Finanzas' ||
    activeCategory === 'Economía';
  const isSports = activeCategory === 'Deportes' || activeCategory === 'Ciclismo MTB';
  const isPastryLab =
    activeCategory === 'Laboratorio' || activeCategory === 'Laboratorio (Pastelería)';
  const isVault = activeCategory === 'Bóveda' || activeCategory === 'Bóveda Oscura';

  const showToast = useCallback((msg: string, ms = 2500) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), ms);
  }, []);

  const onVaultSecurityChangeRef = useRef(onVaultSecurityChange);
  useEffect(() => {
    onVaultSecurityChangeRef.current = onVaultSecurityChange;
  }, [onVaultSecurityChange]);

  const loadSavedCollectionRef = useRef<() => Promise<FeedItem[]>>(async () => []);
  const stableLoadSavedCollection = useCallback(() => loadSavedCollectionRef.current(), []);

  useEffect(() => {
    setVisibleFeedCount(12);
  }, [activeCategory, newsCountry, newsTopic, sportsDiscipline, pastrySearchTerm, searchQuery]);

  const [appliedVaultAffinity, setAppliedVaultAffinity] = useState<string[]>([]);
  const prevVaultAffinityGateRef = useRef<string>('');

  const requestOptions: LiveFeedRequestOptions = useMemo(() => {
    if (isPastryLab) {
      return { searchTerm: pastrySearchTerm, mode: pastrySearchMode };
    }
    if (isNews) {
      return {
        country: newsCountry,
        topic: newsTopic,
        sort: newsSort,
        language: newsLanguage,
      };
    }
    if (isSports) {
      return {
        discipline: sportsDiscipline,
        language: sportsLanguage,
        sort: 'recent',
      };
    }
    if (isVault) {
      return {
        provider: vaultProvider,
        enabledProviders: vaultPreferences.enabledProviders,
        blockedTerms: vaultPreferences.blockedTerms,
        orientation: vaultPreferences.orientation,
        topic: vaultActiveTopic === 'Todos' ? '' : vaultActiveTopic,
        searchTerm: vaultAppliedSearch.trim(),
        affinityTerms: appliedVaultAffinity,
        duration: vaultDuration,
      };
    }
    return {};
  }, [
    appliedVaultAffinity,
    isNews,
    isPastryLab,
    isSports,
    isVault,
    newsCountry,
    newsLanguage,
    newsSort,
    newsTopic,
    pastrySearchMode,
    pastrySearchTerm,
    sportsDiscipline,
    sportsLanguage,
    vaultActiveTopic,
    vaultAppliedSearch,
    vaultDuration,
    vaultPreferences.blockedTerms,
    vaultPreferences.enabledProviders,
    vaultPreferences.orientation,
    vaultProvider,
  ]);

  const {
    items: liveData,
    setItems: setLiveData,
    loading,
    isLoadingMore,
    isRefreshing,
    errorMessage,
    vaultMeta,
    feedMeta,
    page,
    loadChannel,
    loadMoreVault,
    refresh,
  } = useSentinelFeed({
    activeCategory,
    isAll,
    isVault,
    vaultUnlockedAndVerified: isAdultVerified && !isVaultLocked,
    loadSavedCollection: stableLoadSavedCollection,
    requestOptions,
  });

  const {
    savedItems,
    setSavedItems,
    savedUrls,
    setSavedUrls,
    followedCreators,
    setFollowedCreators,
    tastePreferences,
    setTastePreferences,
    tasteProfile,
    loadSavedCollection,
    handleToggleSave,
    followedSourceIds,
    handleToggleFollowSource,
    handleUnfollowCreatorById,
    handleSaveBakingNotes,
    handleReadingSignal,
    handleTasteFeedback,
    handleMuteSource,
    handleUnmuteSource,
  } = useSentinelPersonalization({
    storageCtx,
    uid: user?.uid,
    activeCategory,
    isAll,
    refreshTrigger,
    setLiveData,
    showToast,
  });

  useEffect(() => {
    loadSavedCollectionRef.current = loadSavedCollection;
  }, [loadSavedCollection]);

  // Load unified Firestore user settings when UID or Firestore changes
  useEffect(() => {
    let active = true;
    loadSentinelUserSettings(storageCtx)
      .then((settings) => {
        if (!active) return;
        setSpeedDials(settings.speedDials);
        setVaultPreferences(settings.vaultPreferences);
        setLocalVaultSecurity(settings.vaultSecurity);
        onVaultSecurityChangeRef.current?.(settings.vaultSecurity);
        setFollowedCreators(settings.followedCreators || []);
        setTastePreferences(settings.tastePreferences || DEFAULT_TASTE_PREFERENCES);
        setCustomFeeds(settings.customFeeds || []);
        if (settings.vaultPreferences.provider) {
          setVaultProvider(settings.vaultPreferences.provider);
        }
        if (settings.vaultPreferences.defaultDuration) {
          setVaultDuration(settings.vaultPreferences.defaultDuration);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [setFollowedCreators, setTastePreferences, storageCtx]);

  // Fetch user custom RSS feeds when configured
  useEffect(() => {
    let active = true;
    if (!customFeeds || customFeeds.length === 0) {
      setCustomFeedItems([]);
      return;
    }
    fetchWithFirebaseAuth('/api/sentinel/custom-feeds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ feeds: customFeeds }),
    })
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((data: { items?: FeedItem[] }) => {
        if (active && Array.isArray(data.items)) {
          setCustomFeedItems(data.items);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [customFeeds, refreshTrigger]);

  // Clear RAM-only ephemeral Vault history whenever Vault locks or component unmounts
  useEffect(() => {
    if (isVaultLocked) {
      setEphemeralVaultHistory([]);
      setVaultPlaylistFilter('live');
    }
  }, [isVaultLocked]);

  useEffect(() => {
    return () => {
      setEphemeralVaultHistory([]);
    };
  }, []);

  const vaultDiscoveryTerms = useMemo(() => {
    const profileTerms = selectAffinityDiscoveryTerms(
      tasteProfile,
      'Bóveda Oscura',
      2,
      vaultPreferences.orientation,
      vaultPreferences.blockedTerms
    );
    const cleanBlocked = (vaultPreferences.blockedTerms || []).map((b) => b.toLowerCase());
    const prefTagTerms = (vaultPreferences.tags || [])
      .map((t) => t.trim())
      .filter(
        (t) =>
          Boolean(t) &&
          !cleanBlocked.some((b) => t.toLowerCase().includes(b)) &&
          (vaultPreferences.orientation !== 'Gay' ||
            !/^(?:milf|lesbiana|latina)$/i.test(t))
      );
    return Array.from(new Set([...profileTerms, ...prefTagTerms])).slice(0, 2);
  }, [tasteProfile, vaultPreferences.blockedTerms, vaultPreferences.orientation, vaultPreferences.tags]);

  useEffect(() => {
    if (!isVault || !forYouEnabled || vaultAppliedSearch.trim() || vaultActiveTopic !== 'Todos') {
      if (appliedVaultAffinity.length > 0) setAppliedVaultAffinity([]);
      prevVaultAffinityGateRef.current = '';
      return;
    }

    const gateKey = `${forYouEnabled}:${vaultPreferences.orientation || 'Todo'}:${refreshTrigger || 0}:${vaultDiscoveryTerms.join('|')}`;
    if (prevVaultAffinityGateRef.current !== gateKey) {
      prevVaultAffinityGateRef.current = gateKey;
      setAppliedVaultAffinity(vaultDiscoveryTerms);
    }
  }, [
    appliedVaultAffinity.length,
    forYouEnabled,
    isVault,
    refreshTrigger,
    vaultActiveTopic,
    vaultAppliedSearch,
    vaultDiscoveryTerms,
    vaultPreferences.orientation,
  ]);

  // Panic handler
  const handleTriggerPanic = useCallback(() => {
    setIsCamouflaged(true);
    try {
      document.querySelectorAll('video, audio').forEach((el) => {
        const media = el as HTMLMediaElement;
        media.pause();
        media.currentTime = 0;
      });
    } catch {}

    setVideoModalOpen(false);
    setSelectedVideoItem(null);
    setReaderModalOpen(false);
    setEphemeralVaultHistory([]);
    setVaultPlaylistFilter('live');
    setPrivacyBlur(true);
    onSelectCategory('Noticias');

    const prevTitle = document.title;
    document.title = 'Documentos - Google Drive';
    setTimeout(() => {
      document.title = prevTitle || 'Clarity';
    }, 30000);

    setVaultCustomSearch('');
    setSearchQuery('');
    showToast('🚨 Modo Pánico: Camuflaje total activado', 3000);
  }, [setPrivacyBlur, onSelectCategory, setSearchQuery, showToast]);

  useEffect(() => {
    if (panicTrigger && panicTrigger > 0) {
      handleTriggerPanic();
    }
  }, [panicTrigger, handleTriggerPanic]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (isCamouflaged) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setIsCamouflaged(false);
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleTriggerPanic();
        return;
      }

      if (!isTyping) {
        if (
          (isVault && (e.key === ' ' || e.code === 'Space')) ||
          e.key === 'p' ||
          e.key === 'P' ||
          e.key === 'q' ||
          e.key === 'Q' ||
          e.key === 'F2' ||
          e.key === 'F4'
        ) {
          e.preventDefault();
          e.stopPropagation();
          handleTriggerPanic();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isVault, handleTriggerPanic, isCamouflaged]);

  // Trigger channel loads & Header search debounce for Vault and Pastry Lab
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

    if (isPastryLab) {
      const q = (searchQuery || '').trim();
      const prevQ = prevPastryHeaderQueryRef.current;
      if (q !== prevQ) {
        const timer = setTimeout(() => {
          prevPastryHeaderQueryRef.current = q;
          if (q) {
            setPastryInput(q);
            setPastrySearchTerm(q);
            setActivePastryFilter('');
          } else if (prevQ && pastrySearchTerm.trim() === prevQ) {
            setPastryInput('');
            setPastrySearchTerm('');
            setActivePastryFilter('all');
          }
        }, 450);
        return () => clearTimeout(timer);
      }
    }

    void loadChannel();
  }, [
    loadChannel,
    refreshTrigger,
    isVault,
    isPastryLab,
    searchQuery,
    vaultAppliedSearch,
    pastrySearchTerm,
  ]);

  // Sync top-bar Refresh button trigger
  useEffect(() => {
    if (refreshTrigger && refreshTrigger > 0) {
      void loadChannel({ forceRefresh: true, silent: true });
    }
  }, [refreshTrigger, loadChannel]);

  // Speed Dial handlers synced to Firestore
  const handleAddDial = async (dial: SpeedDialItem) => {
    const updated = [...speedDials, dial];
    setSpeedDials(updated);
    await saveSpeedDials(updated, storageCtx);
    showToast(`Enlace "${dial.name}" añadido al Ultra-Administrador`);
  };

  const handleDeleteDial = async (dialId: string) => {
    const updated = speedDials.filter((d) => d.id !== dialId);
    setSpeedDials(updated);
    await saveSpeedDials(updated, storageCtx);
    showToast('Enlace eliminado', 2000);
  };

  const handleResetDials = async () => {
    setSpeedDials(DEFAULT_SPEED_DIALS);
    await saveSpeedDials(DEFAULT_SPEED_DIALS, storageCtx);
    showToast('Accesos directos restaurados');
  };

  // Pastry filters
  const handleSearchPastry = (
    termToSearch?: string,
    modeOverride?: 'name' | 'ingredients'
  ) => {
    const raw = termToSearch !== undefined ? termToSearch : pastryInput;
    const term = raw.trim();
    if (modeOverride) {
      setPastrySearchMode(modeOverride);
    }
    setPastryInput(term);
    setPastrySearchTerm(term);
    if (!term) {
      setActivePastryFilter('all');
    } else {
      const matchedPreset = PASTRY_PRESET_FILTERS.find(
        (p) => (p.term || '').toLowerCase() === term.toLowerCase()
      );
      setActivePastryFilter(matchedPreset ? matchedPreset.id : '');
    }
    if (searchQuery) {
      prevPastryHeaderQueryRef.current = '';
      setSearchQuery('');
    }
  };

  const handlePastryPresetFilter = (preset: PastryPreset) => {
    setActivePastryFilter(preset.id);
    setPastrySearchMode('name');
    const nextTerm = preset.id === 'all' || !preset.term ? '' : preset.term;
    setPastryInput(nextTerm);
    setPastrySearchTerm(nextTerm);
    if (searchQuery) {
      prevPastryHeaderQueryRef.current = '';
      setSearchQuery('');
    }
  };

  // Vault orientation synced directly to Firestore
  const handleVaultOrientationChange = (orientation: VaultOrientation) => {
    if (
      orientation === 'Gay' &&
      ['Milf', 'Lesbiana', 'Latina', 'Creampie', 'Cosplay', 'Japonesa'].includes(vaultActiveTopic)
    ) {
      setVaultActiveTopic('Todos');
    } else if (
      orientation !== 'Gay' &&
      ['Twink', 'Daddy', 'Oso', 'Latino', 'Musculoso', 'Bareback'].includes(vaultActiveTopic)
    ) {
      setVaultActiveTopic('Todos');
    }
    const updated: VaultPreferences = {
      ...vaultPreferences,
      orientation,
    };
    setVaultPreferences(updated);
    void saveVaultPreferences(updated, storageCtx);
  };

  // Note editor handlers
  const handleOpenNoteEditor = (item: FeedItem) => {
    setEditingNoteItem(item);
    setNoteTextInput(item.notes || '');
    setNoteFolderInput(item.folder || 'General');
    setNoteTagsInput(Array.isArray(item.tags) ? item.tags.join(', ') : '');
    setNoteReadStatusInput(item.readStatus === 'read' ? 'read' : 'unread');
    setNoteModalOpen(true);
  };

  const handleSaveNoteSubmit = async () => {
    if (!editingNoteItem) return;
    const url = editingNoteItem.url || editingNoteItem.url_origen;
    if (!url) return;

    const cleanFolder = noteFolderInput.trim() || 'General';
    const cleanTags = Array.from(
      new Set(
        noteTagsInput
          .split(',')
          .map((t) => t.trim().replace(/^#+/, '').slice(0, 32))
          .filter(Boolean)
      )
    ).slice(0, 20);

    await updateSavedItemMetadata(
      url,
      {
        notes: noteTextInput,
        folder: cleanFolder,
        tags: cleanTags,
        readStatus: noteReadStatusInput,
      },
      storageCtx
    );

    const patchFields = {
      notes: noteTextInput,
      folder: cleanFolder,
      tags: cleanTags,
      readStatus: noteReadStatusInput,
    };

    setSavedItems((prev) =>
      prev.map((i) => ((i.url || i.url_origen) === url ? { ...i, ...patchFields } : i))
    );
    setLiveData((prev) =>
      prev.map((i) => ((i.url || i.url_origen) === url ? { ...i, ...patchFields } : i))
    );

    setNoteModalOpen(false);
    showToast('📝 Nota, etiquetas y carpeta guardadas');
  };

  const handleToggleReadStatus = async (item: FeedItem) => {
    const url = item.url || item.url_origen;
    if (!url) return;
    const nextStatus: 'unread' | 'read' = item.readStatus === 'read' ? 'unread' : 'read';
    await updateSavedItemMetadata(url, { readStatus: nextStatus }, storageCtx);
    setSavedItems((prev) =>
      prev.map((i) => ((i.url || i.url_origen) === url ? { ...i, readStatus: nextStatus } : i))
    );
    setLiveData((prev) =>
      prev.map((i) => ((i.url || i.url_origen) === url ? { ...i, readStatus: nextStatus } : i))
    );
    showToast(nextStatus === 'read' ? '✅ Marcado como Leído' : '🕒 Marcado como Pendiente', 1800);
  };

  const handleSaveCustomFeeds = async (nextFeeds: CustomRssFeed[]) => {
    const saved = await saveCustomFeeds(nextFeeds, storageCtx);
    setCustomFeeds(saved);
    showToast(`📡 Fuentes RSS actualizadas (${saved.length})`);
  };

  const handleSelectFollowedCreator = (creator: FollowedCreator) => {
    const targetBucket = normalizeTasteCategory(creator.category);
    if (targetBucket === 'vault') {
      if (activeCategory !== 'Bóveda Oscura') onSelectCategory('Bóveda Oscura');
      setVaultActiveTopic('');
      setVaultCustomSearch(creator.queryTerm);
      setVaultAppliedSearch(creator.queryTerm);
      setSearchQuery(creator.queryTerm);
    } else if (targetBucket === 'pastry') {
      if (activeCategory !== 'Laboratorio (Pastelería)') {
        onSelectCategory('Laboratorio (Pastelería)');
      }
      handleSearchPastry(creator.queryTerm, 'name');
    } else {
      if (isAll || isVault || isPastryLab) {
        onSelectCategory('Noticias');
      }
      setSearchQuery(creator.queryTerm);
    }
  };

  const handleSendDealToWishlist = async (item: FeedItem) => {
    if (!firestore || !user?.uid) {
      showToast('Inicia sesión para guardar deseos en Clarity', 2500);
      return;
    }

    const estimatedPrice = parseDealPriceToArs(item.price, dollarRate);
    try {
      await addDoc(collection(firestore, 'users', user.uid, 'wishlist'), {
        title: (item.title || 'Oferta de Sentinel').slice(0, 140),
        estimatedPrice,
        priority: 'media',
        category: 'Sentinel Ofertas',
        url: item.url || item.url_origen || '',
        notes: item.merchant
          ? `Detectado en ${item.merchant} (${item.price || 'Ver precio en enlace'})`
          : item.description?.slice(0, 180) || '',
        completed: false,
        createdAt: Date.now(),
      });
      showToast(`✨ Agregado "${item.title.slice(0, 35)}" a tu Lista de Deseos`, 3000);
    } catch (err) {
      console.error('Error enviando oferta a Deseos:', err);
      showToast('No se pudo agregar a la Lista de Deseos', 2500);
    }
  };

  const handleImportUrl = async (item: FeedItem, openImmediately: boolean) => {
    const savedRecord = await saveItemToStorage(item, storageCtx);
    const itemUrl = savedRecord.url || savedRecord.url_origen || '';
    if (itemUrl) {
      setSavedUrls((prev) => new Set([...prev, itemUrl]));
    }
    setSavedItems((prev) => [savedRecord, ...prev]);
    if (isAll) {
      setLiveData((prev) => [savedRecord, ...prev]);
    }
    showToast(`🔗 Guardado "${savedRecord.title}" en ${savedRecord.folder || 'General'}`);

    if (openImmediately) {
      if (savedRecord.category === 'Bóveda Oscura') {
        setSelectedVideoItem(savedRecord);
        setVideoModalOpen(true);
      } else {
        setSelectedReaderItem(savedRecord);
        setReaderModalOpen(true);
      }
    }
  };

  const availableFolders = useMemo(() => {
    const folders = new Set<string>();
    for (const item of savedItems) {
      folders.add(item.folder?.trim() || 'General');
    }
    return Array.from(folders);
  }, [savedItems]);

  const availableTags = useMemo(() => {
    const tags = new Set<string>();
    for (const item of savedItems) {
      if (Array.isArray(item.tags)) {
        for (const t of item.tags) {
          const clean = String(t || '').trim();
          if (clean) tags.add(clean);
        }
      }
    }
    return Array.from(tags);
  }, [savedItems]);

  const vaultSavedPlaylists = useMemo(() => {
    const folders = new Set<string>();
    for (const item of savedItems) {
      if (item.category === 'Bóveda Oscura') {
        folders.add(item.folder?.trim() || 'General');
      }
    }
    return Array.from(folders);
  }, [savedItems]);

  const activeCategoryFollows = useMemo(() => {
    if (isAll) return followedCreators;
    const activeBucket = normalizeTasteCategory(activeCategory);
    return followedCreators.filter(
      (c) => normalizeTasteCategory(c.category) === activeBucket
    );
  }, [activeCategory, followedCreators, isAll]);

  useEffect(() => {
    if (onCategoryCountsChange) {
      onCategoryCountsChange({
        all: savedItems.length,
      });
    }
  }, [savedItems.length, onCategoryCountsChange]);

  const ActiveIcon = CATEGORY_ICONS[activeCategory] || Radio;

  const combinedSourceItems = useMemo(() => {
    if (isAll || isVault || customFeedItems.length === 0) return liveData;
    const activeBucket = normalizeTasteCategory(activeCategory);
    const matchingCustom = customFeedItems.filter((cf) => {
      if (isNews && ['Noticias', 'Tecnología', 'Finanzas', 'Economía'].includes(cf.category)) {
        return true;
      }
      return normalizeTasteCategory(cf.category) === activeBucket;
    });
    if (matchingCustom.length === 0) return liveData;
    const seenUrls = new Set(liveData.map((it) => (it.url || it.url_origen || '').toLowerCase()));
    const extras = matchingCustom.filter(
      (cf) => !seenUrls.has((cf.url || cf.url_origen || '').toLowerCase())
    );
    return [...extras.slice(0, 8), ...liveData];
  }, [activeCategory, customFeedItems, isAll, isNews, isVault, liveData]);

  const searchTerm = (searchQuery || '').trim().toLowerCase();
  const savedSearchNorm = savedSearchQuery.trim().toLowerCase();
  const filteredItems = useMemo(() => {
    if (isVault && vaultPlaylistFilter !== 'live') {
      const playlistItems = savedItems.filter(
        (item) =>
          item.category === 'Bóveda Oscura' &&
          (item.folder?.trim() || 'General').toLowerCase() === vaultPlaylistFilter.toLowerCase()
      );
      return filterVaultItemsByBlacklist(playlistItems, vaultPreferences.blockedTerms || []);
    }

    const baseFiltered = combinedSourceItems.filter((item) => {
      if (isAll && savedCategoryFilter !== 'Todas') {
        const cat = item.category || '';
        if (!cat.toLowerCase().includes(savedCategoryFilter.toLowerCase())) return false;
      }

      if (isAll && savedFolderFilter !== 'Todas') {
        const folderName = (item.folder || 'General').toLowerCase();
        if (folderName !== savedFolderFilter.toLowerCase()) return false;
      }

      if (isAll && savedReadFilter !== 'all') {
        const status = item.readStatus === 'read' ? 'read' : 'unread';
        if (status !== savedReadFilter) return false;
      }

      if (isAll && savedTagFilter !== 'Todas') {
        const hasTag =
          Array.isArray(item.tags) &&
          item.tags.some((t) => String(t).toLowerCase() === savedTagFilter.toLowerCase());
        if (!hasTag) return false;
      }

      if (isAll && savedSearchNorm) {
        const fullSavedText = [
          item.title || '',
          item.description || '',
          item.notes || '',
          item.source_name || '',
          item.folder || '',
          ...(Array.isArray(item.tags) ? item.tags : []),
          ...(Array.isArray(item.content_paragraphs) ? item.content_paragraphs.slice(0, 12) : []),
        ]
          .join(' ')
          .toLowerCase();
        if (!fullSavedText.includes(savedSearchNorm)) return false;
      }

      if (isVault) {
        if (vaultDuration !== 'all') {
          const sec = item.duration_sec || parseDurationToSeconds(item.badge);
          if (sec > 0) {
            if (vaultDuration === 'short' && sec >= 600) return false;
            if (vaultDuration === 'medium' && (sec < 600 || sec > 1200)) return false;
            if (vaultDuration === 'long' && sec <= 1200) return false;
          }
        }
        if (vaultProvider !== 'all') {
          const src = (item.source_name || '').toLowerCase();
          if (!src.includes(vaultProvider)) return false;
        }
        return true;
      }

      if (!searchTerm) return true;
      if (isPastryLab) {
        if (searchTerm === pastrySearchTerm.trim().toLowerCase()) {
          return true;
        }
        const normNeedle = normalizeRecipeText(searchTerm);
        const normTitle = normalizeRecipeText(item.title);
        const normDesc = normalizeRecipeText(item.description);
        const normTags = Array.isArray(item.tags)
          ? normalizeRecipeText(item.tags.join(' '))
          : '';
        return (
          normTitle.includes(normNeedle) ||
          normDesc.includes(normNeedle) ||
          normTags.includes(normNeedle)
        );
      }
      const titleMatch = item.title ? item.title.toLowerCase().includes(searchTerm) : false;
      const sourceMatch = item.source_name ? item.source_name.toLowerCase().includes(searchTerm) : false;
      const tagMatch = Array.isArray(item.tags)
        ? item.tags.some((t) => typeof t === 'string' && t.toLowerCase().includes(searchTerm))
        : false;
      const notesMatch = item.notes ? item.notes.toLowerCase().includes(searchTerm) : false;
      return titleMatch || sourceMatch || tagMatch || notesMatch;
    });

    const blacklistedChecked = isVault
      ? filterVaultItemsByBlacklist(baseFiltered, vaultPreferences.blockedTerms || [])
      : baseFiltered;

    if (!isAll && forYouEnabled) {
      return scoreFeedItemsByTaste(
        blacklistedChecked,
        tasteProfile,
        activeCategory,
        vaultPreferences.blockedTerms || [],
        { ignoreMutedSources: isVault && vaultProvider !== 'all' }
      );
    }
    return blacklistedChecked;
  }, [
    activeCategory,
    combinedSourceItems,
    forYouEnabled,
    isAll,
    isPastryLab,
    isVault,
    pastrySearchTerm,
    savedCategoryFilter,
    savedFolderFilter,
    savedItems,
    savedReadFilter,
    savedSearchNorm,
    savedTagFilter,
    searchTerm,
    tasteProfile,
    vaultDuration,
    vaultPlaylistFilter,
    vaultPreferences.blockedTerms,
    vaultProvider,
  ]);

  const displayedItems = useMemo(() => {
    if (isAll || isVault) return filteredItems;
    return filteredItems.slice(0, visibleFeedCount);
  }, [filteredItems, isAll, isVault, visibleFeedCount]);

  const hasMoreStaticFeed = !isAll && !isVault && filteredItems.length > visibleFeedCount;

  const modalSavedCheck = (target: FeedItem | null) => {
    if (!target) return false;
    const url = target.url || target.url_origen;
    return url ? savedUrls.has(url) : false;
  };

  return (
    <div className="w-full min-w-0 space-y-6">
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-2xl bg-zinc-900 border border-white/20 text-white text-xs font-semibold shadow-2xl backdrop-blur-xl flex items-center gap-2 animate-bounce">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      <MorningBriefing
        onSelectCategory={onSelectCategory}
        onOpenItem={(item) => {
          setSelectedReaderItem(item);
          setReaderModalOpen(true);
        }}
      />

      {/* Dynamic Banner Header */}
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
              {feedMeta && !isAll && (
                <span className="text-[10px] text-zinc-400 ml-1">
                  ({feedMeta.sourcesOk}/{feedMeta.totalSources} fuentes
                  {feedMeta.cached ? ' • caché' : ` • ${feedMeta.durationMs}ms`})
                </span>
              )}
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
              {isAll ? '❤️ Mis Artículos & Recetas Guardadas' : 'Sentinel Live Aggregator'}
            </h2>

            <p className="text-sm text-zinc-400 leading-relaxed">
              {isAll
                ? 'Tu repositorio privado sincronizado en Firestore. Guarda recetas con lista de ingredientes, añade notas personales y exporta tu colección en JSON.'
                : 'Consumo en tiempo real servido vía BFF seguro con lector in-app sin publicidad, reproductor flotante y botón de pánico.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {tasteProfile.totalSignals > 0 && !isAll && (
              <button
                type="button"
                onClick={() => {
                  const next = !forYouEnabled;
                  setForYouEnabled(next);
                  if (next && isVault && !vaultAppliedSearch && vaultActiveTopic === 'Todos') {
                    setAppliedVaultAffinity(vaultDiscoveryTerms);
                  }
                }}
                className={`px-3.5 py-2.5 rounded-2xl border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  forYouEnabled
                    ? 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40 shadow-sm'
                    : 'bg-zinc-950/60 text-zinc-400 hover:text-white border-white/10'
                }`}
                title="Ordena y recomienda contenido similar a tus Me Gusta y canales seguidos"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{forYouEnabled ? 'Para Ti: Activo' : 'Para Ti: Off'}</span>
              </button>
            )}

            {!isAll && !isVault && (
              <button
                type="button"
                onClick={() => setCustomFeedsModalOpen(true)}
                className="px-3.5 py-2.5 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800 border border-white/10 text-zinc-200 text-xs font-semibold flex items-center gap-1.5 transition-all"
                title="Administrar fuentes RSS y blogs personalizados"
              >
                <Rss className="w-3.5 h-3.5 text-cyan-400" />
                <span>Mis RSS ({customFeeds.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="px-3.5 py-2.5 rounded-2xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-xs font-semibold flex items-center gap-1.5 transition-all"
              title="Importar una receta, noticia, video o enlace externo a tu colección"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Importar URL</span>
            </button>

            <div className="px-4 py-2.5 rounded-2xl bg-zinc-950/60 border border-white/5 backdrop-blur-md">
              <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block">
                {isAll ? 'Favoritos Guardados' : 'Artículos Visibles'}
              </span>
              <span className="text-lg font-bold font-mono text-zinc-100">{displayedItems.length}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                if (isVault && forYouEnabled && !vaultAppliedSearch && vaultActiveTopic === 'Todos') {
                  setAppliedVaultAffinity(vaultDiscoveryTerms);
                }
                refresh();
              }}
              disabled={isRefreshing}
              className="p-3 rounded-2xl bg-zinc-950/60 hover:bg-zinc-800 border border-white/10 text-zinc-300 hover:text-white transition-all disabled:opacity-50"
              title="Refrescar feed en vivo (saltar caché)"
            >
              <RefreshCw className={`w-4 h-4 text-cyan-400 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </section>

      <SpeedDialDock
        speedDials={speedDials}
        onAddDial={handleAddDial}
        onDeleteDial={handleDeleteDial}
        onResetDials={handleResetDials}
      />

      {activeCategoryFollows.length > 0 && (
        <section className="px-4 py-3 rounded-2xl bg-zinc-900/50 border border-white/5 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-1.5 mr-1">
            <UserCheck className="w-3.5 h-3.5" />
            Canales que sigues:
          </span>
          {activeCategoryFollows.map((creator) => (
            <div
              key={creator.id}
              className="inline-flex items-center rounded-xl bg-zinc-950/80 border border-emerald-500/25 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => handleSelectFollowedCreator(creator)}
                className="px-2.5 py-1 text-xs font-medium text-zinc-200 hover:text-emerald-300 hover:bg-emerald-500/10 transition-colors"
                title={`Filtrar / buscar publicaciones de ${creator.name}`}
              >
                @{creator.name}
              </button>
              {creator.url && (
                <a
                  href={creator.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-1.5 py-1 text-zinc-500 hover:text-cyan-300 border-l border-white/5"
                  title={`Abrir web de ${creator.name}`}
                >
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleUnfollowCreatorById(creator.id)}
                className="px-1.5 py-1 text-zinc-500 hover:text-rose-400 border-l border-white/5"
                title={`Dejar de seguir a ${creator.name}`}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </section>
      )}

      {tastePreferences.mutedSources && tastePreferences.mutedSources.length > 0 && !isAll && (
        <section className="px-4 py-2.5 rounded-2xl bg-zinc-900/40 border border-white/5 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <VolumeX className="w-3.5 h-3.5 text-zinc-500" />
            Silenciadas:
          </span>
          {tastePreferences.mutedSources.map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => void handleUnmuteSource(src)}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-zinc-950/80 border border-white/10 text-zinc-300 hover:text-emerald-300 hover:border-emerald-500/40 transition-colors"
              title={`Reactivar ${src}`}
            >
              <span>{src}</span>
              <X className="w-3 h-3" />
            </button>
          ))}
        </section>
      )}

      {isNews && (
        <NewsFilterBar
          newsCountry={newsCountry}
          onCountryChange={setNewsCountry}
          newsTopic={newsTopic}
          onTopicChange={setNewsTopic}
          newsLanguage={newsLanguage}
          onLanguageChange={setNewsLanguage}
          newsSort={newsSort}
          onSortChange={setNewsSort}
          customFeedsCount={customFeeds.length}
          onOpenCustomFeeds={() => setCustomFeedsModalOpen(true)}
        />
      )}

      {isSports && (
        <SportsFilterBar
          sportsDiscipline={sportsDiscipline}
          onDisciplineChange={setSportsDiscipline}
          sportsLanguage={sportsLanguage}
          onLanguageChange={setSportsLanguage}
        />
      )}

      {isPastryLab && (
        <PastryFilterBar
          pastryInput={pastryInput}
          onInputChange={setPastryInput}
          pastrySearchTerm={pastrySearchTerm}
          pastrySearchMode={pastrySearchMode}
          onModeChange={setPastrySearchMode}
          activePastryFilter={activePastryFilter}
          onSelectPreset={handlePastryPresetFilter}
          onSearchSubmit={handleSearchPastry}
          onClearSearch={() => handlePastryPresetFilter(PASTRY_PRESET_FILTERS[0])}
          loading={loading}
        />
      )}

      {isVault && isAdultVerified && !isVaultLocked && (
        <>
          <VaultControlsBar
            vaultProvider={vaultProvider}
            onProviderChange={(p) => {
              setVaultPlaylistFilter('live');
              setVaultProvider(p);
            }}
            enabledProviders={vaultPreferences.enabledProviders}
            vaultOrientation={vaultPreferences.orientation || 'Todo'}
            onOrientationChange={(o) => {
              setVaultPlaylistFilter('live');
              handleVaultOrientationChange(o);
            }}
            vaultDuration={vaultDuration}
            onDurationChange={(d) => {
              setVaultPlaylistFilter('live');
              setVaultDuration(d);
            }}
            vaultActiveTopic={vaultActiveTopic}
            onSelectTopic={(topic) => {
              setVaultPlaylistFilter('live');
              setVaultActiveTopic(topic);
              setVaultCustomSearch('');
              setVaultAppliedSearch('');
              setSearchQuery('');
            }}
            vaultCustomSearch={vaultCustomSearch}
            onCustomSearchChange={setVaultCustomSearch}
            vaultAppliedSearch={vaultAppliedSearch}
            onSearchSubmit={(term) => {
              setVaultPlaylistFilter('live');
              setVaultActiveTopic('');
              setVaultAppliedSearch(term);
              setSearchQuery(term);
            }}
            onClearSearch={() => {
              setVaultPlaylistFilter('live');
              setVaultCustomSearch('');
              setVaultAppliedSearch('');
              setSearchQuery('');
              setVaultActiveTopic('Todos');
            }}
            onLockVault={() => {
              setEphemeralVaultHistory([]);
              setVaultPlaylistFilter('live');
              onLockVault();
            }}
            onTriggerPanic={handleTriggerPanic}
            onOpenSettings={() => setVaultPrefsModalOpen(true)}
            vaultMeta={vaultMeta}
          />

          {/* 6.2 Playlists Privadas de Bóveda */}
          {vaultSavedPlaylists.length > 0 && (
            <section className="px-4 py-2.5 rounded-2xl bg-zinc-900/50 border border-rose-500/20 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-rose-300 flex items-center gap-1.5 mr-1">
                <Folder className="w-3.5 h-3.5" />
                Playlists Privadas:
              </span>
              <button
                type="button"
                onClick={() => setVaultPlaylistFilter('live')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                  vaultPlaylistFilter === 'live'
                    ? 'bg-rose-500/25 text-rose-200 border-rose-500/40'
                    : 'bg-zinc-950/70 text-zinc-400 hover:text-white border-white/5'
                }`}
              >
                Feed en vivo
              </button>
              {vaultSavedPlaylists.map((pl) => (
                <button
                  key={pl}
                  type="button"
                  onClick={() => setVaultPlaylistFilter(pl)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                    vaultPlaylistFilter === pl
                      ? 'bg-rose-500/25 text-rose-200 border-rose-500/40'
                      : 'bg-zinc-950/70 text-zinc-400 hover:text-white border-white/5'
                  }`}
                >
                  📁 {pl}
                </button>
              ))}
            </section>
          )}

          {/* 6.3 Historial Efímero de Sesión (Solo RAM) */}
          {ephemeralVaultHistory.length > 0 && (
            <section className="px-4 py-3 rounded-2xl bg-zinc-900/60 border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setVaultHistoryCollapsed((prev) => !prev)}
                  className="text-[11px] font-mono uppercase tracking-wider text-zinc-300 flex items-center gap-1.5 hover:text-white"
                >
                  <History className="w-3.5 h-3.5 text-rose-400" />
                  <span>
                    Vistos en esta sesión ({ephemeralVaultHistory.length}) · Solo RAM (se destruye con Pánico/Bloqueo)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setEphemeralVaultHistory([])}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-rose-500/20 text-zinc-300 hover:text-rose-200 border border-white/10 text-[11px] font-semibold transition-colors"
                >
                  Limpiar ahora
                </button>
              </div>
              {!vaultHistoryCollapsed && (
                <div className="flex flex-wrap gap-2">
                  {ephemeralVaultHistory.map((hItem) => (
                    <button
                      key={hItem.url || hItem.id}
                      type="button"
                      onClick={() => {
                        videoOpenedAtRef.current = Date.now();
                        setSelectedVideoItem(hItem);
                        setVideoModalOpen(true);
                      }}
                      className="max-w-[230px] truncate px-2.5 py-1.5 rounded-xl bg-zinc-950/80 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/40 text-xs text-zinc-200 transition-colors text-left"
                      title={hItem.title}
                    >
                      ▶ {hItem.title}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {isAll && (
        <SavedCollectionBar
          savedCategoryFilter={savedCategoryFilter}
          onSelectFilter={setSavedCategoryFilter}
          savedFolderFilter={savedFolderFilter}
          availableFolders={availableFolders}
          onSelectFolder={setSavedFolderFilter}
          savedSearchQuery={savedSearchQuery}
          onSavedSearchChange={setSavedSearchQuery}
          savedReadFilter={savedReadFilter}
          onSelectReadFilter={setSavedReadFilter}
          savedTagFilter={savedTagFilter}
          availableTags={availableTags}
          onSelectTagFilter={setSavedTagFilter}
          onOpenImport={() => setImportModalOpen(true)}
          onExportJson={() => exportSavedItemsJson(user?.uid)}
        />
      )}

      <ReaderModal
        item={selectedReaderItem}
        isOpen={readerModalOpen}
        onClose={() => setReaderModalOpen(false)}
        isSaved={modalSavedCheck(selectedReaderItem)}
        savedNotes={
          selectedReaderItem
            ? savedItems.find(
                (i) => (i.url || i.url_origen) === (selectedReaderItem.url || selectedReaderItem.url_origen)
              )?.notes || selectedReaderItem.notes
            : undefined
        }
        onToggleSave={handleToggleSave}
        onSaveBakingNotes={handleSaveBakingNotes}
        onReadingSignal={handleReadingSignal}
      />

      <VideoPlayerModal
        item={selectedVideoItem}
        isOpen={videoModalOpen}
        onClose={() => {
          if (selectedVideoItem && videoOpenedAtRef.current > 0) {
            handleReadingSignal(selectedVideoItem, Date.now() - videoOpenedAtRef.current);
            videoOpenedAtRef.current = 0;
          }
          setVideoModalOpen(false);
        }}
        isSaved={modalSavedCheck(selectedVideoItem)}
        onToggleSave={handleToggleSave}
        onTriggerPanic={handleTriggerPanic}
      />

      {noteModalOpen && (
        <NoteEditorModal
          item={editingNoteItem}
          noteText={noteTextInput}
          folderText={noteFolderInput}
          tagsText={noteTagsInput}
          readStatus={noteReadStatusInput}
          existingFolders={availableFolders}
          onNoteTextChange={setNoteTextInput}
          onFolderTextChange={setNoteFolderInput}
          onTagsTextChange={setNoteTagsInput}
          onReadStatusChange={setNoteReadStatusInput}
          onClose={() => setNoteModalOpen(false)}
          onSave={handleSaveNoteSubmit}
        />
      )}

      <UrlImportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        defaultCategory={activeCategory}
        existingFolders={availableFolders}
        onImport={handleImportUrl}
      />

      <CustomFeedsModal
        isOpen={customFeedsModalOpen}
        onClose={() => setCustomFeedsModalOpen(false)}
        feeds={customFeeds}
        onSaveFeeds={handleSaveCustomFeeds}
      />

      <VaultPreferencesModal
        isOpen={vaultPrefsModalOpen}
        onClose={() => setVaultPrefsModalOpen(false)}
        onSave={(newPrefs) => {
          setVaultPreferences(newPrefs);
          if (newPrefs.provider) {
            setVaultProvider(newPrefs.provider);
          } else if (
            vaultProvider !== 'all' &&
            newPrefs.enabledProviders &&
            !newPrefs.enabledProviders.includes(vaultProvider)
          ) {
            setVaultProvider('all');
          }
        }}
        onDisableVault={() => {
          if (onToggleVaultEnabled) {
            onToggleVaultEnabled(false);
          } else {
            onLockVault();
          }
          onSelectCategory('Noticias');
        }}
        onRequireAgeReverify={() => {
          if (onRequireAgeReverify) {
            onRequireAgeReverify();
          } else {
            onLockVault();
          }
        }}
        currentPreferences={vaultPreferences}
        vaultSecurity={effectiveVaultSecurity}
        onSaveSecurity={(nextSec) => {
          setLocalVaultSecurity(nextSec);
          onVaultSecurityChange?.(nextSec);
        }}
      />

      {isVault && !isAdultVerified && (
        <VaultAgeGateModal
          onExit={() => onSelectCategory('Noticias')}
          onVerify={onVerifyAdult}
        />
      )}

      {isVault && isAdultVerified && isVaultLocked && (
        <VaultLockedCard
          onBackToNews={() => onSelectCategory('Noticias')}
          onUnlock={onUnlockVault}
          securityConfig={effectiveVaultSecurity}
        />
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

      {!(isVault && (!isAdultVerified || isVaultLocked)) && (
        <section className="pt-2 space-y-6">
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
                {isAll
                  ? 'No tienes elementos guardados con Me Gusta'
                  : isPastryLab
                    ? 'No encontramos recetas con esa búsqueda'
                    : 'No se encontraron artículos'}
              </h3>

              <p className="text-sm text-zinc-400 max-w-md mb-5 leading-relaxed">
                {isAll
                  ? 'Navega por Pastelería, MTB, Tecnología o Bóveda Oscura y haz clic en "❤️ Me gusta" en cualquier tarjeta para guardarla aquí y acceder a su enlace directo en cualquier momento.'
                  : isPastryLab && pastrySearchTerm
                    ? `No hubo coincidencias para "${pastrySearchTerm}". Prueba otro nombre, menos ingredientes o vuelve al catálogo completo de postres.`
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
              ) : isPastryLab && pastrySearchTerm ? (
                <button
                  type="button"
                  onClick={() => handlePastryPresetFilter(PASTRY_PRESET_FILTERS[0])}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-all flex items-center gap-2"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Ver todos los postres
                </button>
              ) : isVault ? (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {vaultDuration !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setVaultDuration('all')}
                      className="px-4 py-2 text-xs font-semibold rounded-xl bg-rose-500/20 text-rose-200 border border-rose-500/40 hover:bg-rose-500/30 transition-all"
                    >
                      Probar duración: Cualquiera
                    </button>
                  )}
                  {vaultProvider !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setVaultProvider('all')}
                      className="px-4 py-2 text-xs font-semibold rounded-xl bg-rose-500/15 text-rose-200 border border-rose-500/35 hover:bg-rose-500/25 transition-all"
                    >
                      Buscar en todas las páginas
                    </button>
                  )}
                  {vaultAppliedSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setVaultCustomSearch('');
                        setVaultAppliedSearch('');
                        setSearchQuery('');
                        setVaultActiveTopic('Todos');
                      }}
                      className="px-4 py-2 text-xs font-semibold rounded-xl bg-zinc-800 text-zinc-200 border border-white/10 hover:bg-zinc-700 transition-all"
                    >
                      Limpiar búsqueda
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadChannel({ forceRefresh: true })}
                    className="px-4 py-2 text-xs font-semibold rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/25 transition-all flex items-center gap-2"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reintentar conexión
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadChannel({ forceRefresh: true })}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/25 transition-all flex items-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reintentar conexión
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 auto-rows-fr">
                {displayedItems.map((item, index) => {
                  const isFeatured = index === 0;
                  const itemUrl = item.url || item.url_origen;
                  const isSaved = itemUrl ? savedUrls.has(itemUrl) : false;
                  const followId = item.source_name
                    ? `${normalizeTasteCategory(item.category)}:${item.source_name.trim().toLowerCase()}`
                    : '';

                  return (
                    <div
                      key={item.id || itemUrl || index}
                      className={
                        isFeatured
                          ? 'col-span-1 sm:col-span-2 md:col-span-2 md:row-span-2'
                          : 'col-span-1'
                      }
                    >
                      <FeedCard
                        item={item}
                        privacyBlur={privacyBlur}
                        isFeatured={isFeatured}
                        isSaved={isSaved}
                        isFollowingSource={followId ? followedSourceIds.has(followId) : false}
                        onToggleSave={handleToggleSave}
                        onToggleFollowSource={handleToggleFollowSource}
                        onOpenReader={(it) => {
                          setSelectedReaderItem(it);
                          setReaderModalOpen(true);
                        }}
                        onOpenVideo={(it) => {
                          videoOpenedAtRef.current = Date.now();
                          if (it.category === 'Bóveda Oscura') {
                            const vidUrl = it.url || it.url_origen || it.id;
                            setEphemeralVaultHistory((prev) =>
                              [it, ...prev.filter((p) => (p.url || p.url_origen || p.id) !== vidUrl)].slice(
                                0,
                                20
                              )
                            );
                          }
                          setSelectedVideoItem(it);
                          setVideoModalOpen(true);
                        }}
                        onEditNotes={handleOpenNoteEditor}
                        onToggleReadStatus={isAll ? handleToggleReadStatus : undefined}
                        onSendToWishlist={user?.uid ? handleSendDealToWishlist : undefined}
                        onTasteFeedback={(it, action) => void handleTasteFeedback(it, action)}
                        onMuteSource={(it) => void handleMuteSource(it)}
                      />
                    </div>
                  );
                })}
              </div>

              {hasMoreStaticFeed && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleFeedCount((prev) => prev + 12)}
                    className="px-6 py-3 rounded-2xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/35 text-xs font-bold flex items-center gap-2 transition-all shadow-lg"
                  >
                    <ChevronDown className="w-4 h-4" />
                    <span>
                      Cargar más resultados ({filteredItems.length - visibleFeedCount} restantes)
                    </span>
                  </button>
                </div>
              )}

              {isVault && vaultMeta?.hasMore && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => void loadMoreVault()}
                    disabled={isLoadingMore}
                    className="px-6 py-3 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/40 text-xs font-bold flex items-center gap-2 transition-all shadow-lg disabled:opacity-50"
                  >
                    <ChevronDown className={`w-4 h-4 ${isLoadingMore ? 'animate-bounce' : ''}`} />
                    <span>
                      {isLoadingMore
                        ? `Cargando página ${page + 1}...`
                        : `Cargar más videos (Página ${page + 1})`}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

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

      {isCamouflaged && <PanicCamouflageOverlay onDismiss={() => setIsCamouflaged(false)} />}
    </div>
  );
}

export default Hub;
