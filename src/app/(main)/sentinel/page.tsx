'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Sidebar } from '@/components/sentinel/Sidebar';
import { Header } from '@/components/sentinel/Header';
import { Hub } from '@/components/sentinel/Hub';
import { useUser, useFirestore } from '@/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { loadSentinelUserSettings } from '@/lib/sentinel/savedItemsService';
import { DEFAULT_VAULT_SECURITY, type VaultSecurityConfig } from '@/lib/sentinel/vaultSecurity';

function readScopedBool(key: string, uid: string | undefined, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const scoped = uid ? localStorage.getItem(`${key}:${uid}`) : null;
    if (scoped !== null) return scoped === 'true';
    const raw = localStorage.getItem(key);
    if (raw !== null) return raw === 'true';
  } catch {}
  return fallback;
}

function writeScopedBool(key: string, uid: string | undefined, value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    const str = String(value);
    if (uid) localStorage.setItem(`${key}:${uid}`, str);
    localStorage.setItem(key, str);
  } catch {}
}

export default function SentinelPage() {
  const { user } = useUser();
  const firestore = useFirestore();
  const uid = user?.uid;

  const [activeCategory, setActiveCategory] = useState('Noticias');
  const [searchQuery, setSearchQuery] = useState('');
  const [privacyBlur, setPrivacyBlur] = useState<boolean>(() =>
    readScopedBool('clarity_vault_privacy_blur', undefined, true)
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [panicTrigger, setPanicTrigger] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [isAdultVerified, setIsAdultVerified] = useState<boolean>(() =>
    readScopedBool('clarity_vault_adult_verified', undefined, false)
  );
  const [isVaultLocked, setIsVaultLocked] = useState<boolean>(() =>
    readScopedBool('clarity_vault_locked', undefined, false)
  );
  const [vaultSecurity, setVaultSecurity] = useState<VaultSecurityConfig>(DEFAULT_VAULT_SECURITY);

  // Support deep links like /sentinel?category=Cazador%20de%20Precios&search=Aura
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const sp = new URLSearchParams(window.location.search);
      const qCategory = sp.get('category')?.trim();
      const qSearch = sp.get('search')?.trim();
      if (qCategory) setActiveCategory(qCategory);
      if (qSearch) setSearchQuery(qSearch);
    } catch {}
  }, []);

  // Sync user security settings from authenticated Firestore profile `users/{uid}`
  useEffect(() => {
    if (!uid || !firestore) return;

    // Reset immediately to UID-scoped local cache before Firestore responds
    setIsAdultVerified(readScopedBool('clarity_vault_adult_verified', uid, false));
    setIsVaultLocked(readScopedBool('clarity_vault_locked', uid, false));
    setPrivacyBlur(readScopedBool('clarity_vault_privacy_blur', uid, true));

    getDoc(doc(firestore, 'users', uid))
      .then((snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as {
          isAdultVerified?: boolean;
          isVaultLocked?: boolean;
          sentinelPrivacyBlur?: boolean;
        };

        if (typeof data.isAdultVerified === 'boolean') {
          setIsAdultVerified(data.isAdultVerified);
          writeScopedBool('clarity_vault_adult_verified', uid, data.isAdultVerified);
        }
        if (typeof data.isVaultLocked === 'boolean') {
          setIsVaultLocked(data.isVaultLocked);
          writeScopedBool('clarity_vault_locked', uid, data.isVaultLocked);
        }
        if (typeof data.sentinelPrivacyBlur === 'boolean') {
          setPrivacyBlur(data.sentinelPrivacyBlur);
          writeScopedBool('clarity_vault_privacy_blur', uid, data.sentinelPrivacyBlur);
        }
      })
      .catch(() => {});

    loadSentinelUserSettings({ uid, firestore })
      .then((settings) => {
        setVaultSecurity(settings.vaultSecurity);
      })
      .catch(() => {});
  }, [uid, firestore]);

  const persistUserSecurityFields = useCallback(
    async (fields: Record<string, boolean>) => {
      if (!uid || !firestore) return;
      try {
        await setDoc(doc(firestore, 'users', uid), fields, { merge: true });
      } catch (e) {
        console.warn('Error al guardar estado de seguridad Sentinel en Firestore:', e);
      }
    },
    [uid, firestore]
  );

  const handleVerifyAdult = async () => {
    setIsAdultVerified(true);
    setIsVaultLocked(false);
    writeScopedBool('clarity_vault_adult_verified', uid, true);
    writeScopedBool('clarity_vault_locked', uid, false);
    await persistUserSecurityFields({ isAdultVerified: true, isVaultLocked: false });
  };

  const handleLockVault = useCallback(() => {
    setIsVaultLocked(true);
    writeScopedBool('clarity_vault_locked', uid, true);
    void persistUserSecurityFields({ isVaultLocked: true });
    if (activeCategory === 'Bóveda Oscura' || activeCategory === 'Bóveda') {
      setActiveCategory('Noticias');
    }
  }, [uid, persistUserSecurityFields, activeCategory]);

  const handleUnlockVault = useCallback(() => {
    setIsVaultLocked(false);
    writeScopedBool('clarity_vault_locked', uid, false);
    void persistUserSecurityFields({ isVaultLocked: false });
    setActiveCategory('Bóveda Oscura');
  }, [uid, persistUserSecurityFields]);

  const handleRequireAgeReverify = useCallback(() => {
    setIsAdultVerified(false);
    setIsVaultLocked(true);
    writeScopedBool('clarity_vault_adult_verified', uid, false);
    writeScopedBool('clarity_vault_locked', uid, true);
    void persistUserSecurityFields({ isAdultVerified: false, isVaultLocked: true });
  }, [uid, persistUserSecurityFields]);

  const handleToggleVaultEnabled = useCallback(
    (enabled: boolean) => {
      if (!enabled) {
        handleLockVault();
      } else {
        handleUnlockVault();
      }
    },
    [handleLockVault, handleUnlockVault]
  );

  const handleSetPrivacyBlur = useCallback(
    (nextBlur: boolean) => {
      setPrivacyBlur(nextBlur);
      writeScopedBool('clarity_vault_privacy_blur', uid, nextBlur);
      void persistUserSecurityFields({ sentinelPrivacyBlur: nextBlur });
    },
    [uid, persistUserSecurityFields]
  );

  // Auto-lock Vault on tab switch or prolonged inactivity
  useEffect(() => {
    const viewingVault =
      (activeCategory === 'Bóveda Oscura' || activeCategory === 'Bóveda') && !isVaultLocked;
    if (!viewingVault) return;

    const handleVisibilityChange = () => {
      if (document.hidden && vaultSecurity.lockOnTabHide) {
        handleLockVault();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      if (vaultSecurity.autoLockMinutes > 0) {
        idleTimer = setTimeout(() => {
          handleLockVault();
        }, vaultSecurity.autoLockMinutes * 60_000);
      }
    };

    if (vaultSecurity.autoLockMinutes > 0) {
      resetIdleTimer();
      window.addEventListener('mousemove', resetIdleTimer, { passive: true });
      window.addEventListener('keydown', resetIdleTimer);
      window.addEventListener('pointerdown', resetIdleTimer, { passive: true });
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (idleTimer) clearTimeout(idleTimer);
      window.removeEventListener('mousemove', resetIdleTimer);
      window.removeEventListener('keydown', resetIdleTimer);
      window.removeEventListener('pointerdown', resetIdleTimer);
    };
  }, [
    activeCategory,
    isVaultLocked,
    vaultSecurity.autoLockMinutes,
    vaultSecurity.lockOnTabHide,
    handleLockVault,
  ]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshTrigger((prev) => prev + 1);
    setTimeout(() => {
      setIsRefreshing(false);
    }, 700);
  };

  const isCloudSyncActive = Boolean(uid && firestore);

  return (
    <div className="w-full flex-1 min-h-[calc(100vh-2.5rem)] bg-zinc-950 text-zinc-100 flex flex-col relative overflow-hidden font-sans selection:bg-cyan-500/20 selection:text-cyan-300">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(14,165,233,0.1),rgba(255,255,255,0))] pointer-events-none" />

      <Header
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        activeCategory={activeCategory}
        onSelectCategory={setActiveCategory}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
        onTriggerPanic={() => setPanicTrigger((prev) => prev + 1)}
        isVaultLocked={isVaultLocked}
        onLockVault={handleLockVault}
        onUnlockVault={handleUnlockVault}
      />

      <div className="flex-1 flex w-full overflow-hidden relative">
        <Sidebar
          inline={true}
          activeCategory={activeCategory}
          onSelectCategory={setActiveCategory}
          categoryCounts={categoryCounts}
          privacyBlur={privacyBlur}
          onTogglePrivacyBlur={() => handleSetPrivacyBlur(!privacyBlur)}
          isCloudSyncActive={isCloudSyncActive}
          isVaultLocked={isVaultLocked}
          onLockVault={handleLockVault}
          onUnlockVault={handleUnlockVault}
        />

        <Sidebar
          inline={false}
          isOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          activeCategory={activeCategory}
          onSelectCategory={setActiveCategory}
          categoryCounts={categoryCounts}
          privacyBlur={privacyBlur}
          onTogglePrivacyBlur={() => handleSetPrivacyBlur(!privacyBlur)}
          isCloudSyncActive={isCloudSyncActive}
          isVaultLocked={isVaultLocked}
          onLockVault={handleLockVault}
          onUnlockVault={handleUnlockVault}
        />

        <div className="flex-1 w-full min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto sentinel-scrollbar relative">
          <Hub
            activeCategory={activeCategory}
            onSelectCategory={setActiveCategory}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            onSearchChange={setSearchQuery}
            privacyBlur={privacyBlur}
            setPrivacyBlur={handleSetPrivacyBlur}
            onCategoryCountsChange={setCategoryCounts}
            refreshTrigger={refreshTrigger}
            panicTrigger={panicTrigger}
            isAdultVerified={isAdultVerified}
            isVaultLocked={isVaultLocked}
            onVerifyAdult={handleVerifyAdult}
            onLockVault={handleLockVault}
            onUnlockVault={handleUnlockVault}
            onToggleVaultEnabled={handleToggleVaultEnabled}
            onRequireAgeReverify={handleRequireAgeReverify}
            vaultSecurity={vaultSecurity}
            onVaultSecurityChange={setVaultSecurity}
          />
        </div>
      </div>

      <footer className="border-t border-white/5 py-3 px-6 text-center text-xs font-mono text-zinc-600 bg-zinc-950/80">
        <span>
          SENTINEL ARCHITECTURE &copy; 2026 &bull; Multi-User BFF Scraper Hub &bull; Firestore Sync Engine
        </span>
      </footer>
    </div>
  );
}
