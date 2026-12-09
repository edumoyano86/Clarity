'use client';

import React, { useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Transaction, Account, RecurringTransaction, CreditCard, InstallmentPlan } from '@/lib/definitions';
import { calculateCashFlowForecast } from '@/lib/cash-flow';
import {
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Wallet,
  ArrowRight,
  Info,
  DollarSign,
  ShieldCheck,
  Receipt,
  Sparkles,
} from 'lucide-react';

interface CashFlowForecastProps {
  transactions: Transaction[];
  accounts: Account[];
  recurring: RecurringTransaction[];
  creditCards?: CreditCard[];
  installmentPlans?: InstallmentPlan[];
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
};

export function CashFlowForecastCard({
  transactions,
  accounts,
  recurring,
  creditCards = [],
  installmentPlans = [],
}: CashFlowForecastProps) {
  const forecast = useMemo(() => {
    return calculateCashFlowForecast({
      transactions,
      accounts,
      recurring,
      creditCards,
      installmentPlans,
      now: new Date(),
      targetSavingsPercent: 0.20,
    });
  }, [transactions, accounts, recurring, creditCards, installmentPlans]);

  const getStatusBadge = () => {
    switch (forecast.status) {
      case 'surplus':
        return (
          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 flex items-center gap-1.5 font-medium px-2.5 py-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Flujo Saludable
          </Badge>
        );
      case 'tight':
        return (
          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 flex items-center gap-1.5 font-medium px-2.5 py-1">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            Presupuesto Ajustado
          </Badge>
        );
      case 'danger':
        return (
          <Badge className="bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30 flex items-center gap-1.5 font-medium px-2.5 py-1">
            <AlertTriangle className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
            Alerta de Déficit
          </Badge>
        );
    }
  };

  // Porcentaje de cobertura de compromisos respecto al saldo líquido
  const obligationsCoverage = forecast.currentLiquidBalance > 0
    ? Math.min(100, Math.round((forecast.totalCommittedObligations / forecast.currentLiquidBalance) * 100))
    : 100;

  return (
    <Card className="border-border/60 shadow-sm overflow-hidden bg-gradient-to-br from-card via-card to-muted/20">
      <CardHeader className="pb-3 border-b border-border/40">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                <Sparkles className="h-4 w-4" />
              </div>
              <CardTitle className="text-base sm:text-lg font-semibold tracking-tight">
                Termómetro de Fin de Mes & Flujo de Caja
              </CardTitle>
            </div>
            <CardDescription className="text-xs sm:text-sm">
              Proyección inteligente de saldo y límite de gasto diario para llegar a fin de mes.
            </CardDescription>
          </div>
          <div className="self-start sm:self-auto">{getStatusBadge()}</div>
        </div>
      </CardHeader>

      <CardContent className="pt-4 space-y-4">
        {/* Métricas Principales */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 1. Saldo Proyectado */}
          <div className={`p-3.5 rounded-xl border ${
            forecast.isProjectedDeficit
              ? 'bg-red-500/5 border-red-500/20'
              : 'bg-emerald-500/5 border-emerald-500/20'
          }`}>
            <p className="text-xs text-muted-foreground font-medium flex items-center justify-between">
              <span>Saldo Proyectado Cierre</span>
              <Wallet className="h-3.5 w-3.5" />
            </p>
            <p className={`text-xl sm:text-2xl font-bold mt-1 tracking-tight ${
              forecast.isProjectedDeficit ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}>
              {formatCurrency(forecast.projectedMonthEndBalance)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {forecast.isProjectedDeficit
                ? 'Déficit estimado al 30/31'
                : 'Superávit libre previsto'}
            </p>
          </div>

          {/* 2. Límite Diario Seguro */}
          <div className="p-3.5 rounded-xl border bg-primary/5 border-primary/20">
            <p className="text-xs text-muted-foreground font-medium flex items-center justify-between">
              <span>Gasto Diario Seguro</span>
              <DollarSign className="h-3.5 w-3.5 text-primary" />
            </p>
            <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-primary">
              {formatCurrency(forecast.safeDailySpend)}
              <span className="text-xs font-normal text-muted-foreground ml-1">/ día</span>
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Disponible por día hasta fin de mes
            </p>
          </div>

          {/* 3. Compromisos Restantes */}
          <div className="p-3.5 rounded-xl border bg-muted/40 border-border/50">
            <p className="text-xs text-muted-foreground font-medium flex items-center justify-between">
              <span>Compromisos Pendientes</span>
              <Receipt className="h-3.5 w-3.5 text-muted-foreground" />
            </p>
            <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-foreground">
              {formatCurrency(forecast.totalCommittedObligations)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Cuentas ({formatCurrency(forecast.remainingCommittedBills)}) + Recurrentes
              {forecast.remainingCardInstallments && forecast.remainingCardInstallments > 0
                ? ` + Cuotas (${formatCurrency(forecast.remainingCardInstallments)})`
                : ''}
            </p>
          </div>

          {/* 4. Días Restantes */}
          <div className="p-3.5 rounded-xl border bg-muted/40 border-border/50">
            <p className="text-xs text-muted-foreground font-medium flex items-center justify-between">
              <span>Días para Cerrar el Mes</span>
              <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
            </p>
            <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-foreground">
              {forecast.daysRemainingInMonth}
              <span className="text-xs font-normal text-muted-foreground ml-1">días restantes</span>
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Horizonte temporal de cálculo
            </p>
          </div>
        </div>

        {/* Diagnóstico y Barra de Compromisos */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground font-medium">
              Compromisos vs Saldo Líquido Actual:
            </span>
            <span className="font-semibold text-foreground">
              {obligationsCoverage}% comprometido
            </span>
          </div>
          <Progress
            value={obligationsCoverage}
            className={`h-2 ${
              obligationsCoverage > 85
                ? '[&>div]:bg-red-500'
                : obligationsCoverage > 60
                ? '[&>div]:bg-amber-500'
                : '[&>div]:bg-emerald-500'
            }`}
          />
          <p className="text-xs text-muted-foreground italic pt-1">
            {forecast.statusMessage}
          </p>
        </div>
      </CardContent>

      <CardFooter className="pt-2 pb-3 px-6 border-t border-border/40 bg-muted/10 flex items-center justify-between">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="ghost" size="sm" className="text-xs h-8 text-primary hover:text-primary gap-1.5 p-0">
              <Info className="h-3.5 w-3.5" />
              ¿Cómo se calcula este límite diario?
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" />
                Matemática del Flujo de Caja
              </DialogTitle>
              <DialogDescription>
                Desglose transparente de cómo Clarity calcula tu saldo proyectado y límite diario seguro.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 text-sm">
              <div className="flex justify-between items-center py-1.5 border-b border-border/50">
                <span className="text-muted-foreground">Saldo Líquido en Mano Hoy:</span>
                <span className="font-semibold">{formatCurrency(forecast.currentLiquidBalance)}</span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border/50 text-emerald-600 dark:text-emerald-400">
                <span>(+) Ingresos pendientes por cobrar este mes:</span>
                <span className="font-semibold">+{formatCurrency(forecast.expectedRemainingIncomes)}</span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border/50 text-red-600 dark:text-red-400">
                <span>(-) Cuentas por pagar que vencen este mes:</span>
                <span className="font-semibold">-{formatCurrency(forecast.remainingCommittedBills)}</span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border/50 text-red-600 dark:text-red-400">
                <span>(-) Suscripciones y débitos recurrentes:</span>
                <span className="font-semibold">-{formatCurrency(forecast.remainingRecurringExpenses)}</span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border/50 text-amber-600 dark:text-amber-400">
                <span>(-) Meta de Ahorro recomendada (20%):</span>
                <span className="font-semibold">-{formatCurrency(forecast.targetSavings)}</span>
              </div>

              <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 space-y-1.5 mt-2">
                <div className="flex justify-between items-center font-bold text-base text-primary">
                  <span>Gasto Diario Seguro Resultante:</span>
                  <span>{formatCurrency(forecast.safeDailySpend)} / día</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Fórmula: (Saldo Líquido + Ingresos Pendientes - Compromisos - Meta de Ahorro) ÷ {forecast.daysRemainingInMonth} días restantes.
                </p>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <span className="text-[11px] text-muted-foreground">
          Actualizado al instante
        </span>
      </CardFooter>
    </Card>
  );
}

