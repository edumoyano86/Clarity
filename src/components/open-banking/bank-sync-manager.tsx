'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser } from '@/firebase';
import { addDoc, collection, onSnapshot } from 'firebase/firestore';
import type { Categoria, ConnectedInstitution, Transaction, WalletAccount } from '@/lib/definitions';
import {
  SUPPORTED_PROVIDERS,
  connectFinancialInstitution,
  disconnectFinancialInstitution,
  syncInstitutionTransactions,
} from '@/lib/open-banking';
import {
  deduplicateImportedMovements,
  validatePublicCryptoAddress,
  type ImportedBankMovement,
} from '@/lib/open-banking-real';
import { buildMerchantLearningIndex, suggestCategoryAndWallet } from '@/lib/auto-categorizer';
import { convertNativeToArs, getExchangeRateToArs } from '@/lib/multi-currency';
import { useUserPreferences } from '@/context/user-preferences-context';
import { fetchWithFirebaseAuth } from '@/lib/sentinel/authFetch';
import {
  Bitcoin,
  Building2,
  CheckCircle2,
  CreditCard,
  FileUp,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

const formatCurrency = (amount: number, currency: string = 'ARS') => {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: currency === 'USDT' ? 'USD' : currency,
    maximumFractionDigits: 2,
  }).format(amount);
};

interface WatchCryptoWallet {
  id: string;
  chain: 'btc' | 'eth';
  label: string;
  address: string;
  balanceNative: number;
  symbol: string;
  lastCheckedAt: number;
}

export function BankSyncManager() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();
  const { dollarRate } = useUserPreferences();

  const [institutions, setInstitutions] = useState<ConnectedInstitution[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [wallets, setWallets] = useState<WalletAccount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isConnectOpen, setIsConnectOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] =
    useState<ConnectedInstitution['provider']>('mercadopago');
  const [customAccountName, setCustomAccountName] = useState('');
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);

  // Real PDF / Email statement import states
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const [emailAlertText, setEmailAlertText] = useState('');
  const [isParsingImport, setIsParsingImport] = useState(false);
  const [importMovements, setImportMovements] = useState<ImportedBankMovement[]>([]);
  const [selectedImportIds, setSelectedImportIds] = useState<Record<string, boolean>>({});
  const [importSourceTag, setImportSourceTag] = useState<'open_banking_pdf' | 'bank_email'>('open_banking_pdf');
  const [targetWalletId, setTargetWalletId] = useState('');
  const [isCommittingImport, setIsCommittingImport] = useState(false);

  // Public watch-only crypto wallets
  const [watchChain, setWatchChain] = useState<'btc' | 'eth'>('btc');
  const [watchLabel, setWatchLabel] = useState('');
  const [watchAddress, setWatchAddress] = useState('');
  const [isCheckingCrypto, setIsCheckingCrypto] = useState(false);
  const [watchWallets, setWatchWallets] = useState<WatchCryptoWallet[]>([]);

  useEffect(() => {
    if (!firestore || !user?.uid) return;

    const unsubInst = onSnapshot(
      collection(firestore, 'users', user.uid, 'connectedInstitutions'),
      (snapshot) => {
        setInstitutions(snapshot.docs.map((d) => d.data() as ConnectedInstitution));
        setIsLoading(false);
      },
      () => setIsLoading(false)
    );
    const unsubTx = onSnapshot(
      collection(firestore, 'users', user.uid, 'transactions'),
      (snapshot) => {
        setRecentTransactions(
          snapshot.docs.map((d) => ({ ...(d.data() as Omit<Transaction, 'id'>), id: d.id }))
        );
      },
      () => {}
    );
    const unsubCat = onSnapshot(
      collection(firestore, 'users', user.uid, 'expenseCategories'),
      (snapshot) => {
        setCategorias(
          snapshot.docs.map((d) => ({ ...(d.data() as Omit<Categoria, 'id'>), id: d.id }))
        );
      },
      () => {}
    );
    const unsubWallet = onSnapshot(
      collection(firestore, 'users', user.uid, 'wallets'),
      (snapshot) => {
        setWallets(
          snapshot.docs.map((d) => ({ ...(d.data() as Omit<WalletAccount, 'id'>), id: d.id }))
        );
      },
      () => {}
    );

    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(`clarity_watch_wallets:${user.uid}`);
        if (raw) setWatchWallets(JSON.parse(raw));
      } catch {
        // ignore storage read error
      }
    }

    return () => {
      unsubInst();
      unsubTx();
      unsubCat();
      unsubWallet();
    };
  }, [firestore, user?.uid]);

  const merchantIndex = useMemo(
    () => buildMerchantLearningIndex(recentTransactions),
    [recentTransactions]
  );

  const prepareMovementsPreview = (
    rawMoves: ImportedBankMovement[],
    srcTag: 'open_banking_pdf' | 'bank_email'
  ) => {
    const deduped = deduplicateImportedMovements(rawMoves, recentTransactions).map((m) => {
      if (m.type !== 'gasto' || m.categoryId) return m;
      const sug = suggestCategoryAndWallet(m.description, merchantIndex, categorias, wallets);
      return sug ? { ...m, categoryId: sug.categoryId } : m;
    });
    const checkedMap: Record<string, boolean> = {};
    for (const m of deduped) {
      checkedMap[m.id] = !m.isDuplicate;
    }
    setImportMovements(deduped);
    setSelectedImportIds(checkedMap);
    setImportSourceTag(srcTag);
  };

  const handleUploadStatementFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsParsingImport(true);
    try {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const base64 = String(ev.target?.result || '');
        try {
          const res = await fetchWithFirebaseAuth('/api/open-banking/statement-import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'pdf_or_image',
              fileBase64: base64,
              mimeType: file.type || 'application/pdf',
            }),
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'Error leyendo resumen.');
          prepareMovementsPreview(json.movements || [], 'open_banking_pdf');
          toast({
            title: 'Resumen procesado',
            description: `Se detectaron ${(json.movements || []).length} movimiento(s). Revisa y confirma.`,
          });
        } catch (err) {
          toast({
            title: 'No se pudo procesar el resumen',
            description: err instanceof Error ? err.message : 'Intenta nuevamente.',
            variant: 'destructive',
          });
        } finally {
          setIsParsingImport(false);
        }
      };
      reader.readAsDataURL(file);
    } finally {
      if (pdfInputRef.current) pdfInputRef.current.value = '';
    }
  };

  const handleParseEmailAlert = async () => {
    if (!emailAlertText.trim()) return;
    setIsParsingImport(true);
    try {
      const res = await fetchWithFirebaseAuth('/api/open-banking/statement-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'email_alert',
          rawText: emailAlertText.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'No se pudieron detectar movimientos.');
      prepareMovementsPreview(json.movements || [], 'bank_email');
      toast({
        title: 'Comprobantes detectados',
        description: `Revisa ${(json.movements || []).length} movimiento(s) en la vista previa.`,
      });
    } catch (err) {
      toast({
        title: 'Error analizando texto',
        description: err instanceof Error ? err.message : 'Verifica el texto pegado.',
        variant: 'destructive',
      });
    } finally {
      setIsParsingImport(false);
    }
  };

  const handleCommitImportedMovements = async () => {
    if (!firestore || !user?.uid) return;
    const toImport = importMovements.filter((m) => selectedImportIds[m.id]);
    if (toImport.length === 0) return;

    setIsCommittingImport(true);
    try {
      const txCol = collection(firestore, 'users', user.uid, 'transactions');
      for (const m of toImport) {
        const rate = getExchangeRateToArs(m.currency, dollarRate);
        const amountArs = convertNativeToArs(m.amount, m.currency, rate);
        const txDoc: Record<string, unknown> = {
          type: m.type,
          amount: amountArs,
          currency: m.currency,
          description: m.description.slice(0, 140),
          date: m.date,
          source: importSourceTag,
          createdAt: Date.now(),
        };
        if (m.categoryId) txDoc.categoryId = m.categoryId;
        if (targetWalletId) txDoc.walletId = targetWalletId;
        if (m.externalId) txDoc.externalId = m.externalId;
        await addDoc(txCol, txDoc);
      }

      toast({
        title: 'Importación completada',
        description: `Se guardaron ${toImport.length} movimiento(s) en Clarity.`,
      });
      setImportMovements([]);
      setEmailAlertText('');
    } catch (err) {
      toast({
        title: 'Error guardando movimientos',
        description: err instanceof Error ? err.message : 'Intenta nuevamente.',
        variant: 'destructive',
      });
    } finally {
      setIsCommittingImport(false);
    }
  };

  const handleCheckPublicCryptoWallet = async () => {
    if (!user?.uid) return;
    const cleanAddr = watchAddress.trim();
    if (!validatePublicCryptoAddress(watchChain, cleanAddr)) {
      toast({
        title: 'Dirección pública inválida',
        description:
          watchChain === 'btc'
            ? 'Ingresa una dirección BTC válida (1..., 3... o bc1...).'
            : 'Ingresa una dirección ETH válida (0x + 40 hex).',
        variant: 'destructive',
      });
      return;
    }

    setIsCheckingCrypto(true);
    try {
      const res = await fetchWithFirebaseAuth('/api/open-banking/crypto-watch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chain: watchChain, address: cleanAddr }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Error consultando blockchain.');

      const entry: WatchCryptoWallet = {
        id: `${watchChain}_${cleanAddr.slice(0, 10)}_${Date.now()}`,
        chain: watchChain,
        label: watchLabel.trim() || `${watchChain.toUpperCase()} Pública`,
        address: cleanAddr,
        balanceNative: json.balanceNative,
        symbol: json.symbol,
        lastCheckedAt: Date.now(),
      };
      const next = [entry, ...watchWallets.filter((w) => w.address !== cleanAddr)];
      setWatchWallets(next);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(`clarity_watch_wallets:${user.uid}`, JSON.stringify(next));
      }
      setWatchAddress('');
      setWatchLabel('');
      toast({
        title: 'Wallet consultada (Solo Lectura)',
        description: `Saldo on-chain: ${json.balanceNative} ${json.symbol}.`,
      });
    } catch (err) {
      toast({
        title: 'No se pudo consultar la dirección',
        description: err instanceof Error ? err.message : 'Intenta más tarde.',
        variant: 'destructive',
      });
    } finally {
      setIsCheckingCrypto(false);
    }
  };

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
    } catch {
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
      toast({ title: 'Conexión eliminada', description: `Se desvinculó ${name} correctamente.` });
    } catch {
      toast({ title: 'Error', description: 'No se pudo desvincular la cuenta.', variant: 'destructive' });
    }
  };

  const handleSyncOne = async (inst: ConnectedInstitution) => {
    if (!firestore || !user?.uid) return;
    setSyncingId(inst.id);
    try {
      const { addedCount } = await syncInstitutionTransactions(firestore, user.uid, inst);
      toast({
        title: 'Sincronización completada',
        description:
          addedCount > 0
            ? `Se importaron ${addedCount} movimientos nuevos de ${inst.name}.`
            : `No se encontraron movimientos nuevos en ${inst.name} (todo al día).`,
      });
    } catch {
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
    } catch {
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
              <CardTitle>Open Banking Real & Ingesta Inteligente</CardTitle>
            </div>
            <CardDescription className="mt-1">
              Importa resúmenes en PDF o alertas por email con Gemini, monitorea direcciones cripto on-chain y sincroniza tus bancos.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        <Tabs defaultValue="import" className="space-y-4">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="import" className="text-xs">
              Resumen PDF / Email
            </TabsTrigger>
            <TabsTrigger value="crypto" className="text-xs">
              Wallets Cripto (Read-Only)
            </TabsTrigger>
            <TabsTrigger value="connections" className="text-xs">
              Bancos ({institutions.length})
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Real PDF / Email statement import */}
          <TabsContent value="import" className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-dashed p-4 space-y-3 bg-muted/20">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <FileUp className="h-4 w-4 text-primary" />
                  <span>Importar Resumen Bancario / Tarjeta (PDF o Foto)</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Gemini Multimodal extrae los consumos, detecta duplicados contra tu historial y sugiere la categoría.
                </p>
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  onChange={handleUploadStatementFile}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isParsingImport}
                  onClick={() => pdfInputRef.current?.click()}
                >
                  {isParsingImport ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <FileUp className="mr-2 h-3.5 w-3.5" />}
                  Subir PDF o Imagen
                </Button>
              </div>

              <div className="rounded-xl border p-4 space-y-2.5 bg-muted/10">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <Mail className="h-4 w-4 text-primary" />
                  <span>Ingesta por Alerta Bancaria / Email</span>
                </div>
                <Textarea
                  rows={3}
                  value={emailAlertText}
                  onChange={(e) => setEmailAlertText(e.target.value)}
                  placeholder="Pega aquí líneas de alertas de Galicia, Mercado Pago, Visa... Ej: 08/12 Compra en Coto $18.450"
                  className="text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={isParsingImport || !emailAlertText.trim()}
                  onClick={() => void handleParseEmailAlert()}
                >
                  {isParsingImport && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                  Analizar Comprobantes
                </Button>
              </div>
            </div>

            {importMovements.length > 0 && (
              <div className="rounded-xl border p-4 space-y-3 bg-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    Vista Previa Editable ({importMovements.length} detectados)
                  </p>
                  <div className="flex items-center gap-2">
                    <select
                      value={targetWalletId}
                      onChange={(e) => setTargetWalletId(e.target.value)}
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="">Sin billetera asociada</option>
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      disabled={
                        isCommittingImport ||
                        Object.values(selectedImportIds).filter(Boolean).length === 0
                      }
                      onClick={() => void handleCommitImportedMovements()}
                    >
                      {isCommittingImport && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                      Importar ({Object.values(selectedImportIds).filter(Boolean).length})
                    </Button>
                  </div>
                </div>

                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {importMovements.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs"
                    >
                      <label className="flex items-center gap-2 flex-1 min-w-[200px]">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedImportIds[m.id])}
                          onChange={(e) =>
                            setSelectedImportIds((prev) => ({
                              ...prev,
                              [m.id]: e.target.checked,
                            }))
                          }
                        />
                        <input
                          type="text"
                          value={m.description}
                          onChange={(e) => {
                            const val = e.target.value;
                            setImportMovements((prev) =>
                              prev.map((x) => (x.id === m.id ? { ...x, description: val } : x))
                            );
                          }}
                          className="flex-1 bg-transparent border-b border-transparent focus:border-border outline-none font-medium"
                        />
                        {m.isDuplicate && (
                          <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/40">
                            Posible duplicado
                          </Badge>
                        )}
                      </label>

                      <div className="flex items-center gap-2">
                        {m.type === 'gasto' && (
                          <select
                            value={m.categoryId || ''}
                            onChange={(e) => {
                              const catId = e.target.value;
                              setImportMovements((prev) =>
                                prev.map((x) => (x.id === m.id ? { ...x, categoryId: catId } : x))
                              );
                            }}
                            className="h-7 rounded border bg-background px-2 text-[11px]"
                          >
                            <option value="">Categoría...</option>
                            {categorias.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <Badge
                          variant={m.type === 'ingreso' ? 'secondary' : 'outline'}
                          className={m.type === 'ingreso' ? 'text-emerald-600' : 'text-destructive'}
                        >
                          {m.type === 'ingreso' ? '+' : '-'} {formatCurrency(m.amount, m.currency)}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          {/* TAB 2: Public read-only blockchain watch */}
          <TabsContent value="crypto" className="space-y-4">
            <div className="rounded-xl border p-4 space-y-3 bg-muted/10">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Bitcoin className="h-4 w-4 text-amber-500" />
                <span>Monitoreo On-Chain Read-Only (Sin Claves Privadas)</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <select
                  value={watchChain}
                  onChange={(e) => setWatchChain(e.target.value as 'btc' | 'eth')}
                  className="h-10 rounded-md border border-input bg-background px-3 text-xs"
                >
                  <option value="btc">Bitcoin (BTC)</option>
                  <option value="eth">Ethereum (ETH)</option>
                </select>
                <Input
                  value={watchLabel}
                  onChange={(e) => setWatchLabel(e.target.value)}
                  placeholder="Alias (ej: Ledger Frío)"
                  className="text-xs"
                />
                <Input
                  value={watchAddress}
                  onChange={(e) => setWatchAddress(e.target.value)}
                  placeholder="Dirección pública (bc1... / 0x...)"
                  className="text-xs sm:col-span-2"
                />
              </div>
              <Button
                type="button"
                size="sm"
                disabled={isCheckingCrypto || !watchAddress.trim()}
                onClick={() => void handleCheckPublicCryptoWallet()}
              >
                {isCheckingCrypto ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Plus className="mr-2 h-3.5 w-3.5" />}
                Consultar Saldo en Red Pública
              </Button>
            </div>

            {watchWallets.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {watchWallets.map((w) => (
                  <div key={w.id} className="rounded-lg border p-3 flex items-center justify-between text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold">{w.label}</p>
                      <p className="text-[11px] text-muted-foreground truncate max-w-[220px]">
                        {w.address}
                      </p>
                    </div>
                    <Badge variant="secondary" className="font-mono">
                      {w.balanceNative} {w.symbol}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* TAB 3: Connected simulated/provider institutions */}
          <TabsContent value="connections" className="space-y-4">
            <div className="flex flex-wrap items-center justify-end gap-2">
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
                      Selecciona tu entidad financiera para activar la sincronización de movimientos.
                    </DialogDescription>
                  </DialogHeader>

                  <div className="space-y-4 py-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="provider-select">Entidad Financiera</Label>
                      <Select
                        value={selectedProvider}
                        onValueChange={(val) => setSelectedProvider(val as ConnectedInstitution['provider'])}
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
                        Clarity nunca solicita claves de transferencias ni puede mover fondos.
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

            {isLoading ? (
              <div className="py-8 flex justify-center text-muted-foreground text-sm">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                Cargando conexiones financieras...
              </div>
            ) : institutions.length === 0 ? (
              <div className="rounded-xl border border-dashed p-6 text-center space-y-2">
                <CreditCard className="h-6 w-6 text-primary mx-auto" />
                <p className="text-sm font-semibold">Sin conexiones bancarias adicionales</p>
                <p className="text-xs text-muted-foreground">
                  También puedes usar la pestaña &quot;Resumen PDF / Email&quot; para importar tus extractos reales ahora mismo.
                </p>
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
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
