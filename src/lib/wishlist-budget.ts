export type WishlistImpactVerdict = 'fits' | 'tight' | 'exceeds' | 'no_income';

export interface WishlistImpactResult {
  wantsBudget: number;
  remainingWantsBudget: number;
  percentOfWantsBudget: number;
  monthsNeeded: number;
  verdict: WishlistImpactVerdict;
  label: string;
}

/**
 * Parses currency strings from price-comparison cards (ARS, USD, EUR) into ARS.
 * Returns 0 when the label contains no numeric price.
 */
export function parseDealPriceToArs(
  rawPrice?: string | null,
  dollarRate = 1450
): number {
  if (!rawPrice || typeof rawPrice !== 'string') return 0;
  const trimmed = rawPrice.trim();
  if (!trimmed) return 0;

  const numMatch = trimmed.match(/(\d[\d.,]*)/);
  if (!numMatch) return 0;

  let token = numMatch[1];
  const hasComma = token.includes(',');
  const hasDot = token.includes('.');

  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal separator
    if (token.lastIndexOf(',') > token.lastIndexOf('.')) {
      token = token.replace(/\./g, '').replace(',', '.');
    } else {
      token = token.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = token.split(',');
    token = parts[parts.length - 1].length === 2 ? token.replace(',', '.') : token.replace(/,/g, '');
  } else if (hasDot) {
    const parts = token.split('.');
    // e.g. "149.999" -> thousands separator; "89.99" -> decimal
    if (parts[parts.length - 1].length === 3) {
      token = token.replace(/\./g, '');
    }
  }

  const parsed = Number.parseFloat(token);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;

  const safeRate = Number.isFinite(dollarRate) && dollarRate > 0 ? dollarRate : 1450;
  const lower = trimmed.toLowerCase();

  if (/(us\$|u\$s|usd)/.test(lower)) {
    return Math.round(parsed * safeRate);
  }
  if (/(€|eur)/.test(lower)) {
    return Math.round(parsed * safeRate * 1.08);
  }
  return Math.round(parsed);
}

/**
 * Evaluates a wishlist purchase price against the monthly 30% "Wants" allocation
 * from the 50/30/20 rule.
 */
export function evaluateWishlistImpact503020({
  itemPrice,
  monthlyIncome,
  monthlyWantsSpent,
}: {
  itemPrice: number;
  monthlyIncome: number;
  monthlyWantsSpent: number;
}): WishlistImpactResult {
  const safePrice = Math.max(0, Number(itemPrice) || 0);
  const safeIncome = Math.max(0, Number(monthlyIncome) || 0);
  const safeSpent = Math.max(0, Number(monthlyWantsSpent) || 0);

  if (safeIncome <= 0) {
    return {
      wantsBudget: 0,
      remainingWantsBudget: 0,
      percentOfWantsBudget: 0,
      monthsNeeded: 0,
      verdict: 'no_income',
      label: 'Registra tus ingresos del mes para medir impacto 50/30/20',
    };
  }

  const wantsBudget = Math.round(safeIncome * 0.3);
  const remainingWantsBudget = Math.max(0, wantsBudget - safeSpent);
  const percentOfWantsBudget =
    wantsBudget > 0 ? Math.round((safePrice / wantsBudget) * 1000) / 10 : 0;

  if (safePrice <= 0) {
    return {
      wantsBudget,
      remainingWantsBudget,
      percentOfWantsBudget: 0,
      monthsNeeded: 0,
      verdict: 'fits',
      label: 'Sin precio estimado cargado',
    };
  }

  const monthsNeeded =
    safePrice <= remainingWantsBudget
      ? 1
      : wantsBudget > 0
        ? Math.ceil(safePrice / wantsBudget)
        : 1;

  if (safePrice <= remainingWantsBudget * 0.65) {
    return {
      wantsBudget,
      remainingWantsBudget,
      percentOfWantsBudget,
      monthsNeeded: 1,
      verdict: 'fits',
      label: `Entra holgado en tu 30% del mes (${percentOfWantsBudget}% del tope)`,
    };
  }

  if (safePrice <= remainingWantsBudget) {
    return {
      wantsBudget,
      remainingWantsBudget,
      percentOfWantsBudget,
      monthsNeeded: 1,
      verdict: 'tight',
      label: `Entra ajustado en tu 30% disponible (${percentOfWantsBudget}% del tope)`,
    };
  }

  return {
    wantsBudget,
    remainingWantsBudget,
    percentOfWantsBudget,
    monthsNeeded,
    verdict: 'exceeds',
    label: `Supera tu 30% disponible (${monthsNeeded} ${monthsNeeded === 1 ? 'mes' : 'meses'} de cupo Deseos)`,
  };
}
