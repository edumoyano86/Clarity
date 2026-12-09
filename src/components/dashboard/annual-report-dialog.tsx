'use client';

import React, { useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useUser } from '@/firebase';
import {
  CalendarRange,
  FileSpreadsheet,
  Landmark,
  Printer,
  TrendingUp,
} from 'lucide-react';
import type {
  Account,
  Categoria,
  InstallmentPlan,
  Investment,
  Transaction,
  WalletAccount,
} from '@/lib/definitions';
import {
  buildAnnualExcelSpreadsheetMl,
  buildAnnualReportSummary,
} from '@/lib/annual-report';

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);

interface AnnualReportDialogProps {
  transactions: Transaction[];
  categories: Categoria[];
  accounts?: Account[];
  wallets?: WalletAccount[];
  investments?: Investment[];
  installmentPlans?: InstallmentPlan[];
  dollarRate?: number;
}

export function AnnualReportDialog({
  transactions,
  categories,
  accounts = [],
  wallets = [],
  investments = [],
  installmentPlans = [],
  dollarRate = 1200,
}: AnnualReportDialogProps) {
  const { user } = useUser();
  const currentYear = new Date().getFullYear();

  const availableYears = useMemo(() => {
    const set = new Set<number>([currentYear]);
    transactions.forEach((tx) => {
      const y = new Date(tx.date).getFullYear();
      if (Number.isFinite(y) && y > 2000 && y < 2100) set.add(y);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [transactions, currentYear]);

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [isOpen, setIsOpen] = useState(false);

  const summary = useMemo(
    () =>
      buildAnnualReportSummary({
        year: selectedYear,
        transactions,
        categories,
        accounts,
        wallets,
        investments,
        installmentPlans,
        dollarRate,
      }),
    [selectedYear, transactions, categories, accounts, wallets, investments, installmentPlans, dollarRate]
  );

  const handleDownloadExcel = () => {
    const xml = buildAnnualExcelSpreadsheetMl(summary, transactions, categories);
    const blob = new Blob(['\uFEFF' + xml], {
      type: 'application/vnd.ms-excel;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `clarity_reporte_anual_${selectedYear}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setIsOpen(true)}
        className="gap-1.5 text-xs font-medium h-9"
      >
        <CalendarRange className="h-4 w-4 text-emerald-600" />
        Reporte Anual (PDF / Excel)
      </Button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-6 sm:p-8 print:p-0 print:border-none print:shadow-none">
          <DialogHeader className="print:hidden flex flex-row items-center justify-between gap-3">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" />
              Consolidado Contable y Patrimonial
            </DialogTitle>
            <div className="flex items-center gap-2 pr-6">
              <span className="text-xs text-muted-foreground">Año:</span>
              <Select
                value={String(selectedYear)}
                onValueChange={(v) => setSelectedYear(parseInt(v, 10) || currentYear)}
              >
                <SelectTrigger className="w-28 h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableYears.map((yr) => (
                    <SelectItem key={yr} value={String(yr)}>
                      {yr}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </DialogHeader>

          <div id="printable-annual-report" className="space-y-5 text-foreground print:space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-3 gap-2">
              <div>
                <h2 className="text-xl font-bold tracking-tight">
                  CLARITY · Balance Anual {selectedYear}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Titular: <strong>{user?.displayName || user?.email}</strong> · {summary.txCount}{' '}
                  movimientos registrados en {selectedYear}
                </p>
              </div>
              <Badge variant="outline" className="text-xs w-fit">
                Emitido: {new Date().toLocaleDateString('es-AR')}
              </Badge>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg border bg-muted/20">
                <p className="text-[10px] uppercase font-bold text-muted-foreground">Ingresos {selectedYear}</p>
                <p className="text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(summary.totalIngresos)}
                </p>
              </div>
              <div className="p-3 rounded-lg border bg-muted/20">
                <p className="text-[10px] uppercase font-bold text-muted-foreground">Egresos Totales</p>
                <p className="text-base sm:text-lg font-bold text-destructive">
                  {formatCurrency(summary.totalEgresos)}
                </p>
              </div>
              <div className="p-3 rounded-lg border bg-muted/20">
                <p className="text-[10px] uppercase font-bold text-muted-foreground">Ahorro Neto Anual</p>
                <p className="text-base sm:text-lg font-bold text-primary">
                  {formatCurrency(summary.netSavings)}
                </p>
              </div>
              <div className="p-3 rounded-lg border bg-muted/20">
                <p className="text-[10px] uppercase font-bold text-muted-foreground">Tasa de Ahorro</p>
                <p className="text-base sm:text-lg font-bold">{summary.savingsRate.toFixed(1)}%</p>
              </div>
            </div>

            <div className="p-4 rounded-xl border bg-muted/10 space-y-2">
              <h4 className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Landmark className="h-3.5 w-3.5 text-primary" />
                Foto Patrimonial y Pasivos Actuales
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <div className="p-2 rounded border bg-background">
                  <span className="text-[10px] text-muted-foreground block">Billeteras</span>
                  <strong>{formatCurrency(summary.patrimony.walletsTotalArs)}</strong>
                </div>
                <div className="p-2 rounded border bg-background">
                  <span className="text-[10px] text-muted-foreground block">Inversiones</span>
                  <strong>{formatCurrency(summary.patrimony.investmentsCostOrEstimatedArs)}</strong>
                </div>
                <div className="p-2 rounded border bg-background">
                  <span className="text-[10px] text-muted-foreground block">Cuentas Pendientes</span>
                  <strong className="text-destructive">
                    {formatCurrency(summary.patrimony.pendingAccountsDebtArs)}
                  </strong>
                </div>
                <div className="p-2 rounded border bg-background">
                  <span className="text-[10px] text-muted-foreground block">Cuotas Restantes</span>
                  <strong className="text-destructive">
                    {formatCurrency(summary.patrimony.pendingInstallmentsDebtArs)}
                  </strong>
                </div>
                <div className="p-2 rounded border bg-primary/5 border-primary/30">
                  <span className="text-[10px] text-primary block">Patrimonio Neto Est.</span>
                  <strong className="text-primary">
                    {formatCurrency(summary.patrimony.netEstimatedPatrimonyArs)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border overflow-hidden">
                <div className="px-3 py-2 bg-muted/40 border-b text-xs font-bold">
                  Desglose Mensual ({selectedYear})
                </div>
                <div className="max-h-72 overflow-y-auto print:max-h-none">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/20 text-muted-foreground">
                      <tr>
                        <th className="text-left p-2">Mes</th>
                        <th className="text-right p-2">Ingresos</th>
                        <th className="text-right p-2">Egresos</th>
                        <th className="text-right p-2">Ahorro</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.monthlyBreakdown.map((m) => (
                        <tr key={m.monthIndex} className="border-t">
                          <td className="p-2 font-medium">{m.monthLabel}</td>
                          <td className="p-2 text-right text-emerald-600 dark:text-emerald-400">
                            {formatCurrency(m.ingresos)}
                          </td>
                          <td className="p-2 text-right text-destructive">
                            {formatCurrency(m.gastos + m.pagos)}
                          </td>
                          <td className="p-2 text-right font-semibold">
                            {formatCurrency(m.ahorroNeto)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border overflow-hidden">
                <div className="px-3 py-2 bg-muted/40 border-b text-xs font-bold">
                  Principales Categorías Anuales
                </div>
                <div className="max-h-72 overflow-y-auto print:max-h-none">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/20 text-muted-foreground">
                      <tr>
                        <th className="text-left p-2">Categoría</th>
                        <th className="text-right p-2">50/30/20</th>
                        <th className="text-right p-2">Total</th>
                        <th className="text-right p-2">%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.categoryTotals.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-4 text-center text-muted-foreground">
                            Sin egresos registrados en {selectedYear}.
                          </td>
                        </tr>
                      ) : (
                        summary.categoryTotals.slice(0, 12).map((c) => (
                          <tr key={c.categoryId} className="border-t">
                            <td className="p-2 font-medium">{c.name}</td>
                            <td className="p-2 text-right capitalize text-muted-foreground">
                              {c.classification}
                            </td>
                            <td className="p-2 text-right font-semibold">
                              {formatCurrency(c.amount)}
                            </td>
                            <td className="p-2 text-right text-muted-foreground">
                              {c.percentageOfExpenses.toFixed(1)}%
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="mt-4 print:hidden flex flex-wrap items-center justify-between gap-2 border-t pt-4">
            <Button variant="ghost" onClick={() => setIsOpen(false)}>
              Cerrar
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={handleDownloadExcel} className="gap-2">
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                Descargar Excel Multi-Hoja (.xls)
              </Button>
              <Button onClick={() => window.print()} className="gap-2">
                <Printer className="h-4 w-4" />
                Imprimir / Guardar PDF
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
