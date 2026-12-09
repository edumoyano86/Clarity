'use client';

export type VaultAutoLockMinutes = 0 | 5 | 15 | 30;

export interface VaultSecurityConfig {
  pinHash?: string;
  pinSalt?: string;
  autoLockMinutes: VaultAutoLockMinutes;
  lockOnTabHide: boolean;
  webAuthnCredentialId?: string;
  updatedAt?: string;
}

export const DEFAULT_VAULT_SECURITY: VaultSecurityConfig = {
  autoLockMinutes: 15,
  lockOnTabHide: true,
};

const ALLOWED_TIMEOUTS = new Set<number>([0, 5, 15, 30]);

export function sanitizeVaultSecurityConfig(
  raw?: Partial<VaultSecurityConfig> | null
): VaultSecurityConfig {
  const autoLockMinutes = ALLOWED_TIMEOUTS.has(Number(raw?.autoLockMinutes))
    ? (Number(raw?.autoLockMinutes) as VaultAutoLockMinutes)
    : DEFAULT_VAULT_SECURITY.autoLockMinutes;

  const pinHash =
    typeof raw?.pinHash === 'string' && /^[a-f0-9]{64}$/i.test(raw.pinHash.trim())
      ? raw.pinHash.trim().toLowerCase()
      : undefined;
  const pinSalt =
    typeof raw?.pinSalt === 'string' && raw.pinSalt.trim().length >= 8
      ? raw.pinSalt.trim().slice(0, 64)
      : undefined;
  const webAuthnCredentialId =
    typeof raw?.webAuthnCredentialId === 'string' &&
    raw.webAuthnCredentialId.trim().length > 0 &&
    raw.webAuthnCredentialId.trim().length <= 512
      ? raw.webAuthnCredentialId.trim()
      : undefined;

  return {
    ...(pinHash && pinSalt ? { pinHash, pinSalt } : {}),
    autoLockMinutes,
    lockOnTabHide:
      typeof raw?.lockOnTabHide === 'boolean'
        ? raw.lockOnTabHide
        : DEFAULT_VAULT_SECURITY.lockOnTabHide,
    ...(webAuthnCredentialId ? { webAuthnCredentialId } : {}),
    ...(typeof raw?.updatedAt === 'string' ? { updatedAt: raw.updatedAt } : {}),
  };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export async function hashVaultPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API no está disponible en este entorno.');
  }
  const digest = await subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function createVaultPinCredentials(
  pin: string
): Promise<{ pinHash: string; pinSalt: string }> {
  const cleanPin = (pin || '').trim();
  if (!/^\d{4,8}$/.test(cleanPin)) {
    throw new Error('El PIN debe contener entre 4 y 8 dígitos numéricos.');
  }
  const saltBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(saltBytes);
  const pinSalt = bytesToHex(saltBytes);
  const pinHash = await hashVaultPin(cleanPin, pinSalt);
  return { pinHash, pinSalt };
}

export async function verifyVaultPin(
  pin: string,
  config?: Partial<VaultSecurityConfig> | null
): Promise<boolean> {
  const cleanPin = (pin || '').trim();
  if (!config?.pinHash || !config?.pinSalt || !/^\d{4,8}$/.test(cleanPin)) {
    return false;
  }
  const candidateHash = await hashVaultPin(cleanPin, config.pinSalt);
  return constantTimeEqualHex(candidateHash, config.pinHash.toLowerCase());
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/').padEnd(
    Math.ceil(base64Url.length / 4) * 4,
    '='
  );
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function isWebAuthnPlatformSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof PublicKeyCredential !== 'undefined' &&
    Boolean(navigator?.credentials)
  );
}

export async function registerVaultBiometricPasskey(
  userLabel: string
): Promise<string> {
  if (!isWebAuthnPlatformSupported()) {
    throw new Error('Tu navegador o dispositivo no soporta Passkeys/Biometría.');
  }
  const challenge = new Uint8Array(32);
  const userId = new Uint8Array(16);
  globalThis.crypto.getRandomValues(challenge);
  globalThis.crypto.getRandomValues(userId);

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'Clarity Sentinel Bóveda', id: window.location.hostname },
      user: {
        id: userId,
        name: userLabel || 'clarity-vault-user',
        displayName: userLabel || 'Usuario Clarity',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!credential?.rawId) {
    throw new Error('No se completó el registro biométrico.');
  }

  return bufferToBase64Url(credential.rawId);
}

export async function verifyVaultBiometricPasskey(
  credentialId: string
): Promise<boolean> {
  if (!isWebAuthnPlatformSupported() || !credentialId) {
    throw new Error('Biometría no disponible en este dispositivo.');
  }
  const challenge = new Uint8Array(32);
  globalThis.crypto.getRandomValues(challenge);
  const rawId = base64UrlToUint8Array(credentialId);

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [{ type: 'public-key', id: rawId }],
      userVerification: 'required',
      timeout: 60_000,
    },
  });

  return Boolean(assertion);
}
