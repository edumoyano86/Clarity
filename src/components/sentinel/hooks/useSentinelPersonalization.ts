'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  DEFAULT_TASTE_PREFERENCES,
  buildUserTasteProfile,
  normalizeTasteCategory,
  tokenizeTasteText,
} from '@/lib/sentinel/recommendationEngine';
import {
  deleteSavedItemFromStorage,
  getSavedItems,
  loadImplicitReadSignals,
  recordImplicitReadSignal,
  saveFollowedCreators,
  saveItemToStorage,
  saveTastePreferences,
  updateSavedItemMetadata,
  type SentinelStorageContext,
} from '@/lib/sentinel/savedItemsService';
import type {
  FeedItem,
  FollowedCreator,
  ImplicitReadSignal,
  TasteFeedbackAction,
  TastePreferences,
} from '@/lib/sentinel/types';

interface UseSentinelPersonalizationParams {
  storageCtx: SentinelStorageContext;
  uid?: string | null;
  activeCategory: string;
  isAll: boolean;
  refreshTrigger?: number;
  setLiveData: Dispatch<SetStateAction<FeedItem[]>>;
  showToast: (msg: string, ms?: number) => void;
}

export function useSentinelPersonalization({
  storageCtx,
  uid,
  activeCategory,
  isAll,
  refreshTrigger,
  setLiveData,
  showToast,
}: UseSentinelPersonalizationParams) {
  const [savedItems, setSavedItems] = useState<FeedItem[]>([]);
  const [savedUrls, setSavedUrls] = useState<Set<string>>(new Set());
  const [followedCreators, setFollowedCreators] = useState<FollowedCreator[]>([]);
  const [tastePreferences, setTastePreferences] = useState<TastePreferences>(
    DEFAULT_TASTE_PREFERENCES
  );
  const [implicitSignals, setImplicitSignals] = useState<ImplicitReadSignal[]>([]);

  const loadSavedCollection = useCallback(async () => {
    try {
      const saved = await getSavedItems(storageCtx);
      setSavedItems(saved);
      setSavedUrls(
        new Set(saved.map((i) => i.url || i.url_origen).filter(Boolean) as string[])
      );
      return saved;
    } catch (e) {
      console.warn('Error cargando colección guardada:', e);
      return [];
    }
  }, [storageCtx]);

  useEffect(() => {
    void loadSavedCollection();
  }, [loadSavedCollection, refreshTrigger]);

  useEffect(() => {
    setImplicitSignals(loadImplicitReadSignals(uid));
  }, [uid]);

  const tasteProfile = useMemo(
    () =>
      buildUserTasteProfile(
        savedItems,
        followedCreators,
        tastePreferences,
        implicitSignals
      ),
    [savedItems, followedCreators, tastePreferences, implicitSignals]
  );

  const tasteProfileRef = useRef(tasteProfile);
  useEffect(() => {
    tasteProfileRef.current = tasteProfile;
  }, [tasteProfile]);

  const handleToggleSave = useCallback(
    async (item: FeedItem) => {
      const itemUrl = item.url || item.url_origen;
      if (!itemUrl) return;

      if (savedUrls.has(itemUrl)) {
        await deleteSavedItemFromStorage(itemUrl, storageCtx);
        setSavedUrls((prev) => {
          const next = new Set(prev);
          next.delete(itemUrl);
          return next;
        });
        setSavedItems((prev) => prev.filter((i) => (i.url || i.url_origen) !== itemUrl));
        if (isAll) {
          setLiveData((prev) => prev.filter((i) => (i.url || i.url_origen) !== itemUrl));
        }
        showToast('Eliminado de tu colección', 3000);
      } else {
        const savedRecord = await saveItemToStorage(item, storageCtx);
        setSavedUrls((prev) => new Set([...prev, itemUrl]));
        setSavedItems((prev) => [savedRecord, ...prev]);
        if (isAll) {
          setLiveData((prev) => [savedRecord, ...prev]);
        }
        showToast('❤️ ¡Guardado en tu Colección!', 3000);
      }
    },
    [isAll, savedUrls, setLiveData, showToast, storageCtx]
  );

  const followedSourceIds = useMemo(
    () => new Set(followedCreators.map((c) => c.id)),
    [followedCreators]
  );

  const handleToggleFollowSource = useCallback(
    async (item: FeedItem) => {
      const sourceName = (item.source_name || '').trim();
      if (!sourceName) return;

      const bucketCat = normalizeTasteCategory(item.category);
      const id = `${bucketCat}:${sourceName.toLowerCase()}`;
      const alreadyFollowing = followedSourceIds.has(id);

      let next: FollowedCreator[];
      if (alreadyFollowing) {
        next = followedCreators.filter((c) => c.id !== id);
        showToast(`Dejaste de seguir a ${sourceName}`, 2200);
      } else {
        const creator: FollowedCreator = {
          id,
          name: sourceName,
          category: item.category || activeCategory,
          queryTerm: sourceName,
          url: item.url || item.url_origen,
          created_at: new Date().toISOString(),
        };
        next = [creator, ...followedCreators.filter((c) => c.id !== id)].slice(0, 100);
        showToast(`✅ Siguiendo canal "${sourceName}"`);
      }

      setFollowedCreators(next);
      await saveFollowedCreators(next, storageCtx);
    },
    [activeCategory, followedCreators, followedSourceIds, showToast, storageCtx]
  );

  const handleUnfollowCreatorById = useCallback(
    async (creatorId: string) => {
      const next = followedCreators.filter((c) => c.id !== creatorId);
      setFollowedCreators(next);
      await saveFollowedCreators(next, storageCtx);
      showToast('Canal eliminado de seguidos', 2000);
    },
    [followedCreators, showToast, storageCtx]
  );

  const handleSaveBakingNotes = useCallback(
    async (item: FeedItem, formattedNotes: string) => {
      const url = item.url || item.url_origen;
      if (!url) return;
      if (!savedUrls.has(url)) {
        const savedRecord = await saveItemToStorage(
          { ...item, notes: formattedNotes },
          storageCtx
        );
        setSavedUrls((prev) => new Set([...prev, url]));
        setSavedItems((prev) => [savedRecord, ...prev]);
      } else {
        await updateSavedItemMetadata(url, { notes: formattedNotes }, storageCtx);
        setSavedItems((prev) =>
          prev.map((i) =>
            (i.url || i.url_origen) === url ? { ...i, notes: formattedNotes } : i
          )
        );
      }
    },
    [savedUrls, storageCtx]
  );

  const handleReadingSignal = useCallback(
    (item: FeedItem, dwellMs: number) => {
      if (dwellMs < 8000) return;
      const keywords = tokenizeTasteText(item.title).slice(0, 5);
      const next = recordImplicitReadSignal(
        {
          category: item.category || 'Noticias',
          sourceName: item.source_name,
          keywords,
          dwellMs,
          createdAt: Date.now(),
        },
        uid
      );
      setImplicitSignals(next);
    },
    [uid]
  );

  const handleTasteFeedback = useCallback(
    async (item: FeedItem, action: TasteFeedbackAction) => {
      const keywords = Array.from(
        new Set([
          ...tokenizeTasteText(item.title),
          ...(item.tags || []).flatMap((t) => tokenizeTasteText(t)),
        ])
      ).slice(0, 6);

      const entry = {
        id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action,
        category: item.category || activeCategory,
        sourceName: item.source_name,
        keywords,
        createdAt: Date.now(),
      };

      const nextPrefs: TastePreferences = {
        ...tastePreferences,
        feedback: [entry, ...(tastePreferences.feedback || [])].slice(0, 80),
      };
      setTastePreferences(nextPrefs);
      await saveTastePreferences(nextPrefs, storageCtx);
      showToast(
        action === 'more'
          ? `👍 Priorizaremos más contenido similar en "Para Ti"`
          : `👎 Mostraremos menos publicaciones como esta en "Para Ti"`,
        2500
      );
    },
    [activeCategory, showToast, storageCtx, tastePreferences]
  );

  const handleMuteSource = useCallback(
    async (item: FeedItem) => {
      const src = (item.source_name || '').trim();
      if (!src) return;
      if (
        (tastePreferences.mutedSources || []).some(
          (s) => s.toLowerCase() === src.toLowerCase()
        )
      ) {
        return;
      }
      const nextPrefs: TastePreferences = {
        ...tastePreferences,
        mutedSources: [src, ...(tastePreferences.mutedSources || [])].slice(0, 60),
      };
      setTastePreferences(nextPrefs);
      await saveTastePreferences(nextPrefs, storageCtx);
      showToast(`🔇 Fuente "${src}" silenciada`, 2400);
    },
    [showToast, storageCtx, tastePreferences]
  );

  const handleUnmuteSource = useCallback(
    async (sourceName: string) => {
      const nextPrefs: TastePreferences = {
        ...tastePreferences,
        mutedSources: (tastePreferences.mutedSources || []).filter(
          (s) => s !== sourceName
        ),
      };
      setTastePreferences(nextPrefs);
      await saveTastePreferences(nextPrefs, storageCtx);
      showToast(`🔊 Fuente "${sourceName}" reactivada`, 2200);
    },
    [showToast, storageCtx, tastePreferences]
  );

  return {
    savedItems,
    setSavedItems,
    savedUrls,
    setSavedUrls,
    followedCreators,
    setFollowedCreators,
    tastePreferences,
    setTastePreferences,
    tasteProfile,
    tasteProfileRef,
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
  };
}
