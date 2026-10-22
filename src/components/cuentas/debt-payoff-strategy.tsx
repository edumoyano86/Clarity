'use client';

import { useState, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
import { Account } from '@/lib/definitions';
import {
  Flame,
  Snowflake,
  TrendingDown,
  Target,
  Sparkles,
  Calendar,
  CheckCircle2,
  ArrowRight,
  Wallet,
} from 'lucide-react';

interface DebtPayoffStrategyProps {
  accounts: Account[];
  onPayAccount?: (account: Account) => void;
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(amount);
};

export function DebtPayoffStrategy({ accounts, onPayAccount }: DebtPayoffStrategyProps) {
  const [strategy, setStrategy] = useState<'snowball' | 'avalanche'>('snowball');
  const [monthlyPaymentBudget, setMonthlyPaymentBudget] = useState('50000');

  const pendingAccounts = useMemo(() => {
    return accounts
      .filter((a) => a.status === 'pendiente' && a.amount > a.paidAmount)
      .map((a) => ({
        ...a,
        remaining: Math.max(0, a.amount - a.paidAmount),
      }));
  }, [accounts]);

  const totalRemainingDebt = useMemo(() => {
    return pendingAccounts.reduce((sum, a) => sum + a.remaining, 0);
  }, [pendingAccounts]);

  // Bola de nieve: Ordenar por menor saldo restante primero
  const snowballOrder = useMemo(() => {
    return [...pendingAccounts].sort((a, b) => a.remaining - b.remaining);
  }, [pendingAccounts]);

  // Avalancha: Ordenar por fecha de vencimiento más urgente primero
  const avalancheOrder = useMemo(() => {
    return [...pendingAccounts].sort((a, b) => a.dueDate - b.dueDate);
  }, [pendingAccounts]);

  const activePlan = strategy === 'snowball' ? snowballOrder : avalancheOrder;

  // Proyección de meses para liquidar con el presupuesto mensual
  const estimatedMonths = useMemo(() => {
    const budget = Number(monthlyPaymentBudget) || 0;
    if (budget <= 0 || totalRemainingDebt <= 0) return 0;
    return Math.ceil(totalRemainingDebt / budget);
  }, [monthlyPaymentBudget, totalRemainingDebt]);

  if (pendingAccounts.length === 0) {
    return null;
  }

  return (
    <Card className="border-primary/20 bg-gradient-to-b from-card to-muted/20">
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              <CardTitle>Plan Estratégico de Desendeudamiento</CardTitle>
            </div>
            <CardDescription className="mt-1">
              Optimiza el pago de tus pasivos utilizando métodos financieros probados.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-destructive font-semibold">
              {pendingAccounts.length} deudas activas ({formatCurrency(totalRemainingDebt)})
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        <Tabs value={strategy} onValueChange={(v) => setStrategy(v as 'snowball' | 'avalanche')}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <TabsList className="grid w-full sm:w-[400px] grid-cols-2">
              <TabsTrigger value="snowball" className="flex items-center gap-2">
                <Snowflake className="h-4 w-4 text-blue-500" />
                Bola de Nieve
              </TabsTrigger>
              <TabsTrigger value="avalanche" className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-500" />
                Avalancha (Urgencia)
              </TabsTrigger>
            </TabsList>

            <div className="flex items-center gap-2">
              <Label htmlFor="monthly-budget" className="text-xs text-muted-foreground whitespace-nowrap">
                Aporte mensual estimado:
              </Label>
              <div className="relative w-36">
                <Input
                  id="monthly-budget"
                  type="number"
                  min="1"
                  value={monthlyPaymentBudget}
                  onChange={(e) => setMonthlyPaymentBudget(e.target.value)}
                  className="h-8 text-xs font-semibold"
                  placeholder="50000"
                />
              </div>
            </div>
          </div>

          <TabsContent value="snowball" className="mt-4 space-y-4">
            <div className="p-3 rounded-lg border bg-blue-50/50 dark:bg-blue-950/20 text-xs text-blue-900 dark:text-blue-200">
              <strong>Estrategia Bola de Nieve:</strong> Paga el mínimo en todas y concentra tu excedente
              en liquidar primero la deuda de <strong>menor saldo absoluto</strong>. Cada deuda cancelada
              libera una cuota mensual que se transfiere inmediatamente a la siguiente.
            </div>
          </TabsContent>

          <TabsContent value="avalanche" className="mt-4 space-y-4">
            <div className="p-3 rounded-lg border bg-amber-50/50 dark:bg-amber-950/20 text-xs text-amber-900 dark:text-amber-200">
              <strong>Estrategia Avalancha:</strong> Prioriza las cuentas con <strong>vencimiento más cercano</strong> o
              mayor penalización por mora. Minimiza intereses punitorios y reduce el costo total de tu endeudamiento.
            </div>
          </TabsContent>
        </Tabs>

        {/* Proyección estimada */}
        {estimatedMonths > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg border bg-primary/5">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Proyección de Liquidación
              </p>
              <p className="text-sm font-medium">
                Con un aporte de <span className="text-primary font-bold">{formatCurrency(Number(monthlyPaymentBudget))}</span> por mes:
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <span className="text-2xl font-bold text-primary">{estimatedMonths}</span>
                <span className="text-xs text-muted-foreground ml-1">meses aprox.</span>
              </div>
              <Badge variant="outline" className="bg-background">
                Deuda Cero estimada
              </Badge>
            </div>
          </div>
        )}

        {/* Secuencia Ordenada de Pago */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Orden de Ataque Recomendado ({activePlan.length} objetivos)
          </h4>

          <div className="grid gap-2">
            {activePlan.map((account, index) => {
              const isFirstTarget = index === 0;
              const progress = account.amount > 0 ? (account.paidAmount / account.amount) * 100 : 0;
              return (
                <div
                  key={account.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg border text-sm transition-all ${
                    isFirstTarget
                      ? 'border-primary shadow-sm bg-primary/5 ring-1 ring-primary/20'
                      : 'bg-card'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Badge
                      variant={isFirstTarget ? 'default' : 'secondary'}
                      className="h-6 w-6 rounded-full p-0 flex items-center justify-center font-bold text-xs"
                    >
                      {index + 1}
                    </Badge>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{account.name}</span>
                        {isFirstTarget && (
                          <Badge variant="outline" className="text-primary border-primary/40 text-xs">
                            <Target className="mr-1 h-3 w-3" /> Foco Actual
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Saldo restante: <strong className="text-foreground">{formatCurrency(account.remaining)}</strong> de {formatCurrency(account.amount)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 sm:justify-end">
                    <div className="w-24 sm:w-32 space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Progreso</span>
                        <span>{progress.toFixed(0)}%</span>
                      </div>
                      <Progress value={progress} className="h-1.5" />
                    </div>

                    {onPayAccount && (
                      <Button
                        size="sm"
                        variant={isFirstTarget ? 'default' : 'outline'}
                        className="h-8 text-xs font-medium gap-1.5 shrink-0"
                        onClick={() => onPayAccount(account)}
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        Abonar
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

