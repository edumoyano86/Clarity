'use client';

import React, { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, runTransaction } from 'firebase/firestore';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  CreditCard as CreditCardIcon,
  Plus,
  ShoppingBag,
  Trash2,
  CheckCircle2,
  Loader2,
  CalendarClock,
  Layers,
} from 'lucide-react';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import {
  calculateCardUtilization,
  computeFirstCardDueDate,
  computeInstallmentAmount,
  generateInstallmentSchedule,
} from '@/lib/credit-cards';
import type {
  CreditCard,
  CreditCardBrand,
  InstallmentPlan,
  WalletAccount,
} from '@/lib/definitions';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface CreditCardsManagerProps {
  userId: string;
  cards: CreditCard[];
  plans: InstallmentPlan[];
  wallets: WalletAccount[];
}

const BRAND_LABELS: Record<CreditCardBrand, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  cabal: 'Cabal',
  naranja: 'Naranja X',
  otra: 'Otra',
};

const INSTALLMENT_PRESETS = [1, 3, 6, 9, 12, 18, 24];

const formatMoney = (amount: number, currency: 'ARS' | 'USD' = 'ARS') =>
  new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'es-AR', {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'USD' ? 2 : 0,
  }).format(amount);

export function CreditCardsManager({
  userId,
  cards,
  plans,
  wallets,
}: CreditCardsManagerProps) {
  const firestore = useFirestore();
  const { toast } = useToast();

  // New card dialog
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [cardName, setCardName] = useState('');
  const [cardBank, setCardBank] = useState('');
  const [cardBrand, setCardBrand] = useState<CreditCardBrand>('visa');
  const [cardLast4, setCardLast4] = useState('');
  const [closingDay, setClosingDay] = useState('25');
  const [dueDay, setDueDay] = useState('5');
  const [creditLimit, setCreditLimit] = useState('');
  const [cardCurrency, setCardCurrency] = useState<'ARS' | 'USD'>('ARS');
  const [savingCard, setSavingCard] = useState(false);

  // New installment plan dialog
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planCardId, setPlanCardId] = useState('');
  const [planDesc, setPlanDesc] = useState('');
  const [planTotal, setPlanTotal] = useState('');
  const [planCount, setPlanCount] = useState('6');
  const [planInterest, setPlanInterest] = useState('0');
  const [planPurchaseDate, setPlanPurchaseDate] = useState(() =>
    new Date().toISOString().split('T')[0]
  );
  const [savingPlan, setSavingPlan] = useState(false);

  // Pay statement dialog
  const [payDialogCard, setPayDialogCard] = useState<CreditCard | null>(null);
  const [selectedWalletId, setSelectedWalletId] = useState<string>('none');
  const [payingStatement, setPayingStatement] = useState(false);

  const selectedCardForPlan = useMemo(
    () => cards.find((c) => c.id === planCardId) || cards[0],
    [cards, planCardId]
  );

  const planPreview = useMemo(() => {
    const total = Number(planTotal) || 0;
    const count = Math.max(1, Number(planCount) || 1);
    const interest = Math.max(0, Number(planInterest) || 0);
    const { totalWithInterest, installmentAmount } = computeInstallmentAmount(
      total,
      count,
      interest
    );
    const purchaseDate = planPurchaseDate ? new Date(`${planPurchaseDate}T12:00:00`) : new Date();
    const firstDueTs = selectedCardForPlan
      ? computeFirstCardDueDate(
          purchaseDate,
          selectedCardForPlan.closingDay,
          selectedCardForPlan.dueDay
        )
      : Date.now();
    return { totalWithInterest, installmentAmount, firstDueTs };
  }, [planTotal, planCount, planInterest, planPurchaseDate, selectedCardForPlan]);

  const cardSummaries = useMemo(
    () =>
      cards.map((card) => ({
        card,
        stats: calculateCardUtilization(card, plans),
      })),
    [cards, plans]
  );

  const upcomingSchedule = useMemo(() => {
    return generateInstallmentSchedule(plans, cards)
      .filter((item) => !item.isPaid)
      .slice(0, 12);
  }, [plans, cards]);

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !cardName.trim() || !cardBank.trim()) return;

    const cDay = Math.min(28, Math.max(1, Number(closingDay) || 25));
    const dDay = Math.min(28, Math.max(1, Number(dueDay) || 5));
    const limitNum = Math.max(0, Number(creditLimit) || 0);

    setSavingCard(true);
    try {
      await addDoc(collection(firestore, 'users', userId, 'creditCards'), {
        name: cardName.trim(),
        bank: cardBank.trim(),
        brand: cardBrand,
        last4: cardLast4.replace(/\D/g, '').slice(0, 4),
        closingDay: cDay,
        dueDay: dDay,
        creditLimit: limitNum,
        currency: cardCurrency,
        createdAt: Date.now(),
      });
      toast({ title: 'Tarjeta guardada', description: `${cardName.trim()} agregada correctamente.` });
      setCardName('');
      setCardBank('');
      setCardLast4('');
      setCreditLimit('');
      setCardModalOpen(false);
    } catch (err) {
      console.error('Error al crear tarjeta:', err);
      toast({
        title: 'Error',
        description: 'No se pudo guardar la tarjeta de crédito.',
        variant: 'destructive',
      });
    } finally {
      setSavingCard(false);
    }
  };

  const handleDeleteCard = async (card: CreditCard) => {
    if (!firestore) return;
    try {
      await deleteDoc(doc(firestore, 'users', userId, 'creditCards', card.id));
      toast({ title: 'Tarjeta eliminada', description: `${card.name} fue removida.` });
    } catch {
      toast({
        title: 'Error',
        description: 'No se pudo eliminar la tarjeta.',
        variant: 'destructive',
      });
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !selectedCardForPlan || !planDesc.trim()) return;
    const total = Number(planTotal);
    const count = Math.max(1, Math.floor(Number(planCount) || 1));
    if (!Number.isFinite(total) || total <= 0) {
      toast({
        title: 'Monto inválido',
        description: 'Ingresa un monto total mayor a cero.',
        variant: 'destructive',
      });
      return;
    }

    setSavingPlan(true);
    try {
      await addDoc(collection(firestore, 'users', userId, 'installmentPlans'), {
        cardId: selectedCardForPlan.id,
        description: planDesc.trim(),
        totalAmount: total,
        installmentsCount: count,
        paidInstallments: 0,
        interestRatePercent: Math.max(0, Number(planInterest) || 0),
        firstDueDate: planPreview.firstDueTs,
        currency: selectedCardForPlan.currency,
        createdAt: Date.now(),
      });
      toast({
        title: 'Compra en cuotas registrada',
        description: `${count} cuotas de ${formatMoney(planPreview.installmentAmount, selectedCardForPlan.currency)} proyectadas en flujo de caja y calendario.`,
      });
      setPlanDesc('');
      setPlanTotal('');
      setPlanInterest('0');
      setPlanModalOpen(false);
    } catch (err) {
      console.error('Error creando plan en cuotas:', err);
      toast({
        title: 'Error',
        description: 'No se pudo registrar la compra en cuotas.',
        variant: 'destructive',
      });
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    if (!firestore) return;
    try {
      await deleteDoc(doc(firestore, 'users', userId, 'installmentPlans', planId));
      toast({ title: 'Plan de cuotas eliminado' });
    } catch {
      toast({
        title: 'Error',
        description: 'No se pudo eliminar el plan de cuotas.',
        variant: 'destructive',
      });
    }
  };

  const handlePayStatement = async () => {
    if (!firestore || !payDialogCard) return;
    const summary = calculateCardUtilization(payDialogCard, plans);
    if (summary.currentMonthStatementTotal <= 0 || summary.pendingCurrentCyclePlans.length === 0) {
      setPayDialogCard(null);
      return;
    }

    setPayingStatement(true);
    try {
      const now = Date.now();
      const walletToDebit =
        selectedWalletId !== 'none'
          ? wallets.find((w) => w.id === selectedWalletId)
          : undefined;

      await runTransaction(firestore, async (tx) => {
        // Verify wallet first if selected
        if (walletToDebit) {
          const walletRef = doc(firestore, 'users', userId, 'wallets', walletToDebit.id);
          const walletSnap = await tx.get(walletRef);
          if (walletSnap.exists()) {
            const currentBalance = Number(walletSnap.data().balance) || 0;
            tx.update(walletRef, {
              balance: currentBalance - summary.currentMonthStatementTotal,
            });
          }
        }

        // Advance 1 paid installment per pending cycle plan
        for (const entry of summary.pendingCurrentCyclePlans) {
          const planRef = doc(firestore, 'users', userId, 'installmentPlans', entry.plan.id);
          const planSnap = await tx.get(planRef);
          if (!planSnap.exists()) continue;
          const currentPaid = Number(planSnap.data().paidInstallments) || 0;
          const maxCount = Number(planSnap.data().installmentsCount) || 1;
          tx.update(planRef, {
            paidInstallments: Math.min(maxCount, currentPaid + 1),
          });
        }

        // Record atomic payment transaction (strictly compliant with firestore.rules)
        const txRef = doc(collection(firestore, 'users', userId, 'transactions'));
        tx.set(txRef, {
          type: 'pago',
          amount: summary.currentMonthStatementTotal,
          description: `Pago resumen ${payDialogCard.name} (${format(new Date(), 'MMM yyyy', { locale: es })})`,
          date: now,
          ...(walletToDebit ? { walletId: walletToDebit.id } : {}),
          userId,
          createdAt: now,
          source: 'credit-card-statement',
          currency: payDialogCard.currency,
        });
      });

      toast({
        title: 'Resumen pagado',
        description: `Se registró el pago de ${formatMoney(summary.currentMonthStatementTotal, payDialogCard.currency)}.`,
      });
      setPayDialogCard(null);
      setSelectedWalletId('none');
    } catch (err) {
      console.error('Error pagando resumen de tarjeta:', err);
      toast({
        title: 'Error',
        description: 'No se pudo procesar el pago del resumen.',
        variant: 'destructive',
      });
    } finally {
      setPayingStatement(false);
    }
  };

  const payDialogStats = payDialogCard ? calculateCardUtilization(payDialogCard, plans) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <CreditCardIcon className="h-5 w-5 text-primary" />
            Tarjetas de Crédito y Compras en Cuotas
          </h3>
          <p className="text-xs text-muted-foreground">
            Controla cierres, límites disponibles y cuotas futuras proyectadas en tu flujo de caja.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCardModalOpen(true)}
            className="gap-1.5"
          >
            <Plus className="h-4 w-4" />
            Nueva Tarjeta
          </Button>
          <Button
            size="sm"
            disabled={cards.length === 0}
            onClick={() => {
              setPlanCardId(cards[0]?.id || '');
              setPlanModalOpen(true);
            }}
            className="gap-1.5"
          >
            <ShoppingBag className="h-4 w-4" />
            Compra en Cuotas
          </Button>
        </div>
      </div>

      {cards.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-3">
            <CreditCardIcon className="h-10 w-10 text-muted-foreground mx-auto opacity-60" />
            <div className="space-y-1">
              <p className="font-semibold text-sm">Aún no registraste tarjetas de crédito</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Agrega tu tarjeta con día de cierre y vencimiento para calcular automáticamente
                cuándo vence cada cuota y descontar el resumen de tus billeteras.
              </p>
            </div>
            <Button size="sm" onClick={() => setCardModalOpen(true)} className="gap-1.5">
              <Plus className="h-4 w-4" />
              Agregar Primera Tarjeta
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {cardSummaries.map(({ card, stats }) => (
            <Card key={card.id} className="overflow-hidden border-border/70">
              <CardHeader className="pb-3 bg-gradient-to-r from-primary/5 via-transparent to-transparent">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-base">{card.name}</CardTitle>
                      <Badge variant="outline" className="text-[10px]">
                        {BRAND_LABELS[card.brand] || card.brand}
                        {card.last4 ? ` •••• ${card.last4}` : ''}
                      </Badge>
                    </div>
                    <CardDescription className="text-xs mt-0.5">
                      {card.bank} · Cierra día {card.closingDay} · Vence día {card.dueDay}
                    </CardDescription>
                  </div>

                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={() => handleDeleteCard(card)}
                    title="Eliminar tarjeta"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 pt-3">
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-muted/40">
                    <span className="text-muted-foreground block text-[11px]">Resumen del Mes</span>
                    <strong className="text-sm font-bold text-foreground">
                      {formatMoney(stats.currentMonthStatementTotal, card.currency)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/40">
                    <span className="text-muted-foreground block text-[11px]">Cuotas Pend.</span>
                    <strong className="text-sm font-bold text-foreground">
                      {formatMoney(stats.committedTotal, card.currency)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/40">
                    <span className="text-muted-foreground block text-[11px]">Disponible</span>
                    <strong className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                      {formatMoney(stats.availableLimit, card.currency)}
                    </strong>
                  </div>
                </div>

                {card.creditLimit > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>Uso de límite ({formatMoney(card.creditLimit, card.currency)})</span>
                      <span className="font-semibold text-foreground">{stats.utilizationPercent}%</span>
                    </div>
                    <Progress value={stats.utilizationPercent} className="h-2" />
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs h-8 gap-1.5"
                    onClick={() => {
                      setPlanCardId(card.id);
                      setPlanModalOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Cargar compra
                  </Button>

                  <Button
                    size="sm"
                    className="text-xs h-8 gap-1.5"
                    disabled={stats.currentMonthStatementTotal <= 0}
                    onClick={() => {
                      setSelectedWalletId(wallets[0]?.id || 'none');
                      setPayDialogCard(card);
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Pagar resumen ({formatMoney(stats.currentMonthStatementTotal, card.currency)})
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Active Installment Plans */}
      {plans.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" />
              Planes en Cuotas Activos ({plans.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Detalle de compras financiadas y progreso de cuotas abonadas.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {plans.map((plan) => {
              const card = cards.find((c) => c.id === plan.cardId);
              const { installmentAmount } = computeInstallmentAmount(
                plan.totalAmount,
                plan.installmentsCount,
                plan.interestRatePercent || 0
              );
              const progressPct = Math.min(
                100,
                Math.round(((plan.paidInstallments || 0) / Math.max(1, plan.installmentsCount)) * 100)
              );

              return (
                <div
                  key={plan.id}
                  className="p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm truncate">{plan.description}</span>
                      {card && (
                        <Badge variant="secondary" className="text-[10px]">
                          {card.name}
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-[10px]">
                        Cuota {Math.min(plan.installmentsCount, (plan.paidInstallments || 0) + 1)}/
                        {plan.installmentsCount}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span>
                        Cuota mensual:{' '}
                        <strong className="text-foreground">
                          {formatMoney(installmentAmount, card?.currency || plan.currency || 'ARS')}
                        </strong>
                      </span>
                      <span>
                        1er vencimiento: {format(new Date(plan.firstDueDate), 'dd/MM/yyyy')}
                      </span>
                      {Boolean(plan.interestRatePercent) && (
                        <span>Interés: {plan.interestRatePercent}%</span>
                      )}
                    </div>
                    <Progress value={progressPct} className="h-1.5 mt-1" />
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono text-muted-foreground">
                      {plan.paidInstallments || 0}/{plan.installmentsCount} pagas
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      onClick={() => handleDeletePlan(plan.id)}
                      title="Eliminar plan en cuotas"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Next Scheduled Installments */}
      {upcomingSchedule.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-violet-500" />
              Próximas Cuotas Proyectadas
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {upcomingSchedule.map((inst) => (
              <div
                key={`${inst.planId}-${inst.installmentNumber}`}
                className="p-2.5 rounded-lg border bg-violet-500/5 border-violet-500/20 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold truncate">
                    {inst.description} ({inst.installmentNumber}/{inst.totalInstallments})
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {inst.cardName} · {format(new Date(inst.dueDate), 'dd MMM yyyy', { locale: es })}
                  </p>
                </div>
                <span className="font-bold text-violet-600 dark:text-violet-400 shrink-0">
                  {formatMoney(inst.amount)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Modal: New Credit Card */}
      <Dialog open={cardModalOpen} onOpenChange={setCardModalOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Nueva Tarjeta de Crédito</DialogTitle>
            <DialogDescription>
              Configura tu día de cierre y vencimiento para calcular tus resúmenes mensuales.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCard} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cc-name">Alias / Nombre</Label>
                <Input
                  id="cc-name"
                  placeholder="Ej: Visa Platinum"
                  value={cardName}
                  onChange={(e) => setCardName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cc-bank">Banco / Emisor</Label>
                <Input
                  id="cc-bank"
                  placeholder="Ej: Galicia / BBVA"
                  value={cardBank}
                  onChange={(e) => setCardBank(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Red</Label>
                <Select
                  value={cardBrand}
                  onValueChange={(v) => setCardBrand(v as CreditCardBrand)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(BRAND_LABELS).map(([k, lbl]) => (
                      <SelectItem key={k} value={k}>
                        {lbl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cc-last4">Últimos 4</Label>
                <Input
                  id="cc-last4"
                  maxLength={4}
                  placeholder="4821"
                  value={cardLast4}
                  onChange={(e) => setCardLast4(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Moneda</Label>
                <Select
                  value={cardCurrency}
                  onValueChange={(v) => setCardCurrency(v as 'ARS' | 'USD')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ARS">ARS ($)</SelectItem>
                    <SelectItem value="USD">USD (US$)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cc-close">Día cierre</Label>
                <Input
                  id="cc-close"
                  type="number"
                  min={1}
                  max={28}
                  value={closingDay}
                  onChange={(e) => setClosingDay(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cc-due">Día vence</Label>
                <Input
                  id="cc-due"
                  type="number"
                  min={1}
                  max={28}
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cc-limit">Límite total</Label>
                <Input
                  id="cc-limit"
                  type="number"
                  min={0}
                  placeholder="2500000"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCardModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savingCard}>
                {savingCard && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Guardar Tarjeta
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: New Installment Plan */}
      <Dialog open={planModalOpen} onOpenChange={setPlanModalOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Registrar Compra en Cuotas</DialogTitle>
            <DialogDescription>
              Genera automáticamente el calendario mensual de cuotas según el cierre de tu tarjeta.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreatePlan} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label>Tarjeta</Label>
              <Select
                value={selectedCardForPlan?.id || ''}
                onValueChange={setPlanCardId}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona tarjeta" />
                </SelectTrigger>
                <SelectContent>
                  {cards.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} ({c.bank})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="plan-desc">Descripción</Label>
              <Input
                id="plan-desc"
                placeholder="Ej: Notebook, Pasajes, Zapatillas"
                value={planDesc}
                onChange={(e) => setPlanDesc(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="plan-total">Monto Total</Label>
                <Input
                  id="plan-total"
                  type="number"
                  min="1"
                  step="any"
                  placeholder="300000"
                  value={planTotal}
                  onChange={(e) => setPlanTotal(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Cuotas</Label>
                <Select value={planCount} onValueChange={setPlanCount}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INSTALLMENT_PRESETS.map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n} {n === 1 ? 'pago' : 'cuotas'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="plan-interest">Interés %</Label>
                <Input
                  id="plan-interest"
                  type="number"
                  min="0"
                  step="any"
                  value={planInterest}
                  onChange={(e) => setPlanInterest(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="plan-date">Fecha de compra</Label>
              <Input
                id="plan-date"
                type="date"
                value={planPurchaseDate}
                onChange={(e) => setPlanPurchaseDate(e.target.value)}
              />
            </div>

            {Number(planTotal) > 0 && selectedCardForPlan && (
              <div className="p-3 rounded-xl border bg-muted/40 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Valor por cuota:</span>
                  <strong>
                    {formatMoney(planPreview.installmentAmount, selectedCardForPlan.currency)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total financiado:</span>
                  <span>
                    {formatMoney(planPreview.totalWithInterest, selectedCardForPlan.currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">1er vencimiento calculado:</span>
                  <strong>{format(new Date(planPreview.firstDueTs), 'dd/MM/yyyy')}</strong>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPlanModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savingPlan}>
                {savingPlan && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Guardar Plan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: Pay Statement */}
      <Dialog
        open={!!payDialogCard}
        onOpenChange={(open) => !open && setPayDialogCard(null)}
      >
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Pagar Resumen — {payDialogCard?.name}</DialogTitle>
            <DialogDescription>
              Registra el pago del ciclo actual y marca como abonadas las cuotas correspondientes.
            </DialogDescription>
          </DialogHeader>

          {payDialogCard && payDialogStats && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl border bg-muted/40 flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Total del resumen del mes</span>
                <strong className="text-lg font-bold">
                  {formatMoney(payDialogStats.currentMonthStatementTotal, payDialogCard.currency)}
                </strong>
              </div>

              <div className="space-y-1.5">
                <Label>Billetera de origen (Opcional)</Label>
                <Select value={selectedWalletId} onValueChange={setSelectedWalletId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sin descontar de billetera</SelectItem>
                    {wallets.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} ({formatMoney(w.balance)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPayDialogCard(null)}>
              Cancelar
            </Button>
            <Button onClick={handlePayStatement} disabled={payingStatement}>
              {payingStatement && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar Pago
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
