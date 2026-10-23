'use client';

import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { useUser } from '@/firebase';
import {
  FileText,
  Printer,
  Sparkles,
  Download,
  Loader2,
  TrendingUp,
  CheckCircle2,
  Calendar,
  ShieldCheck,
  Award,
} from 'lucide-react';
import { generateMonthlyExecutiveReport, MonthlyReportOutput } from '@/ai/flows/monthly-report';

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
};

interface MonthlyReportDialogProps {
  totalIngresos: number;
  totalGastos: number;
  periodoLabel: string;
  topCategories?: { name: string; amount: number }[];
  needsAmount?: number;
  wantsAmount?: number;
}

export function MonthlyReportDialog({
  totalIngresos,
  totalGastos,
  periodoLabel,
  topCategories = [],
  needsAmount = 0,
  wantsAmount = 0,
}: MonthlyReportDialogProps) {
  const { user } = useUser();
  const [isOpen, setIsOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiReport, setAiReport] = useState<MonthlyReportOutput | null>(null);

  const savingsAmount = Math.max(0, totalIngresos - totalGastos);
  const savingsRate = totalIngresos > 0 ? (savingsAmount / totalIngresos) * 100 : 0;

  const handleOpenReport = async () => {
    setIsOpen(true);
    if (!aiReport) {
      setIsGenerating(true);
      try {
        const report = await generateMonthlyExecutiveReport({
          monthName: periodoLabel,
          totalIngresos,
          totalGastos,
          savingsAmount,
          savingsRate,
          needsAmount,
          wantsAmount,
          topCategories: topCategories.slice(0, 5),
        });
        setAiReport(report);
      } catch (err) {
        console.error('Error al generar informe:', err);
      } finally {
        setIsGenerating(false);
      }
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={handleOpenReport}
        className="gap-1.5 text-xs font-medium h-9"
      >
        <FileText className="h-4 w-4 text-primary" />
        Reporte Ejecutivo PDF
      </Button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-6 sm:p-8 print:p-0 print:border-none print:shadow-none">
          <div id="printable-report" className="space-y-6 text-foreground print:space-y-4">
            {/* Header del Reporte */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-4 gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-lg bg-primary flex items-center justify-center text-primary-foreground font-black text-sm">
                    C
                  </div>
                  <h2 className="text-xl font-bold tracking-tight">CLARITY · Informe Financiero</h2>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Período: <strong>{periodoLabel}</strong> · Usuario: <strong>{user?.displayName || user?.email}</strong>
                </p>
              </div>

              <div className="flex items-center gap-2 text-right">
                <Badge variant="outline" className="text-xs font-semibold py-1">
                  Fecha de Emisión: {new Date().toLocaleDateString('es-AR')}
                </Badge>
              </div>
            </div>

            {/* Cuadrícula de KPIs Clave */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg border bg-muted/20 space-y-1">
                <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                  Ingresos
                </span>
                <p className="text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(totalIngresos)}
                </p>
              </div>

              <div className="p-3 rounded-lg border bg-muted/20 space-y-1">
                <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                  Gastos Totales
                </span>
                <p className="text-base sm:text-lg font-bold text-destructive">
                  {formatCurrency(totalGastos)}
                </p>
              </div>

              <div className="p-3 rounded-lg border bg-muted/20 space-y-1">
                <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                  Ahorro Neto
                </span>
                <p className="text-base sm:text-lg font-bold text-primary">
                  {formatCurrency(savingsAmount)}
                </p>
              </div>

              <div className="p-3 rounded-lg border bg-muted/20 space-y-1">
                <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                  Tasa de Ahorro
                </span>
                <p className="text-base sm:text-lg font-bold">
                  {savingsRate.toFixed(1)}%
                </p>
              </div>
            </div>

            {/* Diagnóstico Ejecutivo Redactado por IA */}
            <div className="p-4 rounded-xl border bg-primary/5 space-y-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <h4 className="text-xs uppercase font-bold tracking-wider text-primary">
                  Diagnóstico Ejecutivo Inteligente
                </h4>
              </div>

              {isGenerating ? (
                <div className="py-4 flex items-center justify-center text-xs text-muted-foreground gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Redactando análisis ejecutivo con Gemini AI...
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-foreground/90 whitespace-pre-wrap">
                  {aiReport?.executiveSummary}
                </p>
              )}
            </div>

            {/* Cumplimiento Regla 50/30/20 */}
            <div className="p-4 rounded-xl border space-y-3">
              <h4 className="text-xs uppercase font-bold tracking-wider text-muted-foreground">
                Balance Estructural (Regla 50/30/20)
              </h4>

              <div className="grid gap-3 sm:grid-cols-3 text-xs">
                <div className="space-y-1.5 p-2.5 rounded-lg border bg-muted/10">
                  <div className="flex justify-between font-medium">
                    <span>Necesidades (Ideal 50%)</span>
                    <span className="font-bold">{formatCurrency(needsAmount)}</span>
                  </div>
                  <Progress
                    value={totalIngresos > 0 ? (needsAmount / totalIngresos) * 100 : 0}
                    className="h-2"
                  />
                </div>

                <div className="space-y-1.5 p-2.5 rounded-lg border bg-muted/10">
                  <div className="flex justify-between font-medium">
                    <span>Deseos (Ideal 30%)</span>
                    <span className="font-bold">{formatCurrency(wantsAmount)}</span>
                  </div>
                  <Progress
                    value={totalIngresos > 0 ? (wantsAmount / totalIngresos) * 100 : 0}
                    className="h-2"
                  />
                </div>

                <div className="space-y-1.5 p-2.5 rounded-lg border bg-muted/10">
                  <div className="flex justify-between font-medium">
                    <span>Ahorro (Ideal 20%)</span>
                    <span className="font-bold">{formatCurrency(savingsAmount)}</span>
                  </div>
                  <Progress
                    value={totalIngresos > 0 ? (savingsAmount / totalIngresos) * 100 : 0}
                    className="h-2"
                  />
                </div>
              </div>
            </div>

            {/* Logros Clave y Próxima Acción */}
            {aiReport && (
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="p-3.5 rounded-lg border bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
                    <Award className="h-4 w-4" />
                    Victorias Financieras del Período
                  </div>
                  <ul className="space-y-1 text-muted-foreground list-disc list-inside">
                    {aiReport.keyWins.map((win, idx) => (
                      <li key={idx} className="leading-snug">{win}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3.5 rounded-lg border bg-blue-50/40 dark:bg-blue-950/20 space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-blue-800 dark:text-blue-300">
                    <CheckCircle2 className="h-4 w-4" />
                    Objetivo Recomendado para el Próximo Mes
                  </div>
                  <p className="text-muted-foreground leading-relaxed">
                    {aiReport.criticalRecommendation}
                  </p>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="mt-4 print:hidden flex items-center justify-between gap-2 border-t pt-4">
            <Button variant="ghost" onClick={() => setIsOpen(false)}>
              Cerrar
            </Button>
            <Button onClick={handlePrint} className="gap-2">
              <Printer className="h-4 w-4" />
              Imprimir / Guardar en PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

