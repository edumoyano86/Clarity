'use client';

import React, { useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { calculateClarityScore, ClarityScoreResult } from '@/lib/clarity-score';
import {
  Award,
  Sparkles,
  TrendingUp,
  ShieldCheck,
  CheckCircle2,
  ArrowUpRight,
  Target,
} from 'lucide-react';

interface ClarityScoreWidgetProps {
  balance: number;
  totalIngresos: number;
  totalGastos: number;
  pendingDebt: number;
  savingsGoalsCount?: number;
  transactionsCount?: number;
}

export function ClarityScoreWidget({
  balance,
  totalIngresos,
  totalGastos,
  pendingDebt,
  savingsGoalsCount = 0,
  transactionsCount = 0,
}: ClarityScoreWidgetProps) {
  const result: ClarityScoreResult = useMemo(() => {
    return calculateClarityScore({
      balance,
      totalIngresos,
      totalGastos,
      pendingDebt,
      savingsGoalsCount,
      transactionsCount,
    });
  }, [balance, totalIngresos, totalGastos, pendingDebt, savingsGoalsCount, transactionsCount]);

  const scorePercentage = Math.round((result.totalScore / 1000) * 100);

  return (
    <Card className="border-primary/20 bg-gradient-to-br from-card via-card to-primary/5">
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                Clarity Score · Salud Financiera
              </CardTitle>
              <CardDescription className="text-xs">
                Índice algorítmico que evalúa tu resiliencia patrimonial de 0 a 1000 puntos.
              </CardDescription>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="text-xs font-bold py-1 px-2.5 bg-background shadow-sm"
              style={{ borderColor: result.tierColor, color: result.tierColor }}
            >
              {result.tierBadge} · {result.tierName}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Marcador Principal */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border bg-muted/20">
          <div className="space-y-1">
            <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
              Tu Puntuación Actual
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
                {result.totalScore}
              </span>
              <span className="text-xs text-muted-foreground font-semibold">/ 1000 pts</span>
            </div>
          </div>

          <div className="flex-1 max-w-xs space-y-1.5 sm:text-right">
            <div className="flex justify-between sm:justify-end gap-2 text-xs text-muted-foreground">
              <span>Nivel de Salud</span>
              <span className="font-bold text-foreground">{scorePercentage}%</span>
            </div>
            <Progress value={scorePercentage} className="h-2.5" />
          </div>
        </div>

        {/* Los 4 Pilares Fundamentales */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          {Object.entries(result.pillars).map(([key, pillar]) => {
            const pillarPercent = Math.round((pillar.score / pillar.maxScore) * 100);
            return (
              <div key={key} className="p-3 rounded-lg border bg-card space-y-2">
                <div className="flex items-center justify-between font-semibold">
                  <span>{pillar.name}</span>
                  <span className="text-primary font-bold">{pillar.score}/{pillar.maxScore}</span>
                </div>
                <Progress value={pillarPercent} className="h-1.5" />
                <p className="text-[11px] text-muted-foreground leading-tight">
                  {pillar.description}
                </p>
              </div>
            );
          })}
        </div>

        {/* Recomendación Destacada para Subir de Nivel */}
        {result.recommendations.length > 0 && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border bg-primary/5 text-xs">
            <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <span className="font-bold text-foreground">Para subir al siguiente nivel:</span>
              <p className="text-muted-foreground leading-relaxed">
                {result.recommendations[0]}
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

