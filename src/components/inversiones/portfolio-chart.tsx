'use client';

import React from 'react';
import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { type ChartConfig, ChartContainer, ChartTooltipContent } from '@/components/ui/chart';
import { PortfolioDataPoint } from '@/lib/definitions';
import { AlertCircle, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { Button } from '../ui/button';
import { PortfolioPeriod } from '@/app/(main)/inversiones/page';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import { useUserPreferences } from '@/context/user-preferences-context';
import { formatMoney } from '@/lib/currency';


interface PortfolioChartProps {
    chartData: PortfolioDataPoint[];
    totalValue: number;
    isLoading: boolean;
    period: PortfolioPeriod;
    setPeriod: (period: PortfolioPeriod) => void;
    showInArs?: boolean;
    dollarRate?: number;
}

const formatCurrency = (amount: number, showInArs?: boolean, dollarRate = 1450) => {
    const safeRate = dollarRate > 0 ? dollarRate : 1450;
    if (showInArs) {
        return formatMoney(amount, 'ARS');
    }
    return formatMoney(amount / safeRate, 'USD');
};

export function PortfolioChart({ chartData, totalValue, isLoading, period, setPeriod, showInArs, dollarRate }: PortfolioChartProps) {
    const { dollarRate: preferredDollarRate } = useUserPreferences();
    const effectiveDollarRate = dollarRate && dollarRate > 0 ? dollarRate : preferredDollarRate;
    const chartConfig = {
        value: {
            label: `Valor (${showInArs ? 'ARS' : 'USD'})`,
            color: 'hsl(var(--chart-1))',
        },
    } satisfies ChartConfig;
    
    const hasData = chartData.length > 0 && chartData.some(d => d.value !== null && d.value > 0);
    const periodOptions: { label: string; value: PortfolioPeriod }[] = [
        { label: '7D', value: 7 },
        { label: '30D', value: 30 },
        { label: '90D', value: 90 },
    ];
    
    return (
        <Card>
            <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                        <CardTitle>Evolución del Portafolio</CardTitle>
                        <CardDescription>
                            Valor total del portafolio. Valor actual: {formatCurrency(totalValue, showInArs, effectiveDollarRate)}
                        </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                         {periodOptions.map(p => (
                            <Button
                                key={p.value}
                                variant={period === p.value ? 'default' : 'outline'}
                                size="sm"
                                onClick={() => setPeriod(p.value)}
                                disabled={isLoading}
                            >
                                {p.label}
                            </Button>
                        ))}
                    </div>
                </div>
            </CardHeader>
            <CardContent>
                {isLoading ? (
                    <div className="flex h-[350px] w-full items-center justify-center">
                        <div className="flex flex-col items-center justify-center gap-4 rounded-lg bg-background p-6 text-center shadow-sm">
                            <Alert className="max-w-sm">
                                <AlertCircle className="h-4 w-4" />
                                <AlertTitle>Cargando Datos del Mercado</AlertTitle>
                                <AlertDescription>
                                    Para darte datos precisos, consultamos APIs externas con límites de uso. La carga inicial puede demorar unos segundos. <br/> Agradecemos tu paciencia.
                                </AlertDescription>
                            </Alert>
                            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground mt-4" />
                        </div>
                    </div>
                ) : hasData ? (
                    <ChartContainer config={chartConfig} className="h-[350px] w-full">
                        <AreaChart data={chartData} margin={{ left: 12, right: 12, top: 10 }}>
                            <defs>
                                <linearGradient id="fillValue" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="var(--color-value)" stopOpacity={0.8} />
                                    <stop offset="95%" stopColor="var(--color-value)" stopOpacity={0.1} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid vertical={false} strokeDasharray="3 3" />
                            <XAxis
                                dataKey="date"
                                tickLine={false}
                                axisLine={false}
                                tickMargin={8}
                                tickFormatter={(value) => format(new Date(value), "MMM d")}
                                minTickGap={30}
                            />
                            <YAxis
                                tickLine={false}
                                axisLine={false}
                                tickMargin={8}
                                tickFormatter={(value) => formatCurrency(value as number, showInArs, effectiveDollarRate)}
                                width={80}
                            />
                            <Tooltip
                                content={<ChartTooltipContent
                                    formatter={(value) => formatCurrency(value as number, showInArs, effectiveDollarRate)}
                                    labelFormatter={(label) => {
                                        if (!label) return '';
                                        const date = new Date(Number(label));
                                        if (isNaN(date.getTime())) return '';
                                        return format(date, "PPP");
                                    }}
                                    indicator="dot"
                                />}
                            />
                            <Area
                                connectNulls
                                dataKey="value"
                                type="monotone"
                                fill="url(#fillValue)"
                                stroke="var(--color-value)"
                                stackId="a"
                                strokeWidth={2}
                            />
                        </AreaChart>
                    </ChartContainer>
                ) : (
                    <div className="flex h-[350px] items-center justify-center">
                        <p className="text-muted-foreground text-center">
                            No hay suficientes datos históricos para mostrar el gráfico.
                        </p>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
