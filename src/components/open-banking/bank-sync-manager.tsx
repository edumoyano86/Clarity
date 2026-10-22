'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser } from '@/firebase';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  ConnectedInstitution,
} from '@/lib/definitions';
import {
  SUPPORTED_PROVIDERS,
  connectFinancialInstitution,
  disconnectFinancialInstitution,
  syncInstitutionTransactions,
} from '@/lib/open-banking';
import {
  Building2,
  RefreshCw,
  Plus,
  Trash2,
  CheckCircle2,
  ShieldCheck,
  CreditCard,
  Wallet,
  ArrowRightLeft,
  Loader2,
} from 'lucide-react';

const formatCurrency = (amount: number, currency: string = 'ARS') => {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: currency === 'USDT' ? 'USD' : currency,
    maximumFractionDigits: 0,
  }).format(amount);
};

export function BankSyncManager() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const [institutions, setInstitutions] = useState<ConnectedInstitution[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isConnectOpen, setIsConnectOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<ConnectedInstitution['provider']>('mercadopago');
  const [customAccountName, setCustomAccountName] = useState('');
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);

  useEffect(() => {
    if (!firestore || !user?.uid) return;

    const colRef = collection(firestore, 'users', user.uid, 'connectedInstitutions');
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        const list = snapshot.docs.map((doc) => doc.data() as ConnectedInstitution);
        setInstitutions(list);
        setIsLoading(false);
      },
      (error) => {
        console.error('Error al escuchar instituciones:', error);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [firestore, user?.uid]);

  const handleConnect = async () => {
    if (!firestore || !user?.uid) return;

    try {
      await connectFinancialInstitution(firestore, user.uid, selectedProvider, customAccountName);
      toast({
        title: 'Entidad vinculada con éxito',
        description: 'La conexión Open Finance se estableció de forma segura.',
      });
      setIsConnectOpen(false);
      setCustomAccountName('');
    } catch (err) {
      console.error('Error al vincular entidad:', err);
      toast({
        title: 'Error de conexión',
        description: 'No se pudo vincular la entidad financiera.',
        variant: 'destructive',
      });
    }
  };

  const handleDisconnect = async (id: string, name: string) => {
    if (!firestore || !user?.uid) return;

    try {
      await disconnectFinancialInstitution(firestore, user.uid, id);
      toast({
        title: 'Conexión eliminada',
        description: `Se desvinculó ${name} correctamente.`,
      });
    } catch (err) {
      console.error('Error al desconectar:', err);
      toast({
        title: 'Error',
        description: 'No se pudo desvincular la cuenta.',
        variant: 'destructive',
      });
    }
  };

  const handleSyncOne = async (inst: ConnectedInstitution) => {
    if (!firestore || !user?.uid) return;
    setSyncingId(inst.id);

    try {
      const { addedCount } = await syncInstitutionTransactions(firestore, user.uid, inst);
      toast({
        title: 'Sincronización completada',
        description: addedCount > 0
          ? `Se importaron ${addedCount} movimientos nuevos de ${inst.name}.`
          : `No se encontraron movimientos nuevos en ${inst.name} (todo al día).`,
      });
    } catch (err) {
      console.error('Error al sincronizar:', err);
      toast({
        title: 'Error al sincronizar',
        description: 'No se pudieron descargar los movimientos bancarios.',
        variant: 'destructive',
      });
    } finally {
      setSyncingId(null);
    }
  };

  const handleSyncAll = async () => {
    if (!firestore || !user?.uid || institutions.length === 0) return;
    setIsSyncingAll(true);

    try {
      let totalAdded = 0;
      for (const inst of institutions) {
        const { addedCount } = await syncInstitutionTransactions(firestore, user.uid, inst);
        totalAdded += addedCount;
      }

      toast({
        title: 'Sincronización masiva finalizada',
        description: `Se sincronizaron ${institutions.length} entidades (${totalAdded} movimientos importados).`,
      });
    } catch (err) {
      console.error('Error al sincronizar todo:', err);
      toast({
        title: 'Error',
        description: 'Hubo un inconveniente durante la sincronización.',
        variant: 'destructive',
      });
    } finally {
      setIsSyncingAll(false);
    }
  };

  return (
    <Card className="border-primary/20">
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" />
              <CardTitle>Open Banking y Sincronización Automática</CardTitle>
            </div>
            <CardDescription className="mt-1">
              Conecta tus bancos y billeteras para importar tus movimientos automáticamente sin cargarlos a mano.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            {institutions.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleSyncAll}
                disabled={isSyncingAll}
                className="gap-1.5"
              >
                <RefreshCw className={`h-4 w-4 ${isSyncingAll ? 'animate-spin text-primary' : ''}`} />
                Sincronizar Todo
              </Button>
            )}

            <Dialog open={isConnectOpen} onOpenChange={setIsConnectOpen}>
              <DialogTrigger asChild>
                <Button size="sm" className="gap-1.5">
                  <Plus className="h-4 w-4" />
                  Vincular Cuenta
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Vincular Banco o Billetera Digital</DialogTitle>
                  <DialogDescription>
                    Selecciona tu entidad financiera para activar la lectura automática de movimientos.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="provider-select">Entidad Financiera</Label>
                    <Select
                      value={selectedProvider}
                      onValueChange={(val) => setSelectedProvider(val as any)}
                    >
                      <SelectTrigger id="provider-select">
                        <SelectValue placeholder="Selecciona una entidad" />
                      </SelectTrigger>
                      <SelectContent>
                        {SUPPORTED_PROVIDERS.map((p) => (
                          <SelectItem key={p.provider} value={p.provider}>
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: p.color }}
                              />
                              <span className="font-medium">{p.name}</span>
                              <span className="text-xs text-muted-foreground">({p.defaultMask})</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="custom-name">Alias o Nombre Personalizado (Opcional)</Label>
                    <Input
                      id="custom-name"
                      placeholder="Ej: Mercado Pago Personal o Galicia Sueldo"
                      value={customAccountName}
                      onChange={(e) => setCustomAccountName(e.target.value)}
                    />
                  </div>

                  <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1 text-muted-foreground">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <ShieldCheck className="h-4 w-4 text-emerald-500" />
                      Conexión Segura de Solo Lectura
                    </div>
                    <p>
                      Clarity nunca solicita tu clave de transferencias ni puede mover fondos. Solo consulta
                      el historial de movimientos para clasificarlos contablemente.
                    </p>
                  </div>
                </div>

                <DialogFooter>
                  <Button variant="ghost" onClick={() => setIsConnectOpen(false)}>
                    Cancelar
                  </Button>
                  <Button onClick={handleConnect}>Conectar Entidad</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="py-8 flex justify-center text-muted-foreground text-sm">
            <Loader2 className="h-5 w-5 animate-spin mr-2" />
            Cargando conexiones financieras...
          </div>
        ) : institutions.length === 0 ? (
          <div className="rounded-xl border border-dashed p-8 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <CreditCard className="h-6 w-6" />
            </div>
            <div>
              <p className="font-semibold">No tienes entidades bancarias vinculadas</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                Conecta tu cuenta de Mercado Pago, Galicia o Binance para importar automáticamente tus gastos
                e ingresos diarios sin necesidad de cargarlos a mano.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsConnectOpen(true)}
              className="gap-1.5"
            >
              <Plus className="h-4 w-4" />
              Conectar Primera Entidad
            </Button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {institutions.map((inst) => {
              const isSyncing = syncingId === inst.id || isSyncingAll;
              const providerInfo = SUPPORTED_PROVIDERS.find((p) => p.provider === inst.provider);

              return (
                <div
                  key={inst.id}
                  className="rounded-lg border p-3 bg-card hover:bg-muted/10 transition-colors flex flex-col justify-between space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: providerInfo?.color || '#009EE3' }}
                      />
                      <div>
                        <p className="font-semibold text-sm leading-tight">{inst.name}</p>
                        <p className="text-[11px] text-muted-foreground">{inst.accountMask}</p>
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[10px] text-emerald-600 border-emerald-500/30 gap-1">
                      <CheckCircle2 className="h-2.5 w-2.5" />
                      Activo
                    </Badge>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">
                      Saldo Estimado
                    </span>
                    <p className="text-lg font-bold">
                      {formatCurrency(inst.estimatedBalance, inst.currency)}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {inst.syncedTransactionsCount || 0} movimientos importados
                    </p>
                  </div>

                  <div className="pt-2 border-t flex items-center justify-between gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDisconnect(inst.id, inst.name)}
                      className="h-7 text-xs text-destructive hover:text-destructive px-2"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                      Desvincular
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSyncOne(inst)}
                      disabled={isSyncing}
                      className="h-7 text-xs gap-1.5"
                    >
                      <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin text-primary' : ''}`} />
                      {isSyncing ? 'Sincronizando...' : 'Sincronizar'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

