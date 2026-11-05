'use client';

import React, { useState, useEffect } from 'react';
import { Sidebar } from '@/components/sentinel/Sidebar';
import { Header } from '@/components/sentinel/Header';
import { Hub } from '@/components/sentinel/Hub';
import { useUser, useFirestore } from '@/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';

export default function SentinelPage() {
  const { user } = useUser();
  const firestore = useFirestore();

  const [activeCategory, setActiveCategory] = useState('Noticias');
  const [searchQuery, setSearchQuery] = useState('');
  const [privacyBlur, setPrivacyBlur] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [categoryCounts, setCategoryCounts] = useState({});
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [panicTrigger, setPanicTrigger] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // 1. Verificación de Mayor de 18 años (Se pide UNA SOLA VEZ y se recuerda permanentemente en Clarity)
  const [isAdultVerified, setIsAdultVerified] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('clarity_vault_adult_verified') === 'true';
    } catch {
      return false;
    }
  });

  // 2. Estado de Bloqueo de la Bóveda (Protegida / Desbloqueada)
  const [isVaultLocked, setIsVaultLocked] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('clarity_vault_locked') === 'true';
    } catch {
      return false;
    }
  });

  // Sincronizar verificación de edad desde Firestore si el usuario está autenticado
  useEffect(() => {
    if (user?.uid && firestore) {
      getDoc(doc(firestore, 'users', user.uid)).then((snap) => {
        if (snap.exists() && snap.data()?.isAdultVerified) {
          setIsAdultVerified(true);
          try {
            localStorage.setItem('clarity_vault_adult_verified', 'true');
          } catch {}
        }
      }).catch(() => {});
    }
  }, [user, firestore]);

  // Manejador para confirmar mayoría de 18 años (UNA SOLA VEZ)
  const handleVerifyAdult = async () => {
    setIsAdultVerified(true);
    setIsVaultLocked(false);
    try {
      localStorage.setItem('clarity_vault_adult_verified', 'true');
      localStorage.setItem('clarity_vault_locked', 'false');
    } catch {}

    if (user?.uid && firestore) {
      try {
        await setDoc(doc(firestore, 'users', user.uid), { isAdultVerified: true }, { merge: true });
      } catch (e) {
        console.warn('Error al guardar verificación en Firestore:', e);
      }
    }
  };

  // Manejador para Bloquear la Bóveda (Protección)
  const handleLockVault = () => {
    setIsVaultLocked(true);
    try {
      localStorage.setItem('clarity_vault_locked', 'true');
    } catch {}
    if (activeCategory === 'Bóveda Oscura' || activeCategory === 'Bóveda') {
      setActiveCategory('Noticias');
    }
  };

  // Manejador para Desbloquear la Bóveda
  const handleUnlockVault = () => {
    setIsVaultLocked(false);
    try {
      localStorage.setItem('clarity_vault_locked', 'false');
    } catch {}
    setActiveCategory('Bóveda Oscura');
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshTrigger((prev) => prev + 1);
    setTimeout(() => {
      setIsRefreshing(false);
    }, 700);
  };

  const isLiveSupabase = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL
  );

  return (
    <div className="w-full flex-1 min-h-[calc(100vh-2.5rem)] bg-zinc-950 text-zinc-100 flex flex-col relative overflow-hidden font-sans selection:bg-cyan-500/20 selection:text-cyan-300">
      {/* Background ambient lighting */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(14,165,233,0.1),rgba(255,255,255,0))] pointer-events-none" />

      {/* Sentinel Top Header */}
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

      {/* Main Content Area */}
      <div className="flex-1 flex w-full overflow-hidden relative">
        {/* Persistent Desktop Sub-Sidebar */}
        <Sidebar
          inline={true}
          activeCategory={activeCategory}
          onSelectCategory={setActiveCategory}
          categoryCounts={categoryCounts}
          privacyBlur={privacyBlur}
          onTogglePrivacyBlur={() => setPrivacyBlur(!privacyBlur)}
          isLiveSupabase={isLiveSupabase}
          isVaultLocked={isVaultLocked}
          onLockVault={handleLockVault}
          onUnlockVault={handleUnlockVault}
        />

        {/* Mobile / Tablet Drawer Sidebar */}
        <Sidebar
          inline={false}
          isOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          activeCategory={activeCategory}
          onSelectCategory={setActiveCategory}
          categoryCounts={categoryCounts}
          privacyBlur={privacyBlur}
          onTogglePrivacyBlur={() => setPrivacyBlur(!privacyBlur)}
          isLiveSupabase={isLiveSupabase}
          isVaultLocked={isVaultLocked}
          onLockVault={handleLockVault}
          onUnlockVault={handleUnlockVault}
        />

        {/* Central Hub View */}
        <div className="flex-1 w-full min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto sentinel-scrollbar relative">
          <Hub
            activeCategory={activeCategory}
            onSelectCategory={setActiveCategory}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            onSearchChange={setSearchQuery}
            privacyBlur={privacyBlur}
            setPrivacyBlur={setPrivacyBlur}
            onCategoryCountsChange={setCategoryCounts}
            refreshTrigger={refreshTrigger}
            panicTrigger={panicTrigger}
            isAdultVerified={isAdultVerified}
            isVaultLocked={isVaultLocked}
            onVerifyAdult={handleVerifyAdult}
            onLockVault={handleLockVault}
            onUnlockVault={handleUnlockVault}
          />
        </div>
      </div>

      {/* Minimal Footer */}
      <footer className="border-t border-white/5 py-3 px-6 text-center text-xs font-mono text-zinc-600 bg-zinc-950/80">
        <span>SENTINEL ARCHITECTURE &copy; 2026 &bull; Private Multi-Source Scraper Hub &bull; Supabase Engine</span>
      </footer>
    </div>
  );
}
