'use client';

import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  X,
  Plus,
  Check,
  SlidersHorizontal,
  Compass,
  Globe,
  KeyRound,
  Fingerprint,
  Clock,
} from 'lucide-react';
import { useFirestore, useUser } from '@/firebase';
import { ALL_VAULT_PROVIDERS, saveVaultPreferences, saveVaultSecurityConfig } from '@/lib/sentinel/savedItemsService';
import type {
  VaultConcreteProvider,
  VaultOrientation,
  VaultPreferences,
  VaultProviderId,
} from '@/lib/sentinel/types';
import {
  createVaultPinCredentials,
  DEFAULT_VAULT_SECURITY,
  isWebAuthnPlatformSupported,
  registerVaultBiometricPasskey,
  sanitizeVaultSecurityConfig,
  type VaultAutoLockMinutes,
  type VaultSecurityConfig,
} from '@/lib/sentinel/vaultSecurity';

const PROVIDERS: Array<{ id: VaultProviderId; label: string }> = [
  { id: 'all', label: 'Todas las fuentes' },
  { id: 'xvideos', label: 'XVideos' },
  { id: 'xhamster', label: 'xHamster' },
  { id: 'redtube', label: 'RedTube' },
  { id: 'youjizz', label: 'YouJizz' },
  { id: 'pornhub', label: 'Pornhub' },
];

function normalizeProviderId(raw?: string): VaultProviderId {
  if (!raw || raw === 'eporner') return raw === 'eporner' ? 'youjizz' : 'all';
  return raw as VaultProviderId;
}

const ORIENTATIONS: VaultOrientation[] = ['Todo', 'Hetero', 'Gay', 'Bi', 'Trans'];

const TOPIC_SUGGESTIONS = [
  'Amateur',
  'Milf',
  'POV',
  'Lesbiana',
  'Latina',
  'Anal',
  'Trío',
  'Masaje',
  'Creampie',
  'Cosplay',
  'Vintage',
  'BDSM',
  'HD 4K',
  'Japonesa',
];

export interface VaultPreferencesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave?: (prefs: VaultPreferences) => void;
  onDisableVault?: () => void;
  onRequireAgeReverify?: () => void;
  currentPreferences?: VaultPreferences;
  vaultSecurity?: VaultSecurityConfig;
  onSaveSecurity?: (next: VaultSecurityConfig) => void;
}

export function VaultPreferencesModal({
  isOpen,
  onClose,
  onSave,
  onDisableVault,
  onRequireAgeReverify,
  currentPreferences,
  vaultSecurity,
  onSaveSecurity,
}: VaultPreferencesModalProps) {
  const { user } = useUser();
  const firestore = useFirestore();

  const [provider, setProvider] = useState<VaultProviderId>(() =>
    normalizeProviderId(currentPreferences?.provider)
  );
  const [orientation, setOrientation] = useState<VaultOrientation>(currentPreferences?.orientation || 'Todo');
  const [tags, setTags] = useState<string[]>(currentPreferences?.tags || ['Amateur', 'HD 4K']);
  const [tagInput, setTagInput] = useState('');
  const [blockedTerms, setBlockedTerms] = useState<string[]>(currentPreferences?.blockedTerms || []);
  const [blockedInput, setBlockedInput] = useState('');
  const [enabledProviders, setEnabledProviders] = useState<VaultConcreteProvider[]>(
    currentPreferences?.enabledProviders && currentPreferences.enabledProviders.length > 0
      ? currentPreferences.enabledProviders
      : ALL_VAULT_PROVIDERS
  );
  const [isSaving, setIsSaving] = useState(false);

  const [secConfig, setSecConfig] = useState<VaultSecurityConfig>(() =>
    sanitizeVaultSecurityConfig(vaultSecurity || DEFAULT_VAULT_SECURITY)
  );
  const [pinDraft, setPinDraft] = useState('');
  const [secFeedback, setSecFeedback] = useState<string | null>(null);
  const [biometricBusy, setBiometricBusy] = useState(false);

  useEffect(() => {
    if (currentPreferences) {
      setProvider(normalizeProviderId(currentPreferences.provider));
      setOrientation(currentPreferences.orientation || 'Todo');
      setTags(currentPreferences.tags || ['Amateur', 'HD 4K']);
      setBlockedTerms(currentPreferences.blockedTerms || []);
      setEnabledProviders(
        currentPreferences.enabledProviders && currentPreferences.enabledProviders.length > 0
          ? currentPreferences.enabledProviders
          : ALL_VAULT_PROVIDERS
      );
    }
  }, [currentPreferences]);

  useEffect(() => {
    if (vaultSecurity) {
      setSecConfig(sanitizeVaultSecurityConfig(vaultSecurity));
    }
  }, [vaultSecurity]);

  if (!isOpen) return null;

  function handleAddTag(tagToAdd?: string) {
    const val = (tagToAdd || tagInput).trim();
    if (val && !tags.includes(val) && tags.length < 12) {
      setTags([...tags, val]);
      setTagInput('');
    }
  }

  function handleRemoveTag(tagToRemove: string) {
    setTags(tags.filter((t) => t !== tagToRemove));
  }

  function handleAddBlockedTerm() {
    const val = blockedInput.trim().toLowerCase();
    if (val && !blockedTerms.includes(val) && blockedTerms.length < 40) {
      setBlockedTerms([...blockedTerms, val]);
      setBlockedInput('');
    }
  }

  function handleRemoveBlockedTerm(term: string) {
    setBlockedTerms(blockedTerms.filter((t) => t !== term));
  }

  function handleToggleEnabledProvider(target: VaultConcreteProvider) {
    setEnabledProviders((prev) => {
      if (prev.includes(target)) {
        if (prev.length <= 1) return prev; // mantener al menos 1 activo
        return prev.filter((p) => p !== target);
      }
      return [...prev, target];
    });
  }

  async function handleSave() {
    setIsSaving(true);
    const prefs: VaultPreferences = {
      provider,
      orientation,
      tags,
      blockedTerms,
      enabledProviders: enabledProviders.length > 0 ? enabledProviders : ALL_VAULT_PROVIDERS,
      defaultDuration: currentPreferences?.defaultDuration || 'all',
      updated_at: new Date().toISOString(),
    };

    try {
      await saveVaultPreferences(prefs, { uid: user?.uid, firestore });
      const savedSec = await saveVaultSecurityConfig(secConfig, { uid: user?.uid, firestore });
      if (onSaveSecurity) onSaveSecurity(savedSec);
    } catch (err) {
      console.warn('Error al guardar preferencias en Firestore:', err);
    } finally {
      setIsSaving(false);
    }

    if (onSave) onSave(prefs);
    onClose();
  }

  async function handleApplyPin() {
    setSecFeedback(null);
    try {
      const creds = await createVaultPinCredentials(pinDraft);
      const next: VaultSecurityConfig = {
        ...secConfig,
        pinHash: creds.pinHash,
        pinSalt: creds.pinSalt,
      };
      const saved = await saveVaultSecurityConfig(next, { uid: user?.uid, firestore });
      setSecConfig(saved);
      if (onSaveSecurity) onSaveSecurity(saved);
      setPinDraft('');
      setSecFeedback('✅ PIN activado correctamente.');
    } catch (err) {
      setSecFeedback(err instanceof Error ? err.message : 'PIN inválido.');
    }
  }

  async function handleRemovePin() {
    setSecFeedback(null);
    const next: VaultSecurityConfig = {
      autoLockMinutes: secConfig.autoLockMinutes,
      lockOnTabHide: secConfig.lockOnTabHide,
      ...(secConfig.webAuthnCredentialId
        ? { webAuthnCredentialId: secConfig.webAuthnCredentialId }
        : {}),
    };
    const saved = await saveVaultSecurityConfig(next, { uid: user?.uid, firestore });
    setSecConfig(saved);
    if (onSaveSecurity) onSaveSecurity(saved);
    setSecFeedback('PIN eliminado.');
  }

  async function handleToggleBiometrics() {
    setSecFeedback(null);
    if (secConfig.webAuthnCredentialId) {
      const next: VaultSecurityConfig = {
        ...secConfig,
        webAuthnCredentialId: undefined,
      };
      const saved = await saveVaultSecurityConfig(next, { uid: user?.uid, firestore });
      setSecConfig(saved);
      if (onSaveSecurity) onSaveSecurity(saved);
      setSecFeedback('Desbloqueo biométrico desactivado.');
      return;
    }

    setBiometricBusy(true);
    try {
      const credentialId = await registerVaultBiometricPasskey(
        user?.email || user?.uid || 'clarity-vault-user'
      );
      const next: VaultSecurityConfig = {
        ...secConfig,
        webAuthnCredentialId: credentialId,
      };
      const saved = await saveVaultSecurityConfig(next, { uid: user?.uid, firestore });
      setSecConfig(saved);
      if (onSaveSecurity) onSaveSecurity(saved);
      setSecFeedback('✅ Biometría / Passkey registrada correctamente.');
    } catch (err) {
      setSecFeedback(
        err instanceof Error ? err.message : 'No se pudo activar la biometría.'
      );
    } finally {
      setBiometricBusy(false);
    }
  }

  function handleLockWithVerification() {
    onClose();
    if (onRequireAgeReverify) {
      onRequireAgeReverify();
      return;
    }
    try {
      const uid = user?.uid;
      localStorage.removeItem('clarity_vault_adult_verified');
      localStorage.setItem('clarity_vault_locked', 'true');
      if (uid) {
        localStorage.removeItem(`clarity_vault_adult_verified:${uid}`);
        localStorage.setItem(`clarity_vault_locked:${uid}`, 'true');
      }
    } catch {}
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div
        className="w-full max-w-lg rounded-3xl bg-zinc-950/95 border border-rose-500/30 shadow-2xl shadow-rose-950/50 overflow-hidden flex flex-col relative"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute -top-24 -right-24 w-60 h-60 bg-rose-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="p-6 border-b border-white/5 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shadow-sm">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                Bóveda Oscura &bull; Configuración
              </h3>
              <p className="text-xs text-zinc-400">
                Selecciona plataformas gratis, orientaciones y temas favoritos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-zinc-900 text-zinc-400 hover:text-white border border-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* 1. Proveedor / Plataforma */}
          <div className="space-y-2.5">
            <label className="text-xs font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-rose-400" />
              Plataformas de Video
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProvider(p.id)}
                  className={`py-2 px-2.5 rounded-xl text-xs font-semibold transition-all border text-center ${
                    provider === p.id
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-sm'
                      : 'bg-zinc-900/70 text-zinc-400 border-white/5 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Orientación */}
          <div className="space-y-2.5">
            <label className="text-xs font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-rose-400" />
              Orientación de Contenido
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {ORIENTATIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setOrientation(opt)}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold transition-all border text-center ${
                    orientation === opt
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-sm'
                      : 'bg-zinc-900/70 text-zinc-400 border-white/5 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Tags & Tópicos de Búsqueda */}
          <div className="space-y-2.5">
            <label className="text-xs font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-rose-400" />
              Tópicos / Categorías Favoritas
            </label>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="Añade cualquier categoría o tema (ej: Latina, Cosplay, POV)..."
                className="flex-1 bg-zinc-900/90 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-500/50"
              />
              <button
                type="button"
                onClick={() => handleAddTag()}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold flex items-center gap-1 transition-colors border border-white/5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Añadir</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 min-h-[32px] p-2 rounded-xl bg-zinc-900/50 border border-white/5">
              {tags.length === 0 ? (
                <span className="text-[11px] text-zinc-500 font-mono italic">
                  Sin tópicos específicos (feed general)
                </span>
              ) : (
                tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30"
                  >
                    #{tag}
                    <button type="button" onClick={() => handleRemoveTag(tag)} className="hover:text-white">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-mono text-zinc-500">Sugerencias:</span>
              {TOPIC_SUGGESTIONS.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => handleAddTag(sug)}
                  disabled={tags.includes(sug)}
                  className="text-[10px] px-2 py-0.5 rounded-md bg-zinc-800/80 hover:bg-rose-500/10 text-zinc-400 hover:text-rose-300 border border-white/5 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                >
                  +{sug}
                </button>
              ))}
            </div>
          </div>

          {/* 3B. Proveedores Activos por Defecto y Lista Negra ("No mostrar") */}
          <div className="pt-3 border-t border-white/5 space-y-3">
            <label className="text-xs font-mono uppercase tracking-wider text-zinc-400 block">
              Proveedores Activos por Defecto
            </label>
            <div className="flex flex-wrap gap-2">
              {PROVIDERS.filter((p): p is { id: VaultConcreteProvider; label: string } => p.id !== 'all').map(
                (p) => {
                  const isOn = enabledProviders.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleToggleEnabledProvider(p.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                        isOn
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-zinc-900/70 text-zinc-500 border-white/5 line-through'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                }
              )}
            </div>

            <div className="space-y-2 pt-2">
              <label className="text-xs font-mono uppercase tracking-wider text-zinc-400 block">
                Lista Negra (&ldquo;No mostrar&rdquo; términos, etiquetas o creadores)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={blockedInput}
                  onChange={(e) => setBlockedInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddBlockedTerm();
                    }
                  }}
                  placeholder="Ej: término o creador a ocultar..."
                  className="flex-1 bg-zinc-900/80 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500/60"
                />
                <button
                  type="button"
                  onClick={handleAddBlockedTerm}
                  className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Bloquear
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 min-h-[28px]">
                {blockedTerms.map((term) => (
                  <span
                    key={term}
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-zinc-900 text-zinc-300 border border-rose-500/30"
                  >
                    🚫 {term}
                    <button
                      type="button"
                      onClick={() => handleRemoveBlockedTerm(term)}
                      className="text-zinc-500 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* 4. Seguridad Real: PIN, Biometría y Auto-bloqueo */}
          <div className="pt-3 border-t border-white/5 space-y-3">
            <label className="text-xs font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-rose-400" />
              Seguridad de Bóveda (PIN, Biometría y Auto-bloqueo)
            </label>

            <div className="p-3.5 rounded-2xl bg-zinc-900/70 border border-white/5 space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ''))}
                  placeholder={secConfig.pinHash ? 'Nuevo PIN (4-8 dígitos)' : 'Crear PIN (4-8 dígitos)'}
                  className="flex-1 bg-zinc-950/80 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500/60"
                />
                <button
                  type="button"
                  onClick={() => void handleApplyPin()}
                  disabled={pinDraft.length < 4}
                  className="px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-40 text-rose-200 border border-rose-500/40 text-xs font-semibold transition-colors"
                >
                  {secConfig.pinHash ? 'Cambiar PIN' : 'Activar PIN'}
                </button>
                {secConfig.pinHash && (
                  <button
                    type="button"
                    onClick={() => void handleRemovePin()}
                    className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs border border-white/10 transition-colors"
                  >
                    Quitar PIN
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-rose-400" />
                    Auto-bloqueo por inactividad:
                  </span>
                  <select
                    value={String(secConfig.autoLockMinutes)}
                    onChange={(e) =>
                      setSecConfig((prev) => ({
                        ...prev,
                        autoLockMinutes: Number(e.target.value) as VaultAutoLockMinutes,
                      }))
                    }
                    className="w-full bg-zinc-950 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="0">Desactivado</option>
                    <option value="5">5 minutos</option>
                    <option value="15">15 minutos</option>
                    <option value="30">30 minutos</option>
                  </select>
                </div>

                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-950/60 border border-white/5 cursor-pointer self-end">
                  <span className="text-[11px] text-zinc-300">Bloquear al cambiar de pestaña</span>
                  <input
                    type="checkbox"
                    checked={secConfig.lockOnTabHide}
                    onChange={(e) =>
                      setSecConfig((prev) => ({ ...prev, lockOnTabHide: e.target.checked }))
                    }
                    className="accent-rose-500 w-4 h-4"
                  />
                </label>
              </div>

              {isWebAuthnPlatformSupported() && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
                  <span className="text-[11px] text-zinc-400">
                    Biometría del dispositivo / Passkey (WebAuthn)
                  </span>
                  <button
                    type="button"
                    disabled={biometricBusy}
                    onClick={() => void handleToggleBiometrics()}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                      secConfig.webAuthnCredentialId
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                        : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-white/10'
                    }`}
                  >
                    <Fingerprint className="w-3.5 h-3.5" />
                    <span>
                      {biometricBusy
                        ? 'Esperando...'
                        : secConfig.webAuthnCredentialId
                          ? 'Biometría Activa (Quitar)'
                          : 'Activar Biometría'}
                    </span>
                  </button>
                </div>
              )}

              {secFeedback && (
                <p className="text-[11px] text-rose-300 font-medium">{secFeedback}</p>
              )}
            </div>
          </div>

          {/* 5. Control del Canal */}
          <div className="pt-3 border-t border-white/5 space-y-2">
            <label className="text-xs font-mono uppercase tracking-wider text-zinc-400 block">
              Control del Canal (+18)
            </label>
            <div className="flex flex-col sm:flex-row items-center gap-2">
              {onDisableVault && (
                <button
                  type="button"
                  onClick={() => {
                    onDisableVault();
                    onClose();
                  }}
                  className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-semibold transition-colors text-center"
                >
                  🚫 Desactivar Canal por Completo
                </button>
              )}
              <button
                type="button"
                onClick={handleLockWithVerification}
                className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/10 text-xs font-medium transition-colors text-center"
              >
                🔒 Bloquear y Pedir Edad +18 de Nuevo
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-white/5 bg-zinc-950/80 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-200"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-400 hover:to-pink-500 text-white font-semibold text-xs shadow-lg shadow-rose-500/20 transition-all flex items-center gap-2"
          >
            <Check className="w-4 h-4" />
            <span>{isSaving ? 'Guardando...' : 'Aplicar Preferencias'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
