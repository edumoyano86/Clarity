'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AreaChart,
  ArrowRightLeft,
  Calendar,
  CircleHelp,
  Compass,
  Eye,
  EyeOff,
  Flame,
  LayoutDashboard,
  Loader2,
  MinusCircle,
  Notebook,
  PlusCircle,
  Search,
  Settings,
  Shapes,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { collection, addDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { useFirestore, useUser } from '@/firebase';
import { usePrivacy } from '@/context/privacy-context';
import { useUserPreferences } from '@/context/user-preferences-context';
import { useToast } from '@/hooks/use-toast';
import type { Categoria, Transaction } from '@/lib/definitions';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export const OPEN_COMMAND_PALETTE_EVENT = 'clarity:open-command-palette';

const NAVIGATION_ROUTES = [
  { href: '/', label: 'Resumen', keywords: 'dashboard inicio balance', icon: LayoutDashboard },
  { href: '/transacciones', label: 'Transacciones', keywords: 'gastos ingresos pagos', icon: ArrowRightLeft },
  { href: '/cuentas', label: 'Cuentas por Pagar', keywords: 'deudas abonos vencimientos', icon: Wallet },
  { href: '/compartido', label: 'Finanzas Compartidas', keywords: 'hogar pareja splitwise', icon: Users },
  { href: '/deseos', label: 'Deseos y Prioridades', keywords: 'wishlist compras metas', icon: Sparkles },
  { href: '/sentinel', label: 'Sentinel Hub', keywords: 'noticias pasteleria recetas deportes ofertas boveda', icon: Compass },
  { href: '/categorias', label: 'Categorías y Presupuestos', keywords: 'regla 50 30 20 topes', icon: Shapes },
  { href: '/inversiones', label: 'Inversiones', keywords: 'cripto btc cedears acciones fci', icon: AreaChart },
  { href: '/simulador-fire', label: 'Simulador F.I.R.E.', keywords: 'libertad financiera retiro', icon: Flame },
  { href: '/agenda', label: 'Agenda Financiera', keywords: 'calendario citas', icon: Calendar },
  { href: '/notas', label: 'Notas', keywords: 'apuntes cuaderno', icon: Notebook },
  { href: '/configuracion', label: 'Configuración', keywords: 'moneda dolar respaldo open banking bot', icon: Settings },
  { href: '/soporte', label: 'Soporte y Ayuda', keywords: 'faq contacto', icon: CircleHelp },
];

export function CommandPalette() {
  const router = useRouter();
  const firestore = useFirestore();
  const { user } = useUser();
  const { isPrivate, togglePrivacy, mask } = usePrivacy();
  const { formatPreferred } = useUserPreferences();
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([]);
  const [loadingRecents, setLoadingRecents] = useState(false);

  // Quick transaction modal state
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickType, setQuickType] = useState<'gasto' | 'ingreso'>('gasto');
  const [quickDescription, setQuickDescription] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [quickCategoryId, setQuickCategoryId] = useState<string>('');
  const [categories, setCategories] = useState<Categoria[]>([]);
  const [isSavingQuick, setIsSavingQuick] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    const handleOpenEvent = () => setOpen(true);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, handleOpenEvent);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, handleOpenEvent);
    };
  }, []);

  // Lazy load last 20 transactions only when Command Palette opens
  useEffect(() => {
    if (!open || !firestore || !user?.uid) return;
    let active = true;
    setLoadingRecents(true);

    const txQuery = query(
      collection(firestore, 'users', user.uid, 'transactions'),
      orderBy('date', 'desc'),
      limit(20)
    );
    getDocs(txQuery)
      .then((snap) => {
        if (!active) return;
        setRecentTransactions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Transaction, 'id'>) }))
        );
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingRecents(false);
      });

    return () => {
      active = false;
    };
  }, [open, firestore, user?.uid]);

  // Lazy load expense categories when opening Quick Transaction modal
  useEffect(() => {
    if (!quickOpen || !firestore || !user?.uid) return;
    let active = true;
    getDocs(collection(firestore, 'users', user.uid, 'expenseCategories'))
      .then((snap) => {
        if (!active) return;
        setCategories(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Categoria, 'id'>) }))
        );
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [quickOpen, firestore, user?.uid]);

  const navigateTo = useCallback(
    (href: string) => {
      setOpen(false);
      router.push(href);
    },
    [router]
  );

  const openQuickModal = useCallback((type: 'gasto' | 'ingreso') => {
    setOpen(false);
    setQuickType(type);
    setQuickDescription('');
    setQuickAmount('');
    setQuickCategoryId('');
    setQuickOpen(true);
  }, []);

  const handleSaveQuickTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !user?.uid) return;

    const cleanDesc = quickDescription.trim().slice(0, 500);
    const numericAmount = Number(quickAmount);
    if (!cleanDesc || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast({
        title: 'Datos incompletos',
        description: 'Ingresa una descripción y un monto mayor a cero.',
        variant: 'destructive',
      });
      return;
    }

    setIsSavingQuick(true);
    try {
      const now = Date.now();
      await addDoc(collection(firestore, 'users', user.uid, 'transactions'), {
        type: quickType,
        amount: numericAmount,
        description: cleanDesc,
        date: now,
        ...(quickType === 'gasto' && quickCategoryId ? { categoryId: quickCategoryId } : {}),
        userId: user.uid,
        createdAt: now,
        source: 'command-palette',
      });

      toast({
        title: quickType === 'gasto' ? 'Gasto registrado' : 'Ingreso registrado',
        description: `${cleanDesc} (${formatPreferred(numericAmount)}) guardado correctamente.`,
      });
      setQuickOpen(false);
    } catch (err) {
      console.error('Error en registro rápido Ctrl+K:', err);
      toast({
        title: 'Error al guardar',
        description: 'No se pudo registrar el movimiento.',
        variant: 'destructive',
      });
    } finally {
      setIsSavingQuick(false);
    }
  };

  return (
    <>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <DialogTitle className="sr-only">Paleta de Comandos de Clarity</DialogTitle>
        <CommandInput placeholder="Buscar secciones, acciones rápidas o últimos movimientos..." />
        <CommandList>
          <CommandEmpty>
            <div className="flex flex-col items-center gap-1 py-4 text-muted-foreground">
              <Search className="h-5 w-5 opacity-50" />
              <span>Sin coincidencias en Clarity.</span>
            </div>
          </CommandEmpty>

          <CommandGroup heading="Acciones Rápidas">
            <CommandItem onSelect={() => openQuickModal('gasto')}>
              <MinusCircle className="mr-2 h-4 w-4 text-rose-500" />
              <span>Registrar Gasto Rápido</span>
              <CommandShortcut>Gasto</CommandShortcut>
            </CommandItem>
            <CommandItem onSelect={() => openQuickModal('ingreso')}>
              <PlusCircle className="mr-2 h-4 w-4 text-emerald-500" />
              <span>Registrar Ingreso Rápido</span>
              <CommandShortcut>Ingreso</CommandShortcut>
            </CommandItem>
            <CommandItem
              onSelect={() => {
                togglePrivacy();
                setOpen(false);
              }}
            >
              {isPrivate ? (
                <Eye className="mr-2 h-4 w-4 text-primary" />
              ) : (
                <EyeOff className="mr-2 h-4 w-4 text-primary" />
              )}
              <span>
                {isPrivate ? 'Desactivar Modo Privacidad (Mostrar saldos)' : 'Activar Modo Privacidad (Ocultar saldos)'}
              </span>
            </CommandItem>
            <CommandItem onSelect={() => navigateTo('/sentinel')}>
              <Compass className="mr-2 h-4 w-4 text-cyan-500" />
              <span>Abrir Sentinel Hub</span>
              <CommandShortcut>/sentinel</CommandShortcut>
            </CommandItem>
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading="Navegación">
            {NAVIGATION_ROUTES.map((route) => {
              const Icon = route.icon;
              return (
                <CommandItem
                  key={route.href}
                  value={`${route.label} ${route.keywords}`}
                  onSelect={() => navigateTo(route.href)}
                >
                  <Icon className="mr-2 h-4 w-4 text-muted-foreground" />
                  <span>{route.label}</span>
                  <CommandShortcut>{route.href}</CommandShortcut>
                </CommandItem>
              );
            })}
          </CommandGroup>

          {(loadingRecents || recentTransactions.length > 0) && (
            <>
              <CommandSeparator />
              <CommandGroup heading={loadingRecents ? 'Cargando últimos movimientos...' : 'Últimos Movimientos'}>
                {recentTransactions.map((tx) => {
                  const sign = tx.type === 'ingreso' ? '+' : '-';
                  const dateLabel = new Date(tx.date).toLocaleDateString('es-AR', {
                    day: '2-digit',
                    month: '2-digit',
                  });
                  return (
                    <CommandItem
                      key={tx.id}
                      value={`${tx.description} ${tx.type} ${dateLabel}`}
                      onSelect={() => navigateTo('/transacciones')}
                    >
                      <ArrowRightLeft className="mr-2 h-4 w-4 text-muted-foreground" />
                      <span className="truncate flex-1">{tx.description}</span>
                      <span
                        className={`ml-2 text-xs font-mono ${
                          tx.type === 'ingreso' ? 'text-emerald-600' : 'text-rose-500'
                        }`}
                      >
                        {sign}
                        {mask(formatPreferred(tx.amount))}
                      </span>
                      <CommandShortcut className="ml-2">{dateLabel}</CommandShortcut>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </>
          )}
        </CommandList>
      </CommandDialog>

      <Dialog open={quickOpen} onOpenChange={setQuickOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>
              {quickType === 'gasto' ? 'Registrar Gasto Rápido' : 'Registrar Ingreso Rápido'}
            </DialogTitle>
            <DialogDescription>
              Carga inmediata en Clarity sin salir de tu pantalla actual.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveQuickTransaction} className="space-y-4 pt-1">
            <div className="flex rounded-lg border bg-muted/50 p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setQuickType('gasto')}
                className={`flex-1 py-1.5 rounded-md transition-colors ${
                  quickType === 'gasto' ? 'bg-background text-rose-600 shadow-xs' : 'text-muted-foreground'
                }`}
              >
                Gasto
              </button>
              <button
                type="button"
                onClick={() => setQuickType('ingreso')}
                className={`flex-1 py-1.5 rounded-md transition-colors ${
                  quickType === 'ingreso' ? 'bg-background text-emerald-600 shadow-xs' : 'text-muted-foreground'
                }`}
              >
                Ingreso
              </button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quick-desc">Descripción</Label>
              <Input
                id="quick-desc"
                placeholder={quickType === 'gasto' ? 'Ej: Supermercado Coto' : 'Ej: Honorarios / Sueldo'}
                value={quickDescription}
                onChange={(e) => setQuickDescription(e.target.value)}
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quick-amount">Monto (ARS)</Label>
              <Input
                id="quick-amount"
                type="number"
                step="any"
                min="0.01"
                placeholder="0.00"
                value={quickAmount}
                onChange={(e) => setQuickAmount(e.target.value)}
              />
            </div>

            {quickType === 'gasto' && categories.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="quick-cat">Categoría (Opcional)</Label>
                <Select value={quickCategoryId} onValueChange={setQuickCategoryId}>
                  <SelectTrigger id="quick-cat">
                    <SelectValue placeholder="Selecciona una categoría" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setQuickOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isSavingQuick}>
                {isSavingQuick ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Guardando...
                  </>
                ) : (
                  'Guardar'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
