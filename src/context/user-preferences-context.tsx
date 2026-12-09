'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { useFirestore, useUser } from '@/firebase';
import type { Investment } from '@/lib/definitions';
import {
  DOLLAR_TYPE_LABELS,
  fetchDollarRate,
  normalizeDollarType,
  type DollarType,
  type PreferredCurrency,
} from '@/lib/dollar-rate';
import {
  formatArsInPreferred,
  formatAssetAmount,
  normalizePreferredCurrency,
  type AssetNativeCurrency,
  type PortfolioCurrencyMode,
} from '@/lib/currency';

export interface UserPreferencesContextValue {
  preferredCurrency: PreferredCurrency;
  dollarType: DollarType;
  dollarLabel: string;
  dollarRate: number;
  isLoadingRate: boolean;
  formatPreferred: (amountArs: number) => string;
  formatNativeAsset: (
    amountArs: number,
    asset: Pick<Investment, 'assetType' | 'ratio' | 'symbol'>,
    mode?: PortfolioCurrencyMode
  ) => { primary: string; secondary?: string; currency: AssetNativeCurrency };
  refreshDollarRate: () => Promise<number>;
}

const DEFAULT_DOLLAR_RATE = 1450;

const FALLBACK_CONTEXT_VALUE: UserPreferencesContextValue = {
  preferredCurrency: 'ARS',
  dollarType: 'blue',
  dollarLabel: DOLLAR_TYPE_LABELS.blue,
  dollarRate: DEFAULT_DOLLAR_RATE,
  isLoadingRate: false,
  formatPreferred: (amountArs) =>
    formatArsInPreferred(amountArs, 'ARS', DEFAULT_DOLLAR_RATE),
  formatNativeAsset: (amountArs, asset, mode = 'native') =>
    formatAssetAmount(amountArs, asset, mode, DEFAULT_DOLLAR_RATE),
  refreshDollarRate: async () => DEFAULT_DOLLAR_RATE,
};

const UserPreferencesContext = createContext<UserPreferencesContextValue>(FALLBACK_CONTEXT_VALUE);

export function UserPreferencesProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const firestore = useFirestore();

  const [preferredCurrency, setPreferredCurrency] = useState<PreferredCurrency>('ARS');
  const [dollarType, setDollarType] = useState<DollarType>('blue');
  const [dollarRate, setDollarRate] = useState<number>(DEFAULT_DOLLAR_RATE);
  const [isLoadingRate, setIsLoadingRate] = useState<boolean>(false);

  useEffect(() => {
    if (!firestore || !user?.uid) {
      setPreferredCurrency('ARS');
      setDollarType('blue');
      return;
    }

    const userDocRef = doc(firestore, 'users', user.uid);
    const unsub = onSnapshot(
      userDocRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as {
          preferredCurrency?: string;
          dollarType?: string;
        };
        setPreferredCurrency(normalizePreferredCurrency(data.preferredCurrency));
        setDollarType(normalizeDollarType(data.dollarType));
      },
      (err) => {
        console.warn('No se pudieron suscribir las preferencias de moneda:', err);
      }
    );

    return () => unsub();
  }, [firestore, user?.uid]);

  const refreshDollarRate = useCallback(async () => {
    setIsLoadingRate(true);
    try {
      const rate = await fetchDollarRate(dollarType);
      if (rate > 0) {
        setDollarRate(rate);
      }
      return rate;
    } finally {
      setIsLoadingRate(false);
    }
  }, [dollarType]);

  useEffect(() => {
    let active = true;
    setIsLoadingRate(true);
    fetchDollarRate(dollarType)
      .then((rate) => {
        if (active && rate > 0) {
          setDollarRate(rate);
        }
      })
      .finally(() => {
        if (active) setIsLoadingRate(false);
      });

    return () => {
      active = false;
    };
  }, [dollarType]);

  const formatPreferred = useCallback(
    (amountArs: number) => formatArsInPreferred(amountArs, preferredCurrency, dollarRate),
    [preferredCurrency, dollarRate]
  );

  const formatNativeAsset = useCallback(
    (
      amountArs: number,
      asset: Pick<Investment, 'assetType' | 'ratio' | 'symbol'>,
      mode: PortfolioCurrencyMode = 'native'
    ) => formatAssetAmount(amountArs, asset, mode, dollarRate),
    [dollarRate]
  );

  const value = useMemo<UserPreferencesContextValue>(
    () => ({
      preferredCurrency,
      dollarType,
      dollarLabel: DOLLAR_TYPE_LABELS[dollarType],
      dollarRate,
      isLoadingRate,
      formatPreferred,
      formatNativeAsset,
      refreshDollarRate,
    }),
    [
      preferredCurrency,
      dollarType,
      dollarRate,
      isLoadingRate,
      formatPreferred,
      formatNativeAsset,
      refreshDollarRate,
    ]
  );

  return (
    <UserPreferencesContext.Provider value={value}>
      {children}
    </UserPreferencesContext.Provider>
  );
}

export function useUserPreferences(): UserPreferencesContextValue {
  return useContext(UserPreferencesContext);
}
