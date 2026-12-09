import type {
  Account,
  Categoria,
  InstallmentPlan,
  Investment,
  Transaction,
  WalletAccount,
} from '@/lib/definitions';
import { computeInstallmentAmount } from '@/lib/credit-cards';
import { convertNativeToArs, getExchangeRateToArs, normalizeNativeCurrency } from '@/lib/multi-currency';

export interface AnnualMonthlyRow {
  monthIndex: number; // 0..11
  monthLabel: string;
  ingresos: number;
  gastos: number;
  pagos: number;
  ahorroNeto: number;
  savingsRate: number;
  txCount: number;
}

export interface AnnualCategoryRow {
  categoryId: string;
  name: string;
  classification: 'necesidad' | 'deseo' | 'ahorro';
  amount: number;
  percentageOfExpenses: number;
}

export interface AnnualReportSummary {
  year: number;
  txCount: number;
  totalIngresos: number;
  totalGastos: number;
  totalPagos: number;
  totalEgresos: number;
  netSavings: number;
  savingsRate: number;
  avgMonthlyExpense: number;
  needsAmount: number;
  wantsAmount: number;
  savingsAllocAmount: number;
  monthlyBreakdown: AnnualMonthlyRow[];
  categoryTotals: AnnualCategoryRow[];
  patrimony: {
    liquidBalanceYear: number;
    walletsTotalArs: number;
    investmentsCostOrEstimatedArs: number;
    pendingAccountsDebtArs: number;
    pendingInstallmentsDebtArs: number;
    netEstimatedPatrimonyArs: number;
  };
}

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export interface BuildAnnualReportInput {
  year: number;
  transactions: Transaction[];
  categories: Categoria[];
  accounts?: Account[];
  wallets?: WalletAccount[];
  investments?: Investment[];
  installmentPlans?: InstallmentPlan[];
  dollarRate?: number;
}

/**
 * Computes annual accounting totals, 12-month breakdown, category weights, and patrimonial snapshot.
 */
export function buildAnnualReportSummary({
  year,
  transactions,
  categories,
  accounts = [],
  wallets = [],
  investments = [],
  installmentPlans = [],
  dollarRate = 1200,
}: BuildAnnualReportInput): AnnualReportSummary {
  const catMap = new Map<string, Categoria>();
  categories.forEach((c) => catMap.set(c.id, c));

  const yearStart = new Date(year, 0, 1, 0, 0, 0, 0).getTime();
  const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999).getTime();

  const yearTxs = transactions.filter((tx) => tx.date >= yearStart && tx.date <= yearEnd);

  const monthlyBreakdown: AnnualMonthlyRow[] = MONTH_NAMES_ES.map((label, idx) => ({
    monthIndex: idx,
    monthLabel: label,
    ingresos: 0,
    gastos: 0,
    pagos: 0,
    ahorroNeto: 0,
    savingsRate: 0,
    txCount: 0,
  }));

  const categoryTotalsMap = new Map<string, AnnualCategoryRow>();

  let totalIngresos = 0;
  let totalGastos = 0;
  let totalPagos = 0;
  let needsAmount = 0;
  let wantsAmount = 0;
  let savingsAllocAmount = 0;

  for (const tx of yearTxs) {
    const d = new Date(tx.date);
    const mIdx = d.getMonth();
    const row = monthlyBreakdown[mIdx];
    const amt = Number(tx.amount) || 0;

    if (row) {
      row.txCount += 1;
      if (tx.type === 'ingreso') row.ingresos += amt;
      else if (tx.type === 'gasto') row.gastos += amt;
      else if (tx.type === 'pago') row.pagos += amt;
    }

    if (tx.type === 'ingreso') {
      totalIngresos += amt;
    } else if (tx.type === 'gasto') {
      totalGastos += amt;
      const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
      const classification = cat?.classification || 'necesidad';
      if (classification === 'necesidad') needsAmount += amt;
      else if (classification === 'deseo') wantsAmount += amt;
      else savingsAllocAmount += amt;

      const catKey = cat?.id || '__sin_categoria__';
      const existing = categoryTotalsMap.get(catKey);
      if (existing) {
        existing.amount += amt;
      } else {
        categoryTotalsMap.set(catKey, {
          categoryId: catKey,
          name: cat?.name || 'Sin categoría',
          classification,
          amount: amt,
          percentageOfExpenses: 0,
        });
      }
    } else if (tx.type === 'pago') {
      totalPagos += amt;
    }
  }

  let activeMonths = 0;
  for (const row of monthlyBreakdown) {
    const out = row.gastos + row.pagos;
    row.ahorroNeto = row.ingresos - out;
    row.savingsRate = row.ingresos > 0 ? (row.ahorroNeto / row.ingresos) * 100 : 0;
    if (out > 0 || row.ingresos > 0) activeMonths += 1;
  }

  const totalEgresos = totalGastos + totalPagos;
  const netSavings = totalIngresos - totalEgresos;
  const savingsRate = totalIngresos > 0 ? (netSavings / totalIngresos) * 100 : 0;
  const avgMonthlyExpense = activeMonths > 0 ? totalEgresos / activeMonths : 0;

  if (totalPagos > 0) {
    categoryTotalsMap.set('__pagos__', {
      categoryId: '__pagos__',
      name: 'Pago de Cuentas / Deudas',
      classification: 'necesidad',
      amount: totalPagos,
      percentageOfExpenses: 0,
    });
  }

  const categoryTotals = Array.from(categoryTotalsMap.values())
    .map((c) => ({
      ...c,
      percentageOfExpenses: totalEgresos > 0 ? (c.amount / totalEgresos) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const walletsTotalArs = wallets.reduce((sum, w) => {
    const cur = normalizeNativeCurrency(w.currency);
    const rate = getExchangeRateToArs(cur, dollarRate);
    return sum + convertNativeToArs(Number(w.balance) || 0, cur, rate);
  }, 0);

  const investmentsCostOrEstimatedArs = investments.reduce((sum, inv) => {
    if (inv.assetType === 'plazo_fijo' || inv.assetType === 'billetera_remunerada') {
      return sum + (Number(inv.amount) || 0);
    }
    const unit = Number(inv.purchasePrice) || 0;
    return sum + (unit > 0 ? (Number(inv.amount) || 0) * unit : 0);
  }, 0);

  const pendingAccountsDebtArs = accounts
    .filter((a) => a.status === 'pendiente')
    .reduce((sum, a) => sum + Math.max(0, (Number(a.amount) || 0) - (Number(a.paidAmount) || 0)), 0);

  const pendingInstallmentsDebtArs = installmentPlans.reduce((sum, plan) => {
    const count = Math.max(1, Math.floor(Number(plan.installmentsCount) || 1));
    const paid = Math.max(0, Math.floor(Number(plan.paidInstallments) || 0));
    const remainingCount = Math.max(0, count - paid);
    if (remainingCount === 0) return sum;
    const { installmentAmount } = computeInstallmentAmount(
      plan.totalAmount,
      count,
      plan.interestRatePercent || 0
    );
    const rem = remainingCount * installmentAmount;
    const cur = normalizeNativeCurrency(plan.currency);
    const rate = getExchangeRateToArs(cur, dollarRate);
    return sum + convertNativeToArs(rem, cur, rate);
  }, 0);

  const netEstimatedPatrimonyArs =
    (walletsTotalArs > 0 ? walletsTotalArs : Math.max(0, netSavings)) +
    investmentsCostOrEstimatedArs -
    pendingAccountsDebtArs -
    pendingInstallmentsDebtArs;

  return {
    year,
    txCount: yearTxs.length,
    totalIngresos,
    totalGastos,
    totalPagos,
    totalEgresos,
    netSavings,
    savingsRate,
    avgMonthlyExpense,
    needsAmount,
    wantsAmount,
    savingsAllocAmount,
    monthlyBreakdown,
    categoryTotals,
    patrimony: {
      liquidBalanceYear: netSavings,
      walletsTotalArs,
      investmentsCostOrEstimatedArs,
      pendingAccountsDebtArs,
      pendingInstallmentsDebtArs,
      netEstimatedPatrimonyArs,
    },
  };
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSpreadsheetText(raw: string): string {
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return escapeXml(safe);
}

function xmlStringCell(value: string, styleId?: string): string {
  const styleAttr = styleId ? ` ss:StyleID="${styleId}"` : '';
  return `<Cell${styleAttr}><Data ss:Type="String">${sanitizeSpreadsheetText(value)}</Data></Cell>`;
}

function xmlNumberCell(value: number, styleId?: string): string {
  const num = Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
  const styleAttr = styleId ? ` ss:StyleID="${styleId}"` : '';
  return `<Cell${styleAttr}><Data ss:Type="Number">${num}</Data></Cell>`;
}

function xmlRow(cells: string[]): string {
  return `<Row>${cells.join('')}</Row>`;
}

/**
 * Generates an Excel 2003 SpreadsheetML (.xls XML) workbook with 4 real worksheets
 * compatible with Microsoft Excel and LibreOffice Calc without extra npm packages.
 */
export function buildAnnualExcelSpreadsheetMl(
  summary: AnnualReportSummary,
  transactions: Transaction[],
  categories: Categoria[]
): string {
  const catMap = new Map<string, string>();
  categories.forEach((c) => catMap.set(c.id, c.name));

  const yearStart = new Date(summary.year, 0, 1, 0, 0, 0, 0).getTime();
  const yearEnd = new Date(summary.year, 11, 31, 23, 59, 59, 999).getTime();
  const yearTxs = transactions
    .filter((tx) => tx.date >= yearStart && tx.date <= yearEnd)
    .sort((a, b) => b.date - a.date);

  const resumenRows = [
    xmlRow([xmlStringCell(`Clarity - Reporte Contable y Patrimonial ${summary.year}`, 'Header')]),
    xmlRow([xmlStringCell('Concepto', 'SubHeader'), xmlStringCell('Valor (ARS / %)', 'SubHeader')]),
    xmlRow([xmlStringCell('Total de movimientos del año'), xmlNumberCell(summary.txCount)]),
    xmlRow([xmlStringCell('Ingresos Totales Anuales'), xmlNumberCell(summary.totalIngresos)]),
    xmlRow([xmlStringCell('Gastos Totales Anuales'), xmlNumberCell(summary.totalGastos)]),
    xmlRow([xmlStringCell('Pagos de Cuentas / Deudas'), xmlNumberCell(summary.totalPagos)]),
    xmlRow([xmlStringCell('Egresos Totales'), xmlNumberCell(summary.totalEgresos)]),
    xmlRow([xmlStringCell('Ahorro / Flujo Neto Anual'), xmlNumberCell(summary.netSavings)]),
    xmlRow([xmlStringCell('Tasa de Ahorro (%)'), xmlNumberCell(summary.savingsRate)]),
    xmlRow([xmlStringCell('Promedio Egreso Mensual Activo'), xmlNumberCell(summary.avgMonthlyExpense)]),
    xmlRow([xmlStringCell('50% Necesidades (acumulado)'), xmlNumberCell(summary.needsAmount)]),
    xmlRow([xmlStringCell('30% Deseos (acumulado)'), xmlNumberCell(summary.wantsAmount)]),
    xmlRow([xmlStringCell('Saldo en Billeteras'), xmlNumberCell(summary.patrimony.walletsTotalArs)]),
    xmlRow([xmlStringCell('Inversiones (base declarada)'), xmlNumberCell(summary.patrimony.investmentsCostOrEstimatedArs)]),
    xmlRow([xmlStringCell('Deudas Pendientes (Cuentas)'), xmlNumberCell(summary.patrimony.pendingAccountsDebtArs)]),
    xmlRow([xmlStringCell('Saldo Pendiente en Cuotas'), xmlNumberCell(summary.patrimony.pendingInstallmentsDebtArs)]),
    xmlRow([xmlStringCell('Patrimonio Neto Estimado'), xmlNumberCell(summary.patrimony.netEstimatedPatrimonyArs)]),
  ];

  const monthlyRows = [
    xmlRow([
      xmlStringCell('Mes', 'SubHeader'),
      xmlStringCell('Ingresos', 'SubHeader'),
      xmlStringCell('Gastos', 'SubHeader'),
      xmlStringCell('Pagos', 'SubHeader'),
      xmlStringCell('Ahorro Neto', 'SubHeader'),
      xmlStringCell('Tasa Ahorro (%)', 'SubHeader'),
      xmlStringCell('Movimientos', 'SubHeader'),
    ]),
    ...summary.monthlyBreakdown.map((m) =>
      xmlRow([
        xmlStringCell(m.monthLabel),
        xmlNumberCell(m.ingresos),
        xmlNumberCell(m.gastos),
        xmlNumberCell(m.pagos),
        xmlNumberCell(m.ahorroNeto),
        xmlNumberCell(m.savingsRate),
        xmlNumberCell(m.txCount),
      ])
    ),
  ];

  const categoryRows = [
    xmlRow([
      xmlStringCell('Categoría', 'SubHeader'),
      xmlStringCell('Clasificación 50/30/20', 'SubHeader'),
      xmlStringCell('Monto Anual (ARS)', 'SubHeader'),
      xmlStringCell('% sobre Egresos', 'SubHeader'),
    ]),
    ...summary.categoryTotals.map((c) =>
      xmlRow([
        xmlStringCell(c.name),
        xmlStringCell(c.classification),
        xmlNumberCell(c.amount),
        xmlNumberCell(c.percentageOfExpenses),
      ])
    ),
  ];

  const movementRows = [
    xmlRow([
      xmlStringCell('Fecha', 'SubHeader'),
      xmlStringCell('Tipo', 'SubHeader'),
      xmlStringCell('Descripción', 'SubHeader'),
      xmlStringCell('Categoría', 'SubHeader'),
      xmlStringCell('Moneda', 'SubHeader'),
      xmlStringCell('Monto ARS', 'SubHeader'),
    ]),
    ...yearTxs.map((tx) => {
      const isoDate = new Date(tx.date).toISOString().slice(0, 10);
      const tipoLabel =
        tx.type === 'ingreso' ? 'Ingreso' : tx.type === 'pago' ? 'Pago' : 'Gasto';
      const catName = (tx.categoryId && catMap.get(tx.categoryId)) || 'Sin categoría';
      return xmlRow([
        xmlStringCell(isoDate),
        xmlStringCell(tipoLabel),
        xmlStringCell(tx.description || ''),
        xmlStringCell(catName),
        xmlStringCell(tx.currency || 'ARS'),
        xmlNumberCell(Number(tx.amount) || 0),
      ]);
    }),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Calibri" ss:Size="11"/>
  </Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="13" ss:Bold="1"/>
  </Style>
  <Style ss:ID="SubHeader">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1"/>
   <Interior ss:Color="#E2E8F0" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="Resumen Anual">
  <Table>${resumenRows.join('')}</Table>
 </Worksheet>
 <Worksheet ss:Name="Desglose Mensual">
  <Table>${monthlyRows.join('')}</Table>
 </Worksheet>
 <Worksheet ss:Name="Categorias">
  <Table>${categoryRows.join('')}</Table>
 </Worksheet>
 <Worksheet ss:Name="Movimientos">
  <Table>${movementRows.join('')}</Table>
 </Worksheet>
</Workbook>`;
}
