'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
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
import { Separator } from '@/components/ui/separator';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useAuth, useFirestore, useUser } from '@/firebase';
import { updateProfile } from 'firebase/auth';
import { doc, getDoc, setDoc, collection, getDocs } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import {
  User,
  Coins,
  ShieldAlert,
  Download,
  Sparkles,
  Save,
  Loader2,
  Database,
  CheckCircle2,
  Lock,
  Unlock,
} from 'lucide-react';
import { seedDefaultCategoriesIfEmpty } from '@/lib/seed-categories';
import { BankSyncManager } from '@/components/open-banking/bank-sync-manager';
import { BotSimulator } from '@/components/ai/bot-simulator';
import { useUserPreferences } from '@/context/user-preferences-context';

export default function ConfiguracionPage() {
  const { user, isUserLoading } = useUser();
  const auth = useAuth();
  const firestore = useFirestore();
  const { toast } = useToast();
  const { dollarLabel, dollarRate, isLoadingRate } = useUserPreferences();

  const [displayName, setDisplayName] = useState('');
  const [preferredCurrency, setPreferredCurrency] = useState('ARS');
  const [dollarType, setDollarType] = useState('blue');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  // Bóveda Oscura (+18) Sentinel Security Settings
  const [isAdultVerified, setIsAdultVerified] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('clarity_vault_adult_verified') === 'true';
    } catch {
      return false;
    }
  });

  const [isVaultLocked, setIsVaultLocked] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('clarity_vault_locked') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (user?.displayName) {
      setDisplayName(user.displayName);
    }
    if (firestore && user?.uid) {
      getDoc(doc(firestore, 'users', user.uid)).then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data?.displayName) setDisplayName(data.displayName);
          if (data?.preferredCurrency) setPreferredCurrency(data.preferredCurrency);
          if (data?.dollarType) setDollarType(data.dollarType);
          if (data?.isAdultVerified !== undefined) {
            setIsAdultVerified(Boolean(data.isAdultVerified));
          }
        }
      }).catch((e) => console.warn('Error al cargar ajustes de usuario:', e));
    }
  }, [user, firestore]);

  const handleToggleVaultLock = (newLocked: boolean) => {
    setIsVaultLocked(newLocked);
    try {
      localStorage.setItem('clarity_vault_locked', String(newLocked));
    } catch {}
    toast({
      title: newLocked ? 'Bóveda Oscura Bloqueada' : 'Bóveda Oscura Desbloqueada',
      description: newLocked
        ? 'El canal está bloqueado. Mostrará pantalla de desbloqueo rápido.'
        : 'El canal ahora es accesible directamente.',
    });
  };

  const handleVerifyAdultInConfig = async () => {
    setIsAdultVerified(true);
    setIsVaultLocked(false);
    try {
      localStorage.setItem('clarity_vault_adult_verified', 'true');
      localStorage.setItem('clarity_vault_locked', 'false');
    } catch {}
    if (user?.uid && firestore) {
      try {
        await setDoc(doc(firestore, 'users', user.uid), { isAdultVerified: true }, { merge: true });
      } catch (e) {
        console.warn('Error al guardar verificación en Firestore:', e);
      }
    }
    toast({
      title: 'Mayoría de edad confirmada (+18)',
      description: 'Verificación guardada permanentemente en tu cuenta de Clarity.',
    });
  };

  const handleSavePreferences = async () => {
    if (!firestore || !user) return;
    setIsSavingProfile(true);

    try {
      // 1. Update Firestore user preferences
      await setDoc(
        doc(firestore, 'users', user.uid),
        {
          displayName: displayName.trim(),
          preferredCurrency,
          dollarType,
          updatedAt: Date.now(),
        },
        { merge: true }
      );

      // 2. Update Auth display name if changed
      if (auth?.currentUser && displayName.trim() !== (auth.currentUser.displayName || '')) {
        await updateProfile(auth.currentUser, {
          displayName: displayName.trim(),
        });
      }

      toast({
        title: 'Preferencias guardadas',
        description: 'Tus ajustes de perfil y moneda se actualizaron correctamente.',
      });
    } catch (error) {
      console.error('Error al guardar ajustes:', error);
      toast({
        title: 'Error',
        description: 'No se pudieron guardar los cambios.',
        variant: 'destructive',
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleDownloadFullBackup = async () => {
    if (!firestore || !user) return;
    setIsExportingBackup(true);

    try {
      const collectionsToBackup = [
        'transactions',
        'expenseCategories',
        'accounts',
        'investments',
        'wishlist',
        'savingsGoals',
        'recurringTransactions',
        'notes',
        'appointments',
      ];

      const backupData: Record<string, any[]> = {};

      for (const colName of collectionsToBackup) {
        const snap = await getDocs(collection(firestore, 'users', user.uid, colName));
        backupData[colName] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }

      const fullBackupPayload = {
        app: 'Clarity',
        version: '2.0',
        exportDate: new Date().toISOString(),
        user: {
          uid: user.uid,
          email: user.email,
          displayName: displayName || user.displayName,
        },
        data: backupData,
      };

      const jsonStr = JSON.stringify(fullBackupPayload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateTag = new Date().toISOString().split('T')[0];
      link.href = url;
      link.download = `clarity_backup_completo_${dateTag}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast({
        title: 'Copia de seguridad generada',
        description: 'Se descargó el archivo JSON con toda tu información financiera.',
      });
    } catch (error) {
      console.error('Error al generar copia de seguridad:', error);
      toast({
        title: 'Error de exportación',
        description: 'No se pudo generar el archivo de respaldo.',
        variant: 'destructive',
      });
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleSeedCategories = async () => {
    if (!firestore || !user) return;
    setIsSeeding(true);
    try {
      const wasAdded = await seedDefaultCategoriesIfEmpty(firestore, user.uid);
      if (wasAdded) {
        toast({
          title: 'Categorías inicializadas',
          description: 'Se cargaron las 8 categorías esenciales de la regla 50/30/20.',
        });
      } else {
        toast({
          title: 'Categorías existentes',
          description: 'Ya cuentas con categorías en tu perfil. No fue necesario sobreescribir.',
        });
      }
    } finally {
      setIsSeeding(false);
    }
  };

  if (isUserLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-3xl font-bold font-headline">Configuración del Sistema</h1>
        <p className="text-muted-foreground mt-1">
          Personaliza tu perfil, divisa de visualización, cotizaciones y soberanía de tus datos.
        </p>
      </div>

      <div className="grid gap-6">
        {/* Perfil de Usuario y Moneda */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <User className="h-5 w-5 text-primary" />
              <CardTitle>Perfil y Preferencias Regionales</CardTitle>
            </div>
            <CardDescription>
              Configura tu nombre de cuenta y la moneda principal con la que operas tus finanzas.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="displayName">Nombre para Mostrar</Label>
                <Input
                  id="displayName"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ej: Eduardo Moyano"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Correo Electrónico</Label>
                <Input id="email" value={user?.email || ''} disabled className="bg-muted text-muted-foreground" />
              </div>
            </div>

            <Separator className="my-2" />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="currency">Moneda Principal</Label>
                <Select value={preferredCurrency} onValueChange={setPreferredCurrency}>
                  <SelectTrigger id="currency">
                    <SelectValue placeholder="Selecciona tu moneda" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ARS">Pesos Argentinos (ARS $)</SelectItem>
                    <SelectItem value="USD">Dólares Estadounidenses (USD $)</SelectItem>
                    <SelectItem value="EUR">Euros (EUR €)</SelectItem>
                    <SelectItem value="MXN">Pesos Mexicanos (MXN $)</SelectItem>
                    <SelectItem value="CLP">Pesos Chilenos (CLP $)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Moneda base para tus balances, ingresos y resúmenes.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="dollarType">Cotización Dólar Preferida</Label>
                <Select value={dollarType} onValueChange={setDollarType}>
                  <SelectTrigger id="dollarType">
                    <SelectValue placeholder="Tipo de cambio" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="blue">Dólar Blue (Informal / Mercado Libre)</SelectItem>
                    <SelectItem value="mep">Dólar MEP (Bolsa)</SelectItem>
                    <SelectItem value="ccl">Dólar CCL (Contado con Liquidación)</SelectItem>
                    <SelectItem value="oficial">Dólar Oficial (Banco Nación)</SelectItem>
                    <SelectItem value="crypto">Cripto Dólar (USDT / Tether)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Utilizada para valorizar acciones, CEDEARs y activos locales. En Inversiones, el modo <strong>Nativa (Auto)</strong> mantiene Cripto y acciones US en USD, y CEDEARs/Fondos en ARS.
                </p>
                <div className="inline-flex items-center gap-1.5 rounded-md border bg-muted/60 px-2.5 py-1 text-[11px] font-medium text-foreground">
                  <span>{dollarLabel} en vivo:</span>
                  <span>
                    {isLoadingRate ? 'Actualizando...' : `$${dollarRate.toLocaleString('es-AR')}`}
                  </span>
                </div>
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex justify-end border-t pt-4">
            <Button onClick={handleSavePreferences} disabled={isSavingProfile}>
              {isSavingProfile ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Guardando...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" /> Guardar Ajustes
                </>
              )}
            </Button>
          </CardFooter>
        </Card>

        {/* Fase 6: Open Banking y Sincronización Automática */}
        <BankSyncManager />

        {/* Fase 8: Agente Autónomo Bot (WhatsApp / Telegram) */}
        <BotSimulator />

        {/* Soberanía de Datos y Copias de Seguridad */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-primary" />
              <CardTitle>Soberanía y Copias de Seguridad</CardTitle>
            </div>
            <CardDescription>
              Tus datos te pertenecen. Descarga un archivo JSON estructurado con el 100% de tus movimientos, cuentas y notas.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-lg border bg-muted/20">
              <div>
                <p className="font-medium text-sm">Respaldo Integral en Formato JSON</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Exporta todas tus transacciones, categorías, presupuestos, inversiones y metas en un único archivo.
                </p>
              </div>
              <Button
                variant="outline"
                onClick={handleDownloadFullBackup}
                disabled={isExportingBackup}
                className="whitespace-nowrap w-full sm:w-auto"
              >
                {isExportingBackup ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Exportando...
                  </>
                ) : (
                  <>
                    <Download className="mr-2 h-4 w-4" /> Descargar Backup (JSON)
                  </>
                )}
              </Button>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-lg border bg-muted/20">
              <div>
                <p className="font-medium text-sm">Semillero de Categorías Sugeridas</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Si tu cuenta no tiene categorías, carga las 8 categorías predeterminadas de la regla 50/30/20.
                </p>
              </div>
              <Button
                variant="outline"
                onClick={handleSeedCategories}
                disabled={isSeeding}
                className="whitespace-nowrap w-full sm:w-auto"
              >
                {isSeeding ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="mr-2 h-4 w-4 text-emerald-600" />
                )}
                Cargar Categorías 50/30/20
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Sentinel // Privacidad y Bóveda Oscura (+18) */}
        <Card className="border-border">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-rose-500" />
              <CardTitle>Sentinel // Privacidad y Bóveda Oscura (+18)</CardTitle>
            </div>
            <CardDescription>
              Controla la protección y el acceso al canal de contenido para adultos de Sentinel. Tu verificación de edad se guarda permanentemente en tu cuenta de Clarity.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b">
              <div className="space-y-0.5">
                <span className="font-medium text-foreground">Verificación de Mayoría de Edad (+18)</span>
                <p className="text-xs text-muted-foreground">
                  {isAdultVerified
                    ? 'Verificado permanentemente para tu cuenta Clarity.'
                    : 'Aún no has confirmado que eres mayor de 18 años.'}
                </p>
              </div>
              <div>
                {isAdultVerified ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Verificado (+18)
                  </span>
                ) : (
                  <Button size="sm" variant="outline" onClick={handleVerifyAdultInConfig} className="text-xs">
                    Confirmar +18 ahora
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
              <div className="space-y-0.5">
                <span className="font-medium text-foreground">Estado de Protección del Canal</span>
                <p className="text-xs text-muted-foreground">
                  {isVaultLocked
                    ? '🔒 Bloqueado: Muestra pantalla de desbloqueo rápido para proteger tu privacidad.'
                    : '🔓 Desbloqueado: Acceso directo al canal en vivo.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isVaultLocked ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleToggleVaultLock(false)}
                    className="border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10 gap-1.5 text-xs"
                  >
                    <Unlock className="w-3.5 h-3.5" /> Desbloquear Bóveda
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleToggleVaultLock(true)}
                    className="border-rose-500/30 text-rose-600 hover:bg-rose-500/10 gap-1.5 text-xs"
                  >
                    <Lock className="w-3.5 h-3.5" /> Bloquear Bóveda
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Zona de Estado y Seguridad */}
        <Card className="border-border">
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-muted-foreground" />
              <CardTitle className="text-base">Información del Sistema</CardTitle>
            </div>
            <CardDescription>
              Detalles de la versión activa de Clarity y tu identificador de seguridad.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between py-1 border-b text-xs sm:text-sm">
              <span className="text-muted-foreground">Versión del Sistema:</span>
              <span className="font-mono font-medium">Clarity v2.0 (Next.js 15.5 + React 19)</span>
            </div>
            <div className="flex items-center justify-between py-1 border-b text-xs sm:text-sm">
              <span className="text-muted-foreground">ID de Usuario (UID):</span>
              <span className="font-mono text-xs">{user?.uid || 'No disponible'}</span>
            </div>
            <div className="flex items-center justify-between py-1 text-xs sm:text-sm">
              <span className="text-muted-foreground">Proveedor de Autenticación:</span>
              <span className="font-medium capitalize">{user?.providerData?.[0]?.providerId || 'Email / Password'}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

