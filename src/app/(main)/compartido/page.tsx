'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser } from '@/firebase';
import { collection, onSnapshot, doc, getDocs, setDoc } from 'firebase/firestore';
import { SharedSpace, SharedExpense, CrossBalance } from '@/lib/definitions';
import {
  createSharedSpace,
  joinSharedSpaceWithCode,
  addSharedExpense,
  calculateCrossBalances,
  settleCrossDebt,
} from '@/lib/shared-spaces';
import { calculateHouseholdBudgetSummary } from '@/lib/household-budget';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
import {
  Users,
  Plus,
  Share2,
  Copy,
  CheckCircle2,
  ArrowRight,
  Receipt,
  Wallet,
  HandCoins,
  Loader2,
  Calendar,
  Sparkles,
  Home,
  ShoppingCart,
  Zap,
  GraduationCap,
  HeartPulse,
  Wrench,
  PiggyBank,
  DollarSign,
  TrendingUp,
  Edit3,
} from 'lucide-react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
};

export default function CompartidoPage() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const [activeSpace, setActiveSpace] = useState<SharedSpace | null>(null);
  const [expenses, setExpenses] = useState<SharedExpense[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modales
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isJoinOpen, setIsJoinOpen] = useState(false);
  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
  const [isContributionOpen, setIsContributionOpen] = useState(false);

  // Form states
  const [newSpaceName, setNewSpaceName] = useState('Hogar / Pareja');
  const [joinCode, setJoinCode] = useState('');
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [paidByUid, setPaidByUid] = useState<string>('');
  const [myContributionAmount, setMyContributionAmount] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [contributions, setContributions] = useState<Record<string, number>>({});

  // 1. Cargar el espacio compartido del usuario
  useEffect(() => {
    if (!firestore || !user?.uid) return;

    const userSpacesCol = collection(firestore, 'users', user.uid, 'userSpaces');
    const unsubUserSpaces = onSnapshot(userSpacesCol, async (snapshot) => {
      if (snapshot.empty) {
        setActiveSpace(null);
        setIsLoading(false);
        return;
      }

      const firstSpaceId = snapshot.docs[0].data().spaceId;
      if (firstSpaceId) {
        const spaceDocRef = doc(firestore, 'sharedSpaces', firstSpaceId);
        onSnapshot(spaceDocRef, (spaceSnap) => {
          if (spaceSnap.exists()) {
            const data = spaceSnap.data() as SharedSpace;
            setActiveSpace(data);
            setPaidByUid((prev) => prev || user.uid);
            // Backfill memberUids y sharedSpaceInvites para espacios preexistentes
            if (!Array.isArray(data.memberUids) || !data.memberUids.includes(user.uid)) {
              const uids = Array.from(new Set([...(data.members || []).map((m) => m.uid), user.uid]));
              void setDoc(spaceDocRef, { memberUids: uids }, { merge: true }).catch(() => undefined);
            }
            if (data.inviteCode) {
              void setDoc(
                doc(firestore, 'sharedSpaceInvites', data.inviteCode.toUpperCase()),
                {
                  spaceId: spaceSnap.id,
                  inviteCode: data.inviteCode.toUpperCase(),
                  name: data.name,
                  createdBy: data.createdBy,
                  createdAt: data.createdAt || Date.now(),
                },
                { merge: true }
              ).catch(() => undefined);
            }
          }
          setIsLoading(false);
        });
      } else {
        setIsLoading(false);
      }
    });

    return () => unsubUserSpaces();
  }, [firestore, user?.uid]);

  // 2. Cargar gastos del espacio activo
  useEffect(() => {
    if (!firestore || !activeSpace?.id) {
      setExpenses([]);
      return;
    }

    const expensesCol = collection(firestore, 'sharedSpaces', activeSpace.id, 'expenses');
    const unsubExpenses = onSnapshot(expensesCol, (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as SharedExpense);
      list.sort((a, b) => b.date - a.date);
      setExpenses(list);
    });

    return () => unsubExpenses();
  }, [firestore, activeSpace?.id]);

  // 3. Cargar aportes mensuales de cada miembro al fondo del hogar
  useEffect(() => {
    if (!firestore || !activeSpace?.id) {
      setContributions({});
      return;
    }

    const contribCol = collection(firestore, 'sharedSpaces', activeSpace.id, 'contributions');
    const unsubContrib = onSnapshot(contribCol, (snapshot) => {
      const map: Record<string, number> = {};
      snapshot.docs.forEach((d) => {
        map[d.id] = Number(d.data().amount) || 0;
      });
      setContributions(map);
    });

    return () => unsubContrib();
  }, [firestore, activeSpace?.id]);

  // 4. Cálculos de Balances Cruzados (Splitwise) y Presupuesto del Hogar
  const crossBalances = useMemo(() => {
    if (!activeSpace) return [];
    return calculateCrossBalances(expenses, activeSpace.members);
  }, [expenses, activeSpace]);

  const householdSummary = useMemo(() => {
    if (!activeSpace) return null;
    return calculateHouseholdBudgetSummary(activeSpace, expenses, contributions);
  }, [activeSpace, expenses, contributions]);

  const totalSharedSpent = useMemo(() => {
    return expenses.reduce((sum, e) => sum + e.totalAmount, 0);
  }, [expenses]);

  const handleSaveContribution = async () => {
    if (!firestore || !activeSpace || !user) return;
    const amountNum = parseFloat(myContributionAmount);
    if (isNaN(amountNum) || amountNum < 0) return;

    setIsSubmitting(true);
    try {
      await setDoc(
        doc(firestore, 'sharedSpaces', activeSpace.id, 'contributions', user.uid),
        { amount: amountNum, updatedAt: Date.now() },
        { merge: true }
      );
      toast({
        title: 'Aporte actualizado',
        description: `Tu aporte mensual al fondo del hogar es de ${formatCurrency(amountNum)}.`,
      });
      setIsContributionOpen(false);
      setMyContributionAmount('');
    } catch (err: any) {
      toast({
        title: 'Error',
        description: 'No se pudo guardar el aporte.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyInviteCode = () => {
    if (!activeSpace) return;
    navigator.clipboard.writeText(activeSpace.inviteCode);
    toast({
      title: 'Código copiado al portapapeles',
      description: `Comparte ${activeSpace.inviteCode} con tu pareja o conviviente.`,
    });
  };

  const handleCreateSpace = async () => {
    if (!firestore || !user) return;
    setIsSubmitting(true);
    try {
      await createSharedSpace(firestore, user, newSpaceName);
      toast({
        title: 'Espacio creado',
        description: `Tu espacio "${newSpaceName}" está listo para compartir.`,
      });
      setIsCreateOpen(false);
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err?.message || 'No se pudo crear el espacio.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleJoinSpace = async () => {
    if (!firestore || !user || !joinCode.trim()) return;
    setIsSubmitting(true);
    try {
      await joinSharedSpaceWithCode(firestore, user, joinCode);
      toast({
        title: '¡Te uniste con éxito!',
        description: 'Ahora compartes finanzas y presupuestos en este espacio.',
      });
      setIsJoinOpen(false);
      setJoinCode('');
    } catch (err: any) {
      toast({
        title: 'Error al unirse',
        description: err?.message || 'Código de invitación inválido.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddExpense = async () => {
    if (!firestore || !activeSpace || !expenseDesc.trim() || !expenseAmount) return;
    const amountNum = parseFloat(expenseAmount);
    if (isNaN(amountNum) || amountNum <= 0) return;

    setIsSubmitting(true);
    try {
      const payerMember = activeSpace.members.find((m) => m.uid === paidByUid);
      await addSharedExpense(firestore, activeSpace, {
        description: expenseDesc.trim(),
        totalAmount: amountNum,
        paidByUid: paidByUid || user?.uid || '',
        paidByName: payerMember?.displayName || user?.displayName || 'Miembro',
      });

      toast({
        title: 'Gasto compartido agregado',
        description: `Se dividió equitativamente entre los ${activeSpace.members.length} miembros.`,
      });
      setIsAddExpenseOpen(false);
      setExpenseDesc('');
      setExpenseAmount('');
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err?.message || 'No se pudo guardar el gasto.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSettle = async (balance: CrossBalance) => {
    if (!firestore || !activeSpace) return;
    try {
      await settleCrossDebt(firestore, activeSpace.id, balance.fromUid, balance.toUid);
      toast({
        title: 'Deuda saldada',
        description: `Se compensó el saldo de ${formatCurrency(balance.amount)} entre ${balance.fromName} y ${balance.toName}.`,
      });
    } catch (err: any) {
      toast({
        title: 'Error al saldar',
        description: 'No se pudo registrar la compensación.',
        variant: 'destructive',
      });
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-[70vh] items-center justify-center text-muted-foreground text-sm">
        <Loader2 className="h-6 w-6 animate-spin mr-2" />
        Cargando finanzas compartidas...
      </div>
    );
  }

  // Estado: Usuario sin espacio compartido
  if (!activeSpace) {
    return (
      <div className="container max-w-4xl py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Finanzas Compartidas</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Administra los gastos del hogar, alquiler, súper y salidas en pareja con división automática estilo Splitwise.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2 pt-4">
          <Card className="border-primary/20 bg-gradient-to-b from-card to-primary/5 flex flex-col justify-between">
            <CardHeader>
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary mb-2">
                <Users className="h-6 w-6" />
              </div>
              <CardTitle>Crear un Espacio Nuevo</CardTitle>
              <CardDescription>
                Crea un espacio para tu casa o pareja y genera un código de invitación para sumar a la otra persona.
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
                <DialogTrigger asChild>
                  <Button className="w-full gap-2">
                    <Plus className="h-4 w-4" />
                    Crear Espacio de Hogar
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Crear Espacio Compartido</DialogTitle>
                    <DialogDescription>
                      Asigna un nombre para identificar las finanzas compartidas.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-3 py-2">
                    <Label htmlFor="space-name">Nombre del Espacio</Label>
                    <Input
                      id="space-name"
                      placeholder="Ej: Casa Depto 4B, Finanzas Edu & Sofi"
                      value={newSpaceName}
                      onChange={(e) => setNewSpaceName(e.target.value)}
                    />
                  </div>
                  <DialogFooter>
                    <Button variant="ghost" onClick={() => setIsCreateOpen(false)}>
                      Cancelar
                    </Button>
                    <Button onClick={handleCreateSpace} disabled={isSubmitting}>
                      {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                      Crear Espacio
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </CardFooter>
          </Card>

          <Card className="border-border flex flex-col justify-between">
            <CardHeader>
              <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground mb-2">
                <Share2 className="h-6 w-6" />
              </div>
              <CardTitle>Unirme con Código</CardTitle>
              <CardDescription>
                ¿Tu pareja o conviviente ya creó un espacio en Clarity? Ingresa el código de invitación para unirte.
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Dialog open={isJoinOpen} onOpenChange={setIsJoinOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" className="w-full gap-2">
                    <HandCoins className="h-4 w-4" />
                    Ingresar Código de Invitación
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Unirse a un Espacio Compartido</DialogTitle>
                    <DialogDescription>
                      Ingresa el código que te compartieron (ej: HOGAR-4891).
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-3 py-2">
                    <Label htmlFor="invite-code">Código de Invitación</Label>
                    <Input
                      id="invite-code"
                      placeholder="HOGAR-XXXX"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    />
                  </div>
                  <DialogFooter>
                    <Button variant="ghost" onClick={() => setIsJoinOpen(false)}>
                      Cancelar
                    </Button>
                    <Button onClick={handleJoinSpace} disabled={isSubmitting || !joinCode.trim()}>
                      {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                      Unirme
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </CardFooter>
          </Card>
        </div>
      </div>
    );
  }

  // Estado: Usuario con espacio compartido activo
  return (
    <div className="container max-w-5xl py-6 space-y-6">
      {/* Top Banner del Espacio */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border bg-gradient-to-r from-card via-muted/20 to-primary/5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-bold tracking-tight">{activeSpace.name}</h1>
            <Badge variant="outline" className="text-xs font-semibold">
              {activeSpace.members.length} miembros
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Presupuesto compartido con división inteligente de gastos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyInviteCode}
            className="text-xs gap-1.5 h-8 font-mono bg-background"
          >
            <Copy className="h-3.5 w-3.5" />
            Código: <span className="font-bold text-primary">{activeSpace.inviteCode}</span>
          </Button>

          <Dialog open={isAddExpenseOpen} onOpenChange={setIsAddExpenseOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-1.5 h-8">
                <Plus className="h-4 w-4" />
                Gasto Compartido
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Registrar Gasto Compartido</DialogTitle>
                <DialogDescription>
                  El monto se dividirá en partes iguales entre los miembros del espacio.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <Label htmlFor="desc">Concepto / Comercio</Label>
                  <Input
                    id="desc"
                    placeholder="Ej: Súper mensual Coto, Alquiler, WiFi Fibertel"
                    value={expenseDesc}
                    onChange={(e) => setExpenseDesc(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="amount">Monto Total ($ ARS)</Label>
                  <Input
                    id="amount"
                    type="number"
                    min="1"
                    placeholder="Ej: 35000"
                    value={expenseAmount}
                    onChange={(e) => setExpenseAmount(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="paid-by">¿Quién Pagó el Total?</Label>
                  <Select value={paidByUid} onValueChange={setPaidByUid}>
                    <SelectTrigger id="paid-by">
                      <SelectValue placeholder="Selecciona quién pagó" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeSpace.members.map((m) => (
                        <SelectItem key={m.uid} value={m.uid}>
                          {m.displayName || m.email} {m.uid === user?.uid ? '(Tú)' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <DialogFooter>
                <Button variant="ghost" onClick={() => setIsAddExpenseOpen(false)}>
                  Cancelar
                </Button>
                <Button onClick={handleAddExpense} disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                  Dividir y Guardar
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Miembros del espacio y Aporte al Fondo */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border bg-card">
        <div className="flex items-center gap-3 overflow-x-auto pb-1">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider shrink-0">
            Miembros:
          </span>
          {activeSpace.members.map((m) => (
            <div
              key={m.uid}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full border bg-muted/30 text-xs shrink-0"
            >
              <Avatar className="h-5 w-5">
                <AvatarImage src={m.avatarUrl} />
                <AvatarFallback className="text-[10px]">
                  {m.displayName?.[0]?.toUpperCase() || 'U'}
                </AvatarFallback>
              </Avatar>
              <span className="font-medium">{m.displayName || m.email}</span>
              {m.uid === user?.uid && (
                <Badge variant="secondary" className="text-[9px] px-1 py-0 h-4">
                  Tú
                </Badge>
              )}
            </div>
          ))}
        </div>

        <Dialog open={isContributionOpen} onOpenChange={setIsContributionOpen}>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5 shrink-0 bg-background">
              <Edit3 className="h-3.5 w-3.5 text-primary" />
              Editar Mi Aporte al Fondo
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Mi Aporte Mensual al Hogar</DialogTitle>
              <DialogDescription>
                Define cuánto dinero aportas cada mes al fondo común de la casa para cubrir los gastos compartidos.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <Label htmlFor="my-contrib">Monto Mensual ($ ARS)</Label>
              <Input
                id="my-contrib"
                type="number"
                min="0"
                placeholder="Ej: 500000"
                value={myContributionAmount}
                onChange={(e) => setMyContributionAmount(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Actual: {formatCurrency(contributions[user?.uid || ''] || 0)}
              </p>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setIsContributionOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={handleSaveContribution} disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Guardar Aporte
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* Pestañas de Navegación del Hogar */}
      <Tabs defaultValue="presupuesto" className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 max-w-md">
          <TabsTrigger value="presupuesto" className="gap-1.5 text-xs sm:text-sm">
            <Home className="h-4 w-4" />
            Presupuesto del Hogar
          </TabsTrigger>
          <TabsTrigger value="splitwise" className="gap-1.5 text-xs sm:text-sm">
            <HandCoins className="h-4 w-4" />
            División de Gastos
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: PRESUPUESTO FAMILIAR Y FONDO COMÚN */}
        <TabsContent value="presupuesto" className="space-y-6">
          {householdSummary && (
            <>
              {/* Tarjetas de Resumen de la Economía del Hogar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="border-border/60 bg-gradient-to-br from-card to-primary/5">
                  <CardHeader className="p-4 pb-2">
                    <p className="text-xs text-muted-foreground font-medium flex items-center justify-between">
                      <span>Fondo Total del Hogar</span>
                      <PiggyBank className="h-4 w-4 text-primary" />
                    </p>
                    <p className="text-2xl font-bold tracking-tight text-foreground mt-1">
                      {formatCurrency(householdSummary.totalContributions)}
                    </p>
                  </CardHeader>
                  <CardContent className="p-4 pt-0">
                    <p className="text-[11px] text-muted-foreground">
                      Suma de aportes de todos los integrantes
                    </p>
                  </CardContent>
                </Card>

                <Card className="border-border/60 bg-gradient-to-br from-card to-amber-500/5">
                  <CardHeader className="p-4 pb-2">
                    <p className="text-xs text-muted-foreground font-medium flex items-center justify-between">
                      <span>Gastos de la Casa</span>
                      <Receipt className="h-4 w-4 text-amber-500" />
                    </p>
                    <p className="text-2xl font-bold tracking-tight text-foreground mt-1">
                      {formatCurrency(householdSummary.totalExpenses)}
                    </p>
                  </CardHeader>
                  <CardContent className="p-4 pt-0">
                    <p className="text-[11px] text-muted-foreground">
                      {householdSummary.budgetExecutionPercent}% del fondo consumido
                    </p>
                  </CardContent>
                </Card>

                <Card className={`border-border/60 bg-gradient-to-br ${
                  householdSummary.remainingPool >= 0
                    ? 'from-card to-emerald-500/5'
                    : 'from-card to-red-500/5'
                }`}>
                  <CardHeader className="p-4 pb-2">
                    <p className="text-xs text-muted-foreground font-medium flex items-center justify-between">
                      <span>Saldo Restante en Fondo</span>
                      <Wallet className="h-4 w-4 text-emerald-500" />
                    </p>
                    <p className={`text-2xl font-bold tracking-tight mt-1 ${
                      householdSummary.remainingPool >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}>
                      {formatCurrency(householdSummary.remainingPool)}
                    </p>
                  </CardHeader>
                  <CardContent className="p-4 pt-0">
                    <p className="text-[11px] text-muted-foreground">
                      {householdSummary.remainingPool >= 0 ? 'Disponible para la casa' : 'Déficit en el fondo'}
                    </p>
                  </CardContent>
                </Card>

                <Card className="border-border/60 bg-gradient-to-br from-card to-primary/5">
                  <CardHeader className="p-4 pb-2">
                    <p className="text-xs text-muted-foreground font-medium flex items-center justify-between">
                      <span>Tasa de Ahorro Familiar</span>
                      <TrendingUp className="h-4 w-4 text-primary" />
                    </p>
                    <p className="text-2xl font-bold tracking-tight text-primary mt-1">
                      {householdSummary.savingsRatePercent}%
                    </p>
                  </CardHeader>
                  <CardContent className="p-4 pt-0">
                    <p className="text-[11px] text-muted-foreground">
                      Ahorro conjunto alcanzado este mes
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Grilla: Aportes por Integrante + Presupuesto por Categorías */}
              <div className="grid gap-6 md:grid-cols-2">
                {/* Aportes por Integrante */}
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base font-semibold flex items-center gap-2">
                        <Users className="h-4 w-4 text-primary" />
                        Aportes por Integrante
                      </CardTitle>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-primary"
                        onClick={() => setIsContributionOpen(true)}
                      >
                        Ajustar
                      </Button>
                    </div>
                    <CardDescription>
                      Participación de cada miembro en el fondo común familiar.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {householdSummary.memberContributions.map((member) => {
                      const sharePercent = householdSummary.totalContributions > 0
                        ? Math.round((member.amount / householdSummary.totalContributions) * 100)
                        : 0;

                      return (
                        <div key={member.uid} className="space-y-1.5 p-3 rounded-lg border bg-muted/20">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-semibold text-foreground flex items-center gap-1.5">
                              {member.name}
                              {member.uid === user?.uid && (
                                <Badge variant="secondary" className="text-[9px] px-1 py-0 h-3.5">
                                  Tú
                                </Badge>
                              )}
                            </span>
                            <span className="font-bold text-foreground">
                              {formatCurrency(member.amount)}
                              <span className="text-xs font-normal text-muted-foreground ml-1.5">
                                ({sharePercent}%)
                              </span>
                            </span>
                          </div>
                          <Progress value={sharePercent} className="h-2 [&>div]:bg-primary" />
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>

                {/* Categorías Principales del Hogar */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-semibold flex items-center gap-2">
                      <Home className="h-4 w-4 text-primary" />
                      Presupuesto de la Casa por Categoría
                    </CardTitle>
                    <CardDescription>
                      Control de gastos esenciales del hogar (Alquiler, súper, servicios).
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3.5">
                    {householdSummary.categoryBreakdown.map((cat, idx) => {
                      const execPercent = cat.allocated > 0
                        ? Math.min(100, Math.round((cat.spent / cat.allocated) * 100))
                        : (cat.spent > 0 ? 100 : 0);

                      return (
                        <div key={idx} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-foreground">{cat.category}</span>
                            <span className="text-muted-foreground">
                              <strong className="text-foreground">{formatCurrency(cat.spent)}</strong>
                              {cat.allocated > 0 && ` / ${formatCurrency(cat.allocated)}`}
                            </span>
                          </div>
                          <Progress
                            value={execPercent}
                            className={`h-2 ${
                              execPercent > 90
                                ? '[&>div]:bg-red-500'
                                : execPercent > 70
                                ? '[&>div]:bg-amber-500'
                                : '[&>div]:bg-emerald-500'
                            }`}
                          />
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </TabsContent>

        {/* TAB 2: DIVISIÓN DE GASTOS Y BALANCES CRUZADOS (SPLITWISE) */}
        <TabsContent value="splitwise" className="space-y-6">
          {/* Tarjeta de Liquidación de Deudas Cruzadas (Splitwise Style) */}
          <Card className="border-primary/20">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <HandCoins className="h-5 w-5 text-primary" />
                  <CardTitle className="text-base">Balance de Compensación y Saldos Cruzados</CardTitle>
                </div>
                <Badge variant="outline" className="text-xs">
                  {crossBalances.length === 0 ? 'Al día (Sin deudas)' : `${crossBalances.length} pendientes`}
                </Badge>
              </div>
              <CardDescription>
                Algoritmo de liquidación simplificada: quién le debe a quién para quedar en cero.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {crossBalances.length === 0 ? (
                <div className="flex items-center gap-3 p-4 rounded-lg border bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200 text-sm">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  <div>
                    <p className="font-semibold">¡Están completamente al día!</p>
                    <p className="text-xs opacity-90">
                      No hay deudas cruzadas pendientes en este momento.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {crossBalances.map((bal, idx) => {
                    const iOwe = bal.fromUid === user?.uid;
                    const theyOweMe = bal.toUid === user?.uid;

                    return (
                      <div
                        key={idx}
                        className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 ${
                          iOwe
                            ? 'border-destructive/30 bg-destructive/5'
                            : theyOweMe
                            ? 'border-emerald-500/30 bg-emerald-50/30 dark:bg-emerald-950/20'
                            : 'bg-card'
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 text-sm font-semibold">
                            <span>{bal.fromName}</span>
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                            <span>{bal.toName}</span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {iOwe
                              ? 'Debes transferir'
                              : theyOweMe
                              ? 'Te deben transferir'
                              : 'Deuda entre miembros'}
                            : <strong className="text-foreground">{formatCurrency(bal.amount)}</strong>
                          </p>
                        </div>

                        <Button
                          size="sm"
                          variant={iOwe ? 'default' : 'outline'}
                          className="h-8 text-xs shrink-0"
                          onClick={() => handleSettle(bal)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                          Saldar
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Historial de Gastos Compartidos */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="text-base">Historial de Gastos del Espacio</CardTitle>
                <CardDescription>
                  Total compartido registrado: <strong>{formatCurrency(totalSharedSpent)}</strong>
                </CardDescription>
              </div>
              <Receipt className="h-5 w-5 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {expenses.length === 0 ? (
                <div className="py-8 text-center text-muted-foreground text-xs">
                  Aún no hay gastos registrados en este espacio. Haz clic en &ldquo;Gasto Compartido&rdquo; para agregar el primero.
                </div>
              ) : (
                <div className="divide-y text-sm">
                  {expenses.map((exp) => (
                    <div key={exp.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="font-medium text-foreground">{exp.description}</p>
                        <p className="text-xs text-muted-foreground">
                          Pagado por <strong>{exp.paidByName}</strong> ·{' '}
                          {format(new Date(exp.date), "d 'de' MMMM, yyyy", { locale: es })}
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="font-bold text-foreground">
                          {formatCurrency(exp.totalAmount)}
                        </span>
                        <p className="text-[11px] text-muted-foreground">
                          ({formatCurrency(exp.splits[0]?.amount || 0)} c/u)
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

