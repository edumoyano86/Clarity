'use client';

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { NativeCurrency, WalletAccount, WalletType } from '@/lib/definitions';
import { useFirestore, useUser, useCollection, useMemoFirebase } from '@/firebase';
import { collection, addDoc, deleteDoc, doc } from 'firebase/firestore';
import { Wallet, Landmark, Smartphone, Bitcoin, Plus, Trash2, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { usePrivacy } from '@/context/privacy-context';
import { useUserPreferences } from '@/context/user-preferences-context';
import {
  NATIVE_CURRENCIES,
  NATIVE_CURRENCY_LABELS,
  convertNativeToArs,
  formatNativeMoney,
  getExchangeRateToArs,
  normalizeNativeCurrency,
} from '@/lib/multi-currency';

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(amount);
};

export function WalletsSummary() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();
  const { mask } = usePrivacy();
  const { dollarRate } = useUserPreferences();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [walletName, setWalletName] = useState('');
  const [walletType, setWalletType] = useState<WalletType>('fintech');
  const [walletCurrency, setWalletCurrency] = useState<NativeCurrency>('ARS');
  const [initialBalance, setInitialBalance] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const walletsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'wallets');
  }, [firestore, user]);

  const { data: wallets, isLoading } = useCollection<WalletAccount>(walletsQuery);

  const handleAddWallet = async () => {
    if (!firestore || !user || !walletName.trim()) return;
    setIsSaving(true);
    try {
      await addDoc(collection(firestore, 'users', user.uid, 'wallets'), {
        name: walletName.trim(),
        type: walletType,
        currency: walletCurrency,
        balance: Number(initialBalance) || 0,
        createdAt: Date.now(),
      });
      setWalletName('');
      setWalletCurrency('ARS');
      setInitialBalance('');
      setIsModalOpen(false);
      toast({
        title: 'Billetera agregada',
        description: 'La nueva cuenta de origen fue configurada exitosamente.',
      });
    } catch (e) {
      console.error('Error al agregar billetera:', e);
      toast({ title: 'Error', description: 'No se pudo guardar la billetera.', variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteWallet = async (id: string) => {
    if (!firestore || !user) return;
    try {
      await deleteDoc(doc(firestore, 'users', user.uid, 'wallets', id));
      toast({ title: 'Billetera eliminada' });
    } catch (e) {
      toast({ title: 'Error al eliminar', variant: 'destructive' });
    }
  };

  const getWalletIcon = (type: WalletType) => {
    switch (type) {
      case 'efectivo':
        return <Wallet className="h-4 w-4 text-emerald-600" />;
      case 'banco':
        return <Landmark className="h-4 w-4 text-blue-600" />;
      case 'fintech':
        return <Smartphone className="h-4 w-4 text-cyan-600" />;
      case 'cripto':
        return <Bitcoin className="h-4 w-4 text-amber-500" />;
    }
  };

  const totalInWallets = (wallets || []).reduce((sum, w) => {
    const cur = normalizeNativeCurrency(w.currency);
    const rate = getExchangeRateToArs(cur, dollarRate);
    return sum + convertNativeToArs(Number(w.balance) || 0, cur, rate);
  }, 0);

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-primary" />
              <CardTitle className="text-base">Billeteras y Fondos</CardTitle>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setIsModalOpen(true)} className="h-8 text-xs">
              <Plus className="mr-1 h-3.5 w-3.5" /> Nueva
            </Button>
          </div>
          <CardDescription>Distribución de tu capital líquido por cuenta o billetera.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading ? (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : !wallets || wallets.length === 0 ? (
            <div className="text-center py-4 text-xs text-muted-foreground space-y-2">
              <p>No tienes billeteras registradas aún.</p>
              <Button variant="outline" size="sm" onClick={() => setIsModalOpen(true)} className="text-xs">
                Añadir (ej: Efectivo, Mercado Pago)
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {wallets.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between rounded-lg border p-2.5 text-xs bg-card hover:bg-muted/30 transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-muted">
                      {getWalletIcon(w.type)}
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">{w.name}</p>
                      <p className="text-[10px] text-muted-foreground capitalize">
                        {w.type} • {normalizeNativeCurrency(w.currency)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-foreground">
                      {mask(formatNativeMoney(w.balance, normalizeNativeCurrency(w.currency)))}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteWallet(w.id)}
                      className="h-6 w-6 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              ))}
              <div className="flex justify-between items-center pt-2 border-t text-xs font-semibold">
                <span className="text-muted-foreground">Total en Cuentas:</span>
                <span className="text-primary">{mask(formatCurrency(totalInWallets))}</span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal Nueva Billetera */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Nueva Billetera o Cuenta</DialogTitle>
            <DialogDescription>
              Configura un lugar donde guardas dinero (banco, billetera virtual, billetera cripto o efectivo).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="wname">Nombre de la Cuenta</Label>
              <Input
                id="wname"
                value={walletName}
                onChange={(e) => setWalletName(e.target.value)}
                placeholder="Ej: Mercado Pago, Banco Galicia, Efectivo"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wtype">Tipo</Label>
              <select
                id="wtype"
                value={walletType}
                onChange={(e) => setWalletType(e.target.value as WalletType)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="fintech">Billetera Virtual / Fintech (Mercado Pago, Ualá, etc.)</option>
                <option value="banco">Cuenta Bancaria (Galicia, Santander, BBVA, etc.)</option>
                <option value="efectivo">Efectivo en mano</option>
                <option value="cripto">Billetera Cripto / Exchange (Binance, Lemon, etc.)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wcurrency">Moneda Nativa</Label>
              <select
                id="wcurrency"
                value={walletCurrency}
                onChange={(e) => setWalletCurrency(e.target.value as NativeCurrency)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {NATIVE_CURRENCIES.map((cur) => (
                  <option key={cur} value={cur}>
                    {NATIVE_CURRENCY_LABELS[cur]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wbalance">Saldo Actual Inicial ({walletCurrency})</Label>
              <Input
                id="wbalance"
                type="number"
                min="0"
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                placeholder="0"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleAddWallet} disabled={isSaving || !walletName.trim()}>
              {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Guardar Cuenta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

