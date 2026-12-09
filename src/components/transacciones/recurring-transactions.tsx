'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Calendar, Loader2, Play, RotateCw, Trash2, Wallet } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useFirestore, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { ToastAction } from '@/components/ui/toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import type { Categoria, RecurringTransaction, WalletAccount } from '@/lib/definitions';
import {
  CADENCE_LABELS,
  processDueRecurringTransactions,
  undoAppliedRecurringRecords,
  type RecurringCadence,
} from '@/lib/recurring-engine';

interface RecurringTransactionsProps {
  categorias?: Categoria[];
  userId?: string;
}

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(amount);

export function RecurringTransactions({ categorias = [], userId }: RecurringTransactionsProps) {
  const firestore = useFirestore();
  const { user } = useUser();
  const effectiveUserId = userId || user?.uid;
  const { toast } = useToast();

  const [items, setItems] = useState<RecurringTransaction[]>([]);
  const [wallets, setWallets] = useState<WalletAccount[]>([]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'ingreso' | 'gasto'>('gasto');
  const [cadence, setCadence] = useState<RecurringCadence>('mensual');
  const [categoryId, setCategoryId] = useState<string>('');
  const [walletId, setWalletId] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  useEffect(() => {
    if (!firestore || !effectiveUserId) return;
    const ref = collection(firestore, 'users', effectiveUserId, 'recurringTransactions');
    const q = query(ref, orderBy('nextDate', 'asc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setItems(
        snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<RecurringTransaction, 'id'>),
        })) as RecurringTransaction[]
      );
    });
    return () => unsubscribe();
  }, [firestore, effectiveUserId]);

  useEffect(() => {
    if (!firestore || !effectiveUserId) return;
    const walletsRef = collection(firestore, 'users', effectiveUserId, 'wallets');
    const unsub = onSnapshot(walletsRef, (snapshot) => {
      setWallets(
        snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WalletAccount, 'id'>),
        }))
      );
    });
    return () => unsub();
  }, [firestore, effectiveUserId]);

  const processDueItems = useCallback(async () => {
    if (!firestore || !effectiveUserId || items.length === 0) return;
    setIsProcessing(true);

    try {
      const applied = await processDueRecurringTransactions(firestore, effectiveUserId, items);
      if (applied.length > 0) {
        toast({
          title: 'Transacciones recurrentes aplicadas',
          description: `Se registraron ${applied.length} movimiento(s) automáticamente.`,
          action: (
            <ToastAction
              altText="Deshacer"
              onClick={() => {
                void undoAppliedRecurringRecords(firestore, effectiveUserId, applied).then(
                  (reverted) => {
                    if (reverted > 0) {
                      toast({
                        title: 'Recurrencias revertidas',
                        description: `Se deshicieron ${reverted} movimiento(s).`,
                      });
                    }
                  }
                );
              }}
            >
              Deshacer
            </ToastAction>
          ),
        });
      }
    } catch (err) {
      console.error('Error al procesar transacciones recurrentes:', err);
    } finally {
      setIsProcessing(false);
    }
  }, [firestore, effectiveUserId, items, toast]);

  useEffect(() => {
    if (items.some((i) => i.active !== false && i.nextDate <= Date.now())) {
      void processDueItems();
    }
  }, [items, processDueItems]);

  const addItem = async () => {
    if (!firestore || !effectiveUserId || !description.trim()) return;
    setIsAdding(true);
    try {
      await addDoc(collection(firestore, 'users', effectiveUserId, 'recurringTransactions'), {
        description: description.trim(),
        amount: Math.max(0, Number(amount) || 0),
        type,
        cadence,
        nextDate: Date.now(),
        active: true,
        ...(type === 'gasto' && categoryId ? { categoryId } : {}),
        ...(walletId ? { walletId } : {}),
      });
      setDescription('');
      setAmount('');
      setType('gasto');
      setCadence('mensual');
      setCategoryId('');
      setWalletId('');
      toast({
        title: 'Recurrencia guardada',
        description: 'Se programó la transacción automática periódica.',
      });
    } finally {
      setIsAdding(false);
    }
  };

  const deleteItem = async (id: string) => {
    if (!firestore || !effectiveUserId) return;
    await deleteDoc(doc(firestore, 'users', effectiveUserId, 'recurringTransactions', id));
    toast({
      title: 'Recurrencia eliminada',
      description: 'Ya no se generarán transacciones automáticas para este concepto.',
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RotateCw className="h-5 w-5 text-primary" />
            <CardTitle>Transacciones Recurrentes Automáticas</CardTitle>
          </div>
          {items.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={isProcessing}
              onClick={processDueItems}
              title="Verificar y procesar ciclos vencidos"
            >
              {isProcessing ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Play className="mr-2 h-4 w-4 text-emerald-600" />
              )}
              Verificar Vencidos
            </Button>
          )}
        </div>
        <CardDescription>
          Programa gastos o ingresos fijos (alquiler, sueldo, suscripciones). Se ejecutan
          automáticamente al abrir Clarity e impactan la billetera vinculada si eliges una.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 rounded-lg border p-4 bg-muted/20">
          <div className="grid gap-2">
            <Label>Descripción</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej: Alquiler, Spotify, Sueldo mensual"
            />
          </div>
          <div className="grid gap-2 grid-cols-2">
            <div>
              <Label>Monto</Label>
              <Input
                type="number"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Ej: 50000"
              />
            </div>
            <div>
              <Label>Frecuencia</Label>
              <select
                value={cadence}
                onChange={(e) => setCadence(e.target.value as RecurringCadence)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm"
              >
                {Object.entries(CADENCE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label>Tipo de Movimiento</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                variant={type === 'gasto' ? 'default' : 'outline'}
                className="w-full"
                onClick={() => setType('gasto')}
              >
                Gasto
              </Button>
              <Button
                type="button"
                size="sm"
                variant={type === 'ingreso' ? 'default' : 'outline'}
                className="w-full"
                onClick={() => setType('ingreso')}
              >
                Ingreso
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {type === 'gasto' && categorias.length > 0 && (
              <div className="grid gap-2">
                <Label>Categoría Asignada (Opcional)</Label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm"
                >
                  <option value="">Selecciona una categoría</option>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {wallets.length > 0 && (
              <div className="grid gap-2">
                <Label>Billetera Asociada (Opcional)</Label>
                <select
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm"
                >
                  <option value="">Sin vincular billetera</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatCurrency(w.balance)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <Button onClick={addItem} className="w-full" disabled={isAdding || !description.trim()}>
            {isAdding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCw className="mr-2 h-4 w-4" />}
            Guardar Recurrencia
          </Button>
        </div>

        {items.length ? (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">
              Recurrencias Activas ({items.length})
            </h4>
            {items.map((item) => {
              const cat = categorias.find((c) => c.id === item.categoryId);
              const linkedWallet = wallets.find((w) => w.id === item.walletId);
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border p-3 text-sm bg-card shadow-sm hover:border-primary/40 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{item.description}</p>
                      <Badge variant={item.type === 'ingreso' ? 'default' : 'secondary'}>
                        {item.type}
                      </Badge>
                      <Badge variant="outline" className="capitalize">
                        {CADENCE_LABELS[item.cadence] || item.cadence}
                      </Badge>
                      {cat && (
                        <Badge variant="outline" className="text-xs text-muted-foreground">
                          {cat.name}
                        </Badge>
                      )}
                      {linkedWallet && (
                        <Badge variant="outline" className="text-xs text-primary border-primary/30 gap-1">
                          <Wallet className="h-3 w-3" />
                          {linkedWallet.name}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {formatCurrency(item.amount)}
                      </span>
                      <span>·</span>
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        Próximo ciclo: {format(new Date(item.nextDate), "dd 'de' MMMM, yyyy", { locale: es })}
                      </span>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => deleteItem(item.id)}
                    title="Eliminar recurrencia"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground text-center py-4">
            No tienes transacciones recurrentes configuradas.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
