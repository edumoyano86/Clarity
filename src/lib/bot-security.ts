import { createHmac, timingSafeEqual } from 'node:crypto';

function safeTimingEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verifica el header oficial `X-Telegram-Bot-Api-Secret-Token`.
 */
export function verifyTelegramSecretToken(
  headerToken?: string | null,
  configuredToken?: string | null
): boolean {
  if (!headerToken || !configuredToken) return false;
  const cleanHeader = headerToken.trim();
  const cleanSecret = configuredToken.trim();
  if (!cleanHeader || !cleanSecret) return false;
  return safeTimingEqualStr(cleanHeader, cleanSecret);
}

/**
 * Verifica firma HMAC-SHA256 oficial de Meta WhatsApp Cloud API (`X-Hub-Signature-256: sha256=...`).
 */
export function verifyMetaHubSignature256(
  rawBody: string,
  signatureHeader?: string | null,
  appSecret?: string | null
): boolean {
  if (!rawBody || !signatureHeader || !appSecret) return false;
  const sig = signatureHeader.trim();
  if (!sig.startsWith('sha256=')) return false;
  const expected =
    'sha256=' + createHmac('sha256', appSecret.trim()).update(rawBody, 'utf8').digest('hex');
  return safeTimingEqualStr(sig.toLowerCase(), expected.toLowerCase());
}

export interface NormalizedBotInbound {
  source: 'clarity_simulator' | 'telegram' | 'whatsapp_meta';
  message: string;
  userId: string;
  imageBase64?: string;
  audioBase64?: string;
  mimeType?: string;
}

export function normalizeInboundBotPayload(body: unknown): NormalizedBotInbound {
  const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;

  // 1. Native Telegram Bot API Update shape
  const tgMessage = raw.message as Record<string, unknown> | undefined;
  if (tgMessage && typeof tgMessage === 'object' && ('chat' in tgMessage || 'from' in tgMessage)) {
    const text =
      typeof tgMessage.text === 'string'
        ? tgMessage.text
        : typeof tgMessage.caption === 'string'
          ? tgMessage.caption
          : '';
    const fromId =
      tgMessage.from && typeof tgMessage.from === 'object'
        ? String((tgMessage.from as Record<string, unknown>).id || '')
        : '';
    return {
      source: 'telegram',
      message: text.trim(),
      userId:
        typeof raw.userId === 'string' && raw.userId.trim()
          ? raw.userId.trim()
          : fromId,
    };
  }

  // 2. Meta WhatsApp Cloud API webhook shape
  if (raw.object === 'whatsapp_business_account' && Array.isArray(raw.entry)) {
    const firstEntry = raw.entry[0] as Record<string, unknown> | undefined;
    const changes = firstEntry && Array.isArray(firstEntry.changes) ? firstEntry.changes[0] : null;
    const value =
      changes && typeof changes === 'object'
        ? ((changes as Record<string, unknown>).value as Record<string, unknown> | undefined)
        : undefined;
    const msgObj =
      value && Array.isArray(value.messages)
        ? (value.messages[0] as Record<string, unknown> | undefined)
        : undefined;
    const textBody =
      msgObj?.text && typeof msgObj.text === 'object'
        ? String((msgObj.text as Record<string, unknown>).body || '')
        : '';
    return {
      source: 'whatsapp_meta',
      message: textBody.trim(),
      userId:
        typeof raw.userId === 'string' && raw.userId.trim()
          ? raw.userId.trim()
          : typeof msgObj?.from === 'string'
            ? msgObj.from
            : '',
    };
  }

  // 3. Clarity Bot Simulator / Direct authenticated POST
  return {
    source: 'clarity_simulator',
    message: typeof raw.message === 'string' ? raw.message.trim() : '',
    userId: typeof raw.userId === 'string' ? raw.userId.trim() : '',
    imageBase64: typeof raw.imageBase64 === 'string' ? raw.imageBase64.trim() : undefined,
    audioBase64: typeof raw.audioBase64 === 'string' ? raw.audioBase64.trim() : undefined,
    mimeType: typeof raw.mimeType === 'string' ? raw.mimeType.trim() : undefined,
  };
}
