'use client';

import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Info } from 'lucide-react';
import type { Transaction } from '@/lib/definitions';
import { useUserPreferences } from '@/context/user-preferences-context';
import {
  buildMonthlyComparisonSeries,
  formatNativeMoney,
  type ComparisonLensMode,
} from '@/lib/multi-currency';

interface MonthlyComparisonChartProps {
  transactions: Transaction[];
}

const LENS_OPTIONS: Array<{ id: ComparisonLensMode; label: string; hint: string }> = [
  {
    id: 'nominal',
    label: 'ARS Nominal',
    hint: 'Montos históricos exactos sin alterar ningún registro.',
  },
  {
    id: 'ipc_adjusted',
    label: 'Comparativa IPC',
    hint: 'Vista comparativa: expresa meses anteriores a poder adquisitivo del mes actual (solo lectura).',
  },
  {
    id: 'constant_usd',
    label: 'USD Constantes',
    hint: 'Vista comparativa: expresa cada mes en dólares al tipo de cambio histórico de referencia.',
  },
];

export function MonthlyComparisonChart({ transactions }: MonthlyComparisonChartProps) {
  const [lens, setLens] = useState<ComparisonLensMode>('nominal');
  const { dollarRate } = useUserPreferences();

  const data = useMemo(
    () =>
      buildMonthlyComparisonSeries(transactions, {
        monthsBack: 6,
        lens,
        currentDollarRate: dollarRate,
      }),
    [transactions, lens, dollarRate]
  );

  const activeLens = LENS_OPTIONS.find((opt) => opt.id === lens) || LENS_OPTIONS[0];
  const isUsd = lens === 'constant_usd';

  const formatMetric = (val: number) =>
    formatNativeMoney(val, isUsd ? 'USD' : 'ARS');

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CardTitle>Comparativa Mensual Histórica (6 meses)</CardTitle>
              {lens !== 'nominal' && (
                <Badge variant="secondary" className="text-[10px]">
                  Solo lectura
                </Badge>
              )}
            </div>
            <CardDescription className="flex items-center gap-1.5 mt-1">
              <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span>{activeLens.hint}</span>
            </CardDescription>
          </div>

          <div className="inline-flex rounded-lg border bg-muted/50 p-0.5 text-xs self-start">
            {LENS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLens(opt.id)}
                className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  lens === opt.id
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-[290px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12 }}
                stroke="hsl(var(--muted-foreground))"
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11 }}
                stroke="hsl(var(--muted-foreground))"
                width={76}
                tickFormatter={(value: number) =>
                  isUsd
                    ? `US$${Math.round(value).toLocaleString('en-US')}`
                    : `$${Math.round(value / 1000).toLocaleString('es-AR')}k`
                }
              />
              <Tooltip
                cursor={{ fill: 'hsl(var(--muted)/0.35)' }}
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const point = payload[0].payload as (typeof data)[number];
                  return (
                    <div className="rounded-xl border bg-background/95 p-3 shadow-md text-xs space-y-1.5">
                      <p className="font-semibold capitalize">{point.label} ({point.monthKey})</p>
                      <div className="space-y-0.5">
                        <p className="text-emerald-600 font-medium">
                          Ingresos: {formatMetric(point.displayIngresos)}
                        </p>
                        <p className="text-destructive font-medium">
                          Gastos: {formatMetric(point.displayGastos)}
                        </p>
                        <p className="font-semibold">
                          Neto: {formatMetric(point.displayNeto)}
                        </p>
                      </div>
                      {lens !== 'nominal' && (
                        <div className="pt-1 border-t text-[11px] text-muted-foreground space-y-0.5">
                          <p>
                            Nominal original: +{formatNativeMoney(point.nominalIngresos, 'ARS')} / -{formatNativeMoney(point.nominalGastos, 'ARS')}
                          </p>
                          <p>
                            {lens === 'ipc_adjusted'
                              ? `Factor IPC aplicado: x${point.adjustmentFactor.toFixed(2)}`
                              : `TC ref. del mes: $${point.referenceRate.toLocaleString('es-AR')}`}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="displayIngresos" name="Ingresos" fill="hsl(var(--chart-2))" radius={[4, 4, 0, 0]} />
              <Bar dataKey="displayGastos" name="Gastos" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
