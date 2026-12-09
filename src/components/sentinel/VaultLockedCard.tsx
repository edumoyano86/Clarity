'use client';

import React, { useState } from 'react';
import { Fingerprint, KeyRound, Lock, Unlock } from 'lucide-react';
import {
  isWebAuthnPlatformSupported,
  verifyVaultBiometricPasskey,
  verifyVaultPin,
  type VaultSecurityConfig,
} from '@/lib/sentinel/vaultSecurity';

export interface VaultLockedCardProps {
  onBackToNews: () => void;
  onUnlock: () => void;
  securityConfig?: VaultSecurityConfig;
}

export function VaultLockedCard({
  onBackToNews,
  onUnlock,
  securityConfig,
}: VaultLockedCardProps) {
  const hasPin = Boolean(securityConfig?.pinHash && securityConfig?.pinSalt);
  const hasBiometrics = Boolean(
    securityConfig?.webAuthnCredentialId && isWebAuthnPlatformSupported()
  );

  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasPin) {
      onUnlock();
      return;
    }

    setChecking(true);
    setErrorMsg(null);
    try {
      const ok = await verifyVaultPin(pinInput, securityConfig);
      if (ok) {
        setPinInput('');
        onUnlock();
      } else {
        setErrorMsg('PIN incorrecto. Verifica e intenta nuevamente.');
      }
    } catch {
      setErrorMsg('No se pudo validar el PIN.');
    } finally {
      setChecking(false);
    }
  };

  const handleBiometricUnlock = async () => {
    if (!securityConfig?.webAuthnCredentialId) return;
    setChecking(true);
    setErrorMsg(null);
    try {
      const ok = await verifyVaultBiometricPasskey(securityConfig.webAuthnCredentialId);
      if (ok) {
        onUnlock();
      } else {
        setErrorMsg('No se pudo verificar tu huella o Passkey.');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Verificación biométrica cancelada.'
      );
    } finally {
      setChecking(false);
    }
  };

  return (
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
          {hasPin
            ? 'Ingresa tu PIN de seguridad o utiliza biometría para desbloquear tu canal privado.'
            : hasBiometrics
              ? 'Verifica tu identidad con huella o Passkey para acceder a tus contenidos.'
              : 'Este canal se encuentra protegido contra miradas curiosas. Haz clic en desbloquear para acceder.'}
        </p>
      </div>

      {hasPin && (
        <form onSubmit={handlePinSubmit} className="w-full max-w-xs space-y-2.5">
          <div className="relative">
            <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D/g, ''));
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Ingresa tu PIN (4-8 dígitos)"
              className="w-full bg-zinc-950/90 border border-rose-500/35 rounded-xl pl-10 pr-4 py-2.5 text-sm text-center tracking-widest text-white placeholder-zinc-500 focus:outline-none focus:border-rose-400"
              autoFocus
            />
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-400 font-medium">{errorMsg}</p>
          )}

          <button
            type="submit"
            disabled={checking || pinInput.length < 4}
            className="w-full px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg shadow-rose-950 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Unlock className="w-4 h-4" />
            <span>{checking ? 'Verificando...' : 'Desbloquear con PIN'}</span>
          </button>
        </form>
      )}

      {!hasPin && errorMsg && (
        <p className="text-xs text-rose-400 font-medium">{errorMsg}</p>
      )}

      {hasBiometrics && (
        <button
          type="button"
          onClick={() => void handleBiometricUnlock()}
          disabled={checking}
          className="w-full max-w-xs px-5 py-2.5 rounded-xl bg-zinc-800/90 hover:bg-zinc-700 text-rose-200 border border-rose-500/35 text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <Fingerprint className="w-4 h-4 text-rose-400" />
          <span>Desbloquear con Huella / Biometría</span>
        </button>
      )}

      <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full pt-1">
        <button
          type="button"
          onClick={onBackToNews}
          className="w-full sm:flex-1 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold transition-colors"
        >
          Volver a Noticias
        </button>

        {!hasPin && (
          <button
            type="button"
            onClick={onUnlock}
            className="w-full sm:flex-1 px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-xs font-bold shadow-lg shadow-rose-950 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Unlock className="w-4 h-4" />
            <span>Desbloquear Bóveda</span>
          </button>
        )}
      </div>

      {!hasPin && !hasBiometrics && (
        <p className="text-[11px] text-zinc-500 font-mono">
          Tip: activa un PIN o Passkey desde &quot;Preferencias de Bóveda&quot; para mayor discreción.
        </p>
      )}
    </div>
  );
}
