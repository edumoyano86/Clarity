'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';

interface PrivacyContextType {
  isPrivate: boolean;
  togglePrivacy: () => void;
  mask: (val: string | number) => string;
}

const PrivacyContext = createContext<PrivacyContextType>({
  isPrivate: false,
  togglePrivacy: () => {},
  mask: (val) => String(val),
});

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  const [isPrivate, setIsPrivate] = useState<boolean>(false);

  useEffect(() => {
    const saved = localStorage.getItem('clarity_privacy_mode');
    if (saved === 'true') {
      setIsPrivate(true);
    }
  }, []);

  const togglePrivacy = () => {
    setIsPrivate((prev) => {
      const next = !prev;
      localStorage.setItem('clarity_privacy_mode', String(next));
      return next;
    });
  };

  const mask = (val: string | number): string => {
    if (!isPrivate) return String(val);
    return '$ ••••••';
  };

  return (
    <PrivacyContext.Provider value={{ isPrivate, togglePrivacy, mask }}>
      {children}
    </PrivacyContext.Provider>
  );
}

export function usePrivacy() {
  return useContext(PrivacyContext);
}

