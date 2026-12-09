import type { Transaction } from './definitions';

export interface ImportedBankMovement {
  id: string;
  description: string;
  amount: number;
  type: 'ingreso' | 'gasto';
  date: number;
  currency: 'ARS' | 'USD' | 'EUR' | 'USDT';
  externalId?: string;
  categoryId?: string;
  isDuplicate?: boolean;
}

function parseFlexibleArAmount(raw: string): number {
  const cleaned = raw.replace(/[^\d.,]/g, '').trim();
  if (!cleaned) return 0;
  // Handle "18.450,50" or "18,450.50" or "18450"
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      return parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
    }
    return parseFloat(cleaned.replace(/,/g, '')) || 0;
  }
  if (cleaned.includes(',')) {
    const parts = cleaned.split(',');
    if (parts[parts.length - 1].length <= 2) {
      return parseFloat(cleaned.replace(',', '.')) || 0;
    }
    return parseFloat(cleaned.replace(/,/g, '')) || 0;
  }
  const dots = cleaned.split('.');
  if (dots.length > 1 && dots[dots.length - 1].length === 3) {
    return parseFloat(cleaned.replace(/\./g, '')) || 0;
  }
  return parseFloat(cleaned) || 0;
}

/**
 * Parsea texto plano de emails o alertas bancarias/billeteras (Mercado Pago, Galicia, Santander, Visa/Mastercard)
 * en movimientos estructurados para previsualización y alta en Clarity.
 */
export function parseBankAlertEmailText(
  rawText: string,
  nowMs = Date.now()
): ImportedBankMovement[] {
  if (!rawText || typeof rawText !== 'string') return [];
  const lines = rawText
    .split(/\r?\n|(?<=ARS|\d{2}\/\d{2}\/\d{4})\s{2,}/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 6);

  const results: ImportedBankMovement[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const amountMatch = line.match(
      /(?:(?:US\$|USD|ARS|€)\s*|\$\s*)([0-9][0-9.,]*)/i
    );
    if (!amountMatch) continue;

    const amount = parseFlexibleArAmount(amountMatch[1]);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const upperSnippet = amountMatch[0].toUpperCase();
    const currency: ImportedBankMovement['currency'] =
      upperSnippet.includes('US') ? 'USD' : upperSnippet.includes('€') ? 'EUR' : 'ARS';

    const isIncome =
      /\b(recibiste|acreditaci[oó]n|ingreso|te\s+transfirieron|rendimiento|cobro|sueldo|haberes|reintegro|devoluci[oó]n)\b/i.test(
        line
      );

    // Try extracting dd/mm/yyyy date
    let txDate = nowMs;
    const dateMatch = line.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
    if (dateMatch) {
      const day = Number(dateMatch[1]);
      const month = Number(dateMatch[2]) - 1;
      const yearRaw = dateMatch[3] ? Number(dateMatch[3]) : new Date(nowMs).getFullYear();
      const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw;
      const parsed = new Date(year, month, day, 12, 0, 0);
      if (!Number.isNaN(parsed.getTime()) && month >= 0 && month <= 11 && day >= 1 && day <= 31) {
        txDate = parsed.getTime();
      }
    }

    const cleanDesc = line
      .replace(amountMatch[0], '')
      .replace(/\b\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?\b/, '')
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-:•]+|[\s\-:•]+$/g, '')
      .trim()
      .slice(0, 140);

    if (!cleanDesc) continue;

    const externalId = `ob_${Math.abs(txDate)}_${Math.round(amount)}_${cleanDesc
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 20)}`;

    results.push({
      id: `imp-${i}-${externalId}`,
      description: cleanDesc,
      amount: Math.round(amount * 100) / 100,
      type: isIncome ? 'ingreso' : 'gasto',
      date: txDate,
      currency,
      externalId,
    });
  }

  return results;
}

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

export function deduplicateImportedMovements(
  incoming: ImportedBankMovement[],
  existingTransactions: Array<Pick<Transaction, 'amount' | 'description' | 'date'> & { externalId?: string }>
): ImportedBankMovement[] {
  const existingExternalIds = new Set(
    existingTransactions.map((t) => t.externalId).filter(Boolean) as string[]
  );

  return incoming.map((move) => {
    if (move.externalId && existingExternalIds.has(move.externalId)) {
      return { ...move, isDuplicate: true };
    }

    const normDesc = move.description.toLowerCase().replace(/[^a-z0-9]/g, '');
    const isDuplicate = existingTransactions.some((ex) => {
      const sameAmount = Math.abs((Number(ex.amount) || 0) - move.amount) < 1;
      const closeDate = Math.abs((Number(ex.date) || 0) - move.date) <= THREE_DAYS_MS;
      const exDesc = (ex.description || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const descOverlap =
        exDesc === normDesc ||
        (normDesc.length >= 6 && (exDesc.includes(normDesc.slice(0, 8)) || normDesc.includes(exDesc.slice(0, 8))));
      return sameAmount && (closeDate || descOverlap);
    });

    return { ...move, isDuplicate };
  });
}

export function validatePublicCryptoAddress(
  chain: 'btc' | 'eth',
  address: string
): boolean {
  const trimmed = (address || '').trim();
  if (chain === 'btc') {
    return /^(1|3)[a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(trimmed) || /^bc1[ac-hj-np-z02-9]{25,71}$/i.test(trimmed);
  }
  return /^0x[a-fA-F0-9]{40}$/.test(trimmed);
}
