'use client';

import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Transaction, MoneyLeakItem } from '@/lib/definitions';
import { analyzeMoneyLeaks } from '@/lib/money-leaks';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  Sparkles,
  TrendingDown,
  AlertTriangle,
  Coffee,
  Candy,
  UtensilsCrossed,
  Car,
  Tv,
  Music,
  ShoppingBag,
  Dumbbell,
  Cloud,
  ChevronDown,
  ChevronUp,
  PiggyBank,
  CheckCircle2,
  HelpCircle,
  Lightbulb,
} from 'lucide-react';

interface MoneyLeaksWidgetProps {
  transactions: Transaction[];
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
};

export function MoneyLeaksWidget({ transactions }: MoneyLeaksWidgetProps) {
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);

  const analysis = useMemo(() => {
    return analyzeMoneyLeaks(transactions, 30);
  }, [transactions]);

  const toggleExpand = (id: string) => {
    setExpandedItemId((prev) => (prev === id ? null : id));
  };

  const renderIcon = (iconName: string) => {
    switch (iconName) {
      case 'Coffee':
        return <Coffee className="h-4 w-4" />;
      case 'Candy':
        return <Candy className="h-4 w-4" />;
      case 'UtensilsCrossed':
        return <UtensilsCrossed className="h-4 w-4" />;
      case 'Car':
        return <Car className="h-4 w-4" />;
      case 'Tv':
        return <Tv className="h-4 w-4" />;
      case 'Music':
        return <Music className="h-4 w-4" />;
      case 'Dumbbell':
        return <Dumbbell className="h-4 w-4" />;
      case 'Cloud':
        return <Cloud className="h-4 w-4" />;
      default:
        return <ShoppingBag className="h-4 w-4" />;
    }
  };

  const renderLeakCard = (item: MoneyLeakItem) => {
    const isExpanded = expandedItemId === item.id;

    return (
      <div
        key={item.id}
        className="rounded-xl border border-border/70 bg-card p-3.5 space-y-3 transition-colors hover:border-primary/40 shadow-2xs"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
              {renderIcon(item.icon)}
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-sm font-semibold text-foreground">{item.title}</span>
                <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                  {item.categoryLabel}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {item.frequencyDescription}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className="text-sm font-bold text-foreground">
              {formatCurrency(item.monthlyTotal)}
              <span className="text-[11px] font-normal text-muted-foreground ml-1">/ mes</span>
            </p>
            <p className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
              {formatCurrency(item.annualProjected)} / año
            </p>
          </div>
        </div>

        {/* Consejo inteligente */}
        <div className="flex items-start gap-2 p-2 rounded-lg bg-muted/40 text-xs text-muted-foreground">
          <Lightbulb className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
          <span>{item.savingsSuggestion}</span>
        </div>

        {/* Botón para ver movimientos detectados */}
        <div className="pt-1 flex items-center justify-between border-t border-border/40">
          <button
            type="button"
            onClick={() => toggleExpand(item.id)}
            className="text-[11px] font-medium text-primary hover:underline flex items-center gap-1"
          >
            <span>{isExpanded ? 'Ocultar compras' : `Ver ${item.detectedTransactions.length} consumos detectados`}</span>
            {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>

        {/* Detalle expandido */}
        {isExpanded && (
          <div className="pt-2 border-t border-border/50 space-y-1.5 text-xs animate-in fade-in-50">
            {item.detectedTransactions.map((tx, idx) => (
              <div key={idx} className="flex items-center justify-between py-1 px-2 rounded bg-muted/20">
                <span className="text-muted-foreground truncate max-w-[65%]">
                  {tx.description} · <span className="text-[10px]">{format(new Date(tx.date), "d MMM", { locale: es })}</span>
                </span>
                <span className="font-semibold text-foreground">{formatCurrency(tx.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <Card className="border-border/60 shadow-sm overflow-hidden">
      <CardHeader className="pb-3 border-b border-border/40">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <TrendingDown className="h-4 w-4" />
              </div>
              <CardTitle className="text-base sm:text-lg font-semibold tracking-tight">
                Auditor de Gastos Hormiga & Suscripciones
              </CardTitle>
            </div>
            <CardDescription className="text-xs">
              Detección de microconsumos repetitivos y servicios fijos que drenan tu presupuesto.
            </CardDescription>
          </div>

          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 font-medium px-2.5 py-1">
            {analysis.antExpenses.length + analysis.subscriptions.length} Fugas Detectadas
          </Badge>
        </div>

        {/* Métricas Consolidadas de Fugas */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
          <div className="p-3 rounded-lg border bg-card">
            <p className="text-[11px] text-muted-foreground font-medium">Fugas Totales (30 días)</p>
            <p className="text-lg font-bold text-foreground mt-0.5">
              {formatCurrency(analysis.totalMonthlyLeakAmount)}
            </p>
          </div>

          <div className="p-3 rounded-lg border bg-amber-500/5 border-amber-500/20">
            <p className="text-[11px] text-muted-foreground font-medium">Impacto Anual Proyectado</p>
            <p className="text-lg font-bold text-amber-600 dark:text-amber-400 mt-0.5">
              {formatCurrency(analysis.totalAnnualProjectedLeak)}
            </p>
          </div>

          <div className="p-3 rounded-lg border bg-emerald-500/5 border-emerald-500/20">
            <p className="text-[11px] text-muted-foreground font-medium flex items-center justify-between">
              <span>Ahorro Potencial</span>
              <PiggyBank className="h-3.5 w-3.5 text-emerald-500" />
            </p>
            <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
              +{formatCurrency(analysis.savingsPotentialAnnual)} / año
            </p>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 space-y-4">
        {analysis.antExpenses.length === 0 && analysis.subscriptions.length === 0 ? (
          <div className="p-6 text-center rounded-xl border border-dashed text-muted-foreground text-xs space-y-2">
            <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
            <p className="font-semibold text-foreground text-sm">¡Felicitaciones!</p>
            <p>No detectamos patrones de gastos hormiga ni suscripciones abultadas en tus últimos 30 días.</p>
          </div>
        ) : (
          <Tabs defaultValue="hormiga" className="space-y-3">
            <TabsList className="grid w-full grid-cols-2 max-w-sm">
              <TabsTrigger value="hormiga" className="text-xs gap-1.5">
                <span>🐜 Gastos Hormiga</span>
                <Badge variant="secondary" className="text-[10px] h-4 px-1 py-0">
                  {analysis.antExpenses.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="suscripciones" className="text-xs gap-1.5">
                <span>🔄 Suscripciones</span>
                <Badge variant="secondary" className="text-[10px] h-4 px-1 py-0">
                  {analysis.subscriptions.length}
                </Badge>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="hormiga" className="space-y-3">
              {analysis.antExpenses.length === 0 ? (
                <p className="text-xs text-muted-foreground italic py-4 text-center">
                  No hay gastos hormiga recurrentes en los últimos 30 días.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {analysis.antExpenses.map(renderLeakCard)}
                </div>
              )}
            </TabsContent>

            <TabsContent value="suscripciones" className="space-y-3">
              {analysis.subscriptions.length === 0 ? (
                <p className="text-xs text-muted-foreground italic py-4 text-center">
                  No se detectaron débitos de streaming o suscripciones en este período.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {analysis.subscriptions.map(renderLeakCard)}
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
}

