'use client';

import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { BellRing, Coins, Loader2, Plus, Scale, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { useUserPreferences } from '@/context/user-preferences-context';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { formatMoney } from '@/lib/currency';
import type {
  Investment,
  InvestmentDividend,
  InvestmentTrade,
  PriceData,
  PriceHistory,
  RiskProfile,
} from '@/lib/definitions';
import {
  calculateRealizedVsUnrealizedSummary,
  calculateRebalancingSuggestions,
  evaluatePriceTargetAlerts,
} from '@/lib/investments-pro';

interface InvestmentsProPanelsProps {
  userId: string;
  investments: Investment[];
  currentPrices: PriceData;
  priceHistory: PriceHistory;
  trades: InvestmentTrade[];
  dividends: InvestmentDividend[];
}

const RISK_LABELS: Record<RiskProfile, string> = {
  conservador: 'Conservador (65% Renta Fija / 25% Acciones / 10% Cripto)',
  moderado: 'Moderado (35% Renta Fija / 45% Acciones / 20% Cripto)',
  agresivo: 'Agresivo (15% Renta Fija / 50% Acciones / 35% Cripto)',
};

export function InvestmentsProPanels({
  userId,
  investments,
  currentPrices,
  priceHistory,
  trades,
  dividends,
}: InvestmentsProPanelsProps) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { formatPreferred, dollarRate } = useUserPreferences();

  const [riskProfile, setRiskProfile] = useState<RiskProfile>('moderado');
  const [dividendOpen, setDividendOpen] = useState(false);
  const [divAssetId, setDivAssetId] = useState('');
  const [divAssetName, setDivAssetName] = useState('');
  const [divKind, setDivKind] = useState<'dividendo' | 'renta' | 'interes'>('dividendo');
  const [divAmount, setDivAmount] = useState('');
  const [divNotes, setDivNotes] = useState('');
  const [divCreateIncome, setDivCreateIncome] = useState(true);
  const [savingDividend, setSavingDividend] = useState(false);

  useEffect(() => {
    const localKey = `clarity_risk_profile:${userId}`;
    if (typeof window !== 'undefined') {
      const cached = window.localStorage.getItem(localKey) as RiskProfile | null;
      if (cached === 'conservador' || cached === 'moderado' || cached === 'agresivo') {
        setRiskProfile(cached);
      }
    }
    if (!firestore || !userId) return;
    getDoc(doc(firestore, 'users', userId, 'investmentSettings', 'profile'))
      .then((snap) => {
        const prof = snap.data()?.riskProfile as RiskProfile | undefined;
        if (prof === 'conservador' || prof === 'moderado' || prof === 'agresivo') {
          setRiskProfile(prof);
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(localKey, prof);
          }
        }
      })
      .catch(() => {});
  }, [firestore, userId]);

  const handleChangeRiskProfile = async (next: RiskProfile) => {
    setRiskProfile(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(`clarity_risk_profile:${userId}`, next);
    }
    if (!firestore || !userId) return;
    try {
      await setDoc(
        doc(firestore, 'users', userId, 'investmentSettings', 'profile'),
        { riskProfile: next, updatedAt: Date.now() },
        { merge: true }
      );
    } catch {
      // Non-critical persistence warning
    }
  };

  const summary = useMemo(
    () =>
      calculateRealizedVsUnrealizedSummary(
        investments,
        currentPrices,
        priceHistory,
        trades,
        dividends
      ),
    [investments, currentPrices, priceHistory, trades, dividends]
  );

  const alerts = useMemo(
    () => evaluatePriceTargetAlerts(investments, currentPrices, dollarRate),
    [investments, currentPrices, dollarRate]
  );

  const rebalance = useMemo(
    () => calculateRebalancingSuggestions(investments, currentPrices, riskProfile),
    [investments, currentPrices, riskProfile]
  );

  const handleSaveDividend = async () => {
    if (!firestore || !userId) return;
    const amountArs = Number(divAmount);
    if (!Number.isFinite(amountArs) || amountArs <= 0) {
      toast({ title: 'Monto inválido', description: 'Ingresa un importe positivo en ARS.', variant: 'destructive' });
      return;
    }

    const matchedInv = investments.find((i) => i.id === divAssetId);
    const assetName = matchedInv?.name || divAssetName.trim() || 'Portafolio General';

    setSavingDividend(true);
    try {
      await addDoc(collection(firestore, 'users', userId, 'investmentDividends'), {
        investmentId: matchedInv?.id || '',
        assetName,
        symbol: matchedInv?.symbol || '',
        amountArs,
        kind: divKind,
        date: Date.now(),
        notes: divNotes.trim(),
      });

      if (divCreateIncome) {
        await addDoc(collection(firestore, 'users', userId, 'transactions'), {
          type: 'ingreso',
          amount: amountArs,
          currency: 'ARS',
          date: Date.now(),
          description: `${divKind === 'interes' ? 'Renta/Interés' : 'Dividendo'} ${assetName}`,
        });
      }

      toast({
        title: 'Renta registrada',
        description: divCreateIncome
          ? 'Se registró el cobro en tu historial y como ingreso en Clarity.'
          : 'Se registró el cobro en tu historial de inversiones.',
      });
      setDividendOpen(false);
      setDivAssetId('');
      setDivAssetName('');
      setDivAmount('');
      setDivNotes('');
    } catch (err) {
      console.error('Error registrando dividendo:', err);
      toast({ title: 'Error', description: 'No se pudo guardar el dividendo.', variant: 'destructive' });
    } finally {
      setSavingDividend(false);
    }
  };

  const handleDeleteDividend = async (id: string) => {
    if (!firestore || !userId) return;
    try {
      await deleteDoc(doc(firestore, 'users', userId, 'investmentDividends', id));
      toast({ title: 'Registro eliminado' });
    } catch {
      toast({ title: 'Error al eliminar', variant: 'destructive' });
    }
  };

  const triggeredAlerts = alerts.filter((a) => a.triggered);

  return (
    <div className="space-y-6">
      {/* KPI Pro Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>G/P No Realizada (Tenencias + TNA)</CardDescription>
            <CardTitle className={summary.unrealizedPnlArs >= 0 ? 'text-emerald-600' : 'text-destructive'}>
              {summary.unrealizedPnlArs >= 0 ? '+' : ''}
              {formatPreferred(summary.unrealizedPnlArs)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Incluye {formatPreferred(summary.totalTnaAccruedArs)} devengado por TNA
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>G/P Realizada (Ventas cerradas)</CardDescription>
            <CardTitle className={summary.realizedPnlArs >= 0 ? 'text-emerald-600' : 'text-destructive'}>
              {summary.realizedPnlArs >= 0 ? '+' : ''}
              {formatPreferred(summary.realizedPnlArs)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {trades.length} venta(s) registrada(s) por PPP
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Dividendos y Rentas Cobradas</CardDescription>
            <CardTitle className="text-blue-600 dark:text-blue-400">
              {formatPreferred(summary.totalDividendsArs)}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{dividends.length} cobro(s)</span>
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setDividendOpen(true)}>
              <Plus className="mr-1 h-3 w-3" /> Registrar
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Retorno Total Integral</CardDescription>
            <CardTitle className={summary.totalReturnArs >= 0 ? 'text-emerald-600' : 'text-destructive'}>
              {summary.totalReturnArs >= 0 ? '+' : ''}
              {formatPreferred(summary.totalReturnArs)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Rendimiento acumulado: {summary.totalReturnPct.toFixed(2)}%
          </CardContent>
        </Card>
      </div>

      {/* Price Target Alerts */}
      {alerts.length > 0 && (
        <Card className={triggeredAlerts.length > 0 ? 'border-amber-500/50 bg-amber-500/5' : ''}>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BellRing className={`h-4 w-4 ${triggeredAlerts.length > 0 ? 'text-amber-500' : 'text-muted-foreground'}`} />
                <CardTitle className="text-base">Alertas de Precio Objetivo</CardTitle>
              </div>
              <Badge variant={triggeredAlerts.length > 0 ? 'default' : 'secondary'}>
                {triggeredAlerts.length > 0 ? `${triggeredAlerts.length} alcanzada(s)` : `${alerts.length} activa(s)`}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {alerts.map((al) => (
                <div
                  key={al.investmentId}
                  className={`rounded-lg border p-3 text-xs space-y-1 ${
                    al.triggered ? 'border-amber-500/60 bg-background shadow-xs' : 'bg-muted/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{al.symbol}</span>
                    <Badge variant={al.triggered ? 'default' : 'outline'} className="text-[10px]">
                      {al.triggered
                        ? 'Objetivo alcanzado'
                        : al.direction === 'above'
                          ? 'Esperando suba'
                          : 'Esperando baja'}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground">
                    Actual: <strong className="text-foreground">{formatMoney(al.currentPrice, al.currency)}</strong> · Meta:{' '}
                    <strong>{formatMoney(al.targetPrice, al.currency)}</strong>
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Distancia: {al.distancePct >= 0 ? `+${al.distancePct}%` : `${al.distancePct}%`}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Rebalance & Dividends Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-primary" />
                <CardTitle className="text-base">Rebalanceo Inteligente</CardTitle>
              </div>
              <select
                aria-label="Perfil de riesgo"
                value={riskProfile}
                onChange={(e) => void handleChangeRiskProfile(e.target.value as RiskProfile)}
                className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
              >
                {(['conservador', 'moderado', 'agresivo'] as RiskProfile[]).map((prof) => (
                  <option key={prof} value={prof}>
                    {RISK_LABELS[prof]}
                  </option>
                ))}
              </select>
            </div>
            <CardDescription>
              Compara tu distribución actual contra el perfil objetivo y detecta desvíos mayores al 5%.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {rebalance.buckets.map((b) => (
              <div key={b.bucket} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">{b.label}</span>
                  <span className="text-muted-foreground">
                    <strong className="text-foreground">{b.currentPct}%</strong> actual / {b.targetPct}% objetivo
                  </span>
                </div>
                <Progress value={Math.min(100, b.currentPct)} className="h-2" />
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground">{formatPreferred(b.currentValueArs)}</span>
                  {b.action === 'comprar' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                      <TrendingUp className="h-3 w-3" /> Sumar {formatPreferred(Math.abs(b.suggestedDeltaArs))}
                    </span>
                  ) : b.action === 'reducir' ? (
                    <span className="inline-flex items-center gap-1 text-amber-600 font-medium">
                      <TrendingDown className="h-3 w-3" /> Reducir {formatPreferred(Math.abs(b.suggestedDeltaArs))}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">En rango equilibrado</span>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-primary" />
                <CardTitle className="text-base">Historial de Rentas y Dividendos</CardTitle>
              </div>
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setDividendOpen(true)}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Nuevo cobro
              </Button>
            </div>
            <CardDescription>Cupones, dividendos de CEDEARs/acciones y rentas de FCIs o plazos fijos.</CardDescription>
          </CardHeader>
          <CardContent>
            {dividends.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">
                Aún no registraste dividendos ni cobros de renta.
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {dividends.slice(0, 8).map((div) => (
                  <div key={div.id} className="flex items-center justify-between rounded-lg border p-2.5 text-xs">
                    <div>
                      <p className="font-semibold">
                        {div.assetName} <Badge variant="outline" className="ml-1 text-[10px] capitalize">{div.kind}</Badge>
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {new Date(div.date).toLocaleDateString('es-AR')}
                        {div.notes ? ` · ${div.notes}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-emerald-600">+{formatPreferred(div.amountArs)}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground hover:text-destructive"
                        onClick={() => void handleDeleteDividend(div.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Dividend Dialog */}
      <Dialog open={dividendOpen} onOpenChange={setDividendOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Registrar Dividendo o Renta</DialogTitle>
            <DialogDescription>
              Anota un cobro recibido de tus inversiones para medir el retorno total real.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="div-asset">Activo asociado</Label>
              <select
                id="div-asset"
                value={divAssetId}
                onChange={(e) => setDivAssetId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">Otro / Ingreso manual</option>
                {investments.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.name} {inv.symbol ? `(${inv.symbol})` : ''}
                  </option>
                ))}
              </select>
            </div>
            {!divAssetId && (
              <div className="space-y-1.5">
                <Label htmlFor="div-custom-name">Nombre del instrumento</Label>
                <Input
                  id="div-custom-name"
                  value={divAssetName}
                  onChange={(e) => setDivAssetName(e.target.value)}
                  placeholder="Ej: CEDEAR Coca-Cola (KO)"
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="div-kind">Tipo</Label>
                <select
                  id="div-kind"
                  value={divKind}
                  onChange={(e) => setDivKind(e.target.value as 'dividendo' | 'renta' | 'interes')}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="dividendo">Dividendo</option>
                  <option value="renta">Renta / Cupón</option>
                  <option value="interes">Interés TNA</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="div-amount">Monto Neto (ARS)</Label>
                <Input
                  id="div-amount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={divAmount}
                  onChange={(e) => setDivAmount(e.target.value)}
                  placeholder="15000"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="div-notes">Notas (opcional)</Label>
              <Input
                id="div-notes"
                value={divNotes}
                onChange={(e) => setDivNotes(e.target.value)}
                placeholder="Ej: Pago trimestral"
              />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Checkbox
                id="div-income"
                checked={divCreateIncome}
                onCheckedChange={(checked) => setDivCreateIncome(Boolean(checked))}
              />
              <Label htmlFor="div-income" className="text-xs font-normal cursor-pointer">
                Registrar también como ingreso en Clarity Transacciones
              </Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDividendOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSaveDividend} disabled={savingDividend}>
              {savingDividend ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Guardar cobro
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
