'use client';

import React, { useEffect, useState } from 'react';
import { useForm, SubmitHandler, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { CalendarIcon, Loader2, Sparkles, Camera, Plus, FolderPlus, Check, X, Tag } from 'lucide-react';
import { format } from 'date-fns';
import { Calendar } from '../ui/calendar';
import { cn } from '@/lib/utils';
import { es } from 'date-fns/locale';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Categoria, Transaction, Account, CategoryClassification, NativeCurrency } from '@/lib/definitions';
import { useUserPreferences } from '@/context/user-preferences-context';
import { buildMerchantLearningIndex, suggestCategoryAndWallet, type AutoCategorizationSuggestion } from '@/lib/auto-categorizer';
import {
  NATIVE_CURRENCIES,
  NATIVE_CURRENCY_LABELS,
  convertNativeToArs,
  encodeTransactionFxNotes,
  formatNativeMoney,
  getExchangeRateToArs,
  parseTransactionFxMeta,
} from '@/lib/multi-currency';
import { useFirestore } from '@/firebase';
import { collection, addDoc, doc, setDoc, runTransaction } from 'firebase/firestore';
import { scanReceiptWithAI } from '@/ai/flows/receipt-scanner';
import { availableIcons } from '@/lib/icons';
import { Icon } from '../icons';
import { VoiceExpenseButton } from './voice-expense-button';
import type { VoiceParsedTransaction } from '@/app/api/transacciones/voice-parse/route';

const TransactionSchema = z.object({
  id: z.string().optional(),
  description: z.string().min(1, 'La descripción es requerida.'),
  amount: z.coerce.number({ invalid_type_error: 'La cantidad debe ser un número.'}).positive('La cantidad debe ser un número positivo'),
  currency: z.enum(['ARS', 'USD', 'EUR', 'USDT']).default('ARS'),
  exchangeRate: z.coerce.number().positive('El tipo de cambio debe ser mayor a 0.').optional(),
  date: z.date({ required_error: 'La fecha es requerida.'}),
  categoryId: z.string().optional(),
  accountId: z.string().optional(),
});

type FormValues = z.infer<typeof TransactionSchema>;

interface TransactionFormProps {
    categorias: Categoria[];
    accounts: Account[];
    transactions?: Transaction[];
    userId: string;
    transaction?: Transaction;
    initialData?: Partial<FormValues> & { suggestedCategoryName?: string };
    onFormSuccess: () => void;
    activeTab: 'ingreso' | 'gasto';
}

export function TransactionForm({ categorias, accounts, transactions = [], userId, transaction, initialData, onFormSuccess, activeTab }: TransactionFormProps) {
    const { toast } = useToast();
    const firestore = useFirestore();
    const { dollarRate } = useUserPreferences();
    const [isLoading, setIsLoading] = useState(false);
    const [isScanning, setIsScanning] = useState(false);
    const receiptInputRef = React.useRef<HTMLInputElement>(null);

    // Estados para creación rápida de categoría dentro del formulario
    const [isCreatingCategory, setIsCreatingCategory] = useState(false);
    const [newCategoryName, setNewCategoryName] = useState('');
    const [newCategoryIcon, setNewCategoryIcon] = useState('ShoppingBag');
    const [newCategoryClassification, setNewCategoryClassification] = useState<CategoryClassification>('necesidad');
    const [newCategoryBudget, setNewCategoryBudget] = useState('');
    const [isSavingCategory, setIsSavingCategory] = useState(false);
    const [recentlyCreatedCategory, setRecentlyCreatedCategory] = useState<Categoria | null>(null);

    const displayCategories = React.useMemo(() => {
        if (!recentlyCreatedCategory) return categorias;
        if (categorias.some(c => c.id === recentlyCreatedCategory.id)) return categorias;
        return [...categorias, recentlyCreatedCategory];
    }, [categorias, recentlyCreatedCategory]);

    const handleQuickCreateCategory = async () => {
        if (!firestore || !userId) {
            toast({ title: 'Error', description: 'Servicio de base de datos no disponible', variant: 'destructive' });
            return;
        }
        if (!newCategoryName.trim()) {
            toast({ title: 'Atención', description: 'Por favor ingresa un nombre para la categoría.', variant: 'destructive' });
            return;
        }

        setIsSavingCategory(true);
        try {
            const collectionRef = collection(firestore, 'users', userId, 'expenseCategories');
            const budgetNum = parseFloat(newCategoryBudget);
            const categoryData = {
                name: newCategoryName.trim(),
                icono: newCategoryIcon || 'ShoppingBag',
                classification: newCategoryClassification || 'necesidad',
                budget: !isNaN(budgetNum) && budgetNum > 0 ? budgetNum : 0,
            };

            const docRef = await addDoc(collectionRef, categoryData);
            const createdCat: Categoria = {
                id: docRef.id,
                ...categoryData,
            };

            setRecentlyCreatedCategory(createdCat);
            setValue('categoryId', docRef.id, { shouldValidate: true });

            toast({
                title: 'Categoría creada',
                description: `Se creó "${createdCat.name}" y se asignó a este gasto.`,
            });

            setNewCategoryName('');
            setNewCategoryBudget('');
            setIsCreatingCategory(false);
        } catch (error: any) {
            console.error('Error al crear categoría rápida:', error);
            toast({
                title: 'Error al crear categoría',
                description: error?.message || 'No se pudo guardar la categoría.',
                variant: 'destructive',
            });
        } finally {
            setIsSavingCategory(false);
        }
    };
    
    const { register, handleSubmit, formState: { errors }, control, reset, watch, setValue } = useForm<FormValues>({
        resolver: zodResolver(TransactionSchema),
    });

    const accountId = watch('accountId');
    const selectedCurrency = watch('currency') || 'ARS';
    const watchedAmount = watch('amount');
    const watchedRate = watch('exchangeRate');
    const watchedDescription = watch('description') || '';
    const watchedCategoryId = watch('categoryId') || '';

    const merchantIndex = React.useMemo(
        () => buildMerchantLearningIndex(transactions),
        [transactions]
    );

    const categorySuggestion: AutoCategorizationSuggestion | null = React.useMemo(() => {
        if (activeTab !== 'gasto' || transaction || watchedDescription.trim().length < 3) return null;
        return suggestCategoryAndWallet(watchedDescription, merchantIndex, displayCategories);
    }, [activeTab, transaction, watchedDescription, merchantIndex, displayCategories]);

    const handleReceiptFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setIsScanning(true);
        try {
            const reader = new FileReader();
            reader.onload = async (e) => {
                const base64 = e.target?.result as string;
                if (!base64) return;

                try {
                    const result = await scanReceiptWithAI({ imageBase64: base64 });

                    if (result.amount > 0) {
                        setValue('amount', result.amount);
                    }
                    if (result.merchantName) {
                        const desc = result.summary ? `${result.merchantName} - ${result.summary}` : result.merchantName;
                        setValue('description', desc);
                    }
                    if (result.date) {
                        const parsedDate = new Date(result.date);
                        if (!isNaN(parsedDate.getTime())) {
                            setValue('date', parsedDate);
                        }
                    }

                    // Attempt matching category
                    if (result.suggestedCategory && categorias.length > 0) {
                        const searchCat = result.suggestedCategory.toLowerCase();
                        const matched = categorias.find(c => 
                            c.name.toLowerCase().includes(searchCat) || searchCat.includes(c.name.toLowerCase())
                        );
                        if (matched) {
                            setValue('categoryId', matched.id);
                        } else {
                            // Si la categoría sugerida no existe, la pre-cargamos en el creador rápido
                            setNewCategoryName(result.suggestedCategory);
                            setIsCreatingCategory(true);
                        }
                    } else if (result.suggestedCategory) {
                        setNewCategoryName(result.suggestedCategory);
                        setIsCreatingCategory(true);
                    }

                    toast({
                        title: 'Ticket analizado con éxito',
                        description: `Detectado: ${result.merchantName} · Monto: $${result.amount}`,
                    });
                } catch (err: any) {
                    console.error('Error al procesar ticket con IA:', err);
                    toast({
                        title: 'Error al escanear',
                        description: err?.message || 'No se pudieron extraer los datos del ticket. Intenta con una imagen más clara.',
                        variant: 'destructive',
                    });
                } finally {
                    setIsScanning(false);
                }
            };
            reader.readAsDataURL(file);
        } catch (e) {
            setIsScanning(false);
        } finally {
            if (receiptInputRef.current) receiptInputRef.current.value = '';
        }
    };

    const handleVoiceParsed = (parsed: VoiceParsedTransaction) => {
        if (parsed.amount && parsed.amount > 0) {
            setValue('amount', parsed.amount);
        }
        if (parsed.description) {
            setValue('description', parsed.description);
        }
        if (parsed.currency) {
            setValue('currency', parsed.currency);
            setValue('exchangeRate', getExchangeRateToArs(parsed.currency, dollarRate));
        }
        if (parsed.dateIso) {
            const parsedDate = new Date(`${parsed.dateIso}T12:00:00`);
            if (!isNaN(parsedDate.getTime())) {
                setValue('date', parsedDate);
            }
        }
        if (activeTab === 'gasto' && parsed.suggestedCategoryName) {
            const target = parsed.suggestedCategoryName.toLowerCase();
            const matched = displayCategories.find(
                (c) => c.name.toLowerCase().includes(target) || target.includes(c.name.toLowerCase())
            );
            if (matched) {
                setValue('categoryId', matched.id);
            } else {
                setNewCategoryName(parsed.suggestedCategoryName);
                setIsCreatingCategory(true);
            }
        }
    };
    
    useEffect(() => {
        if (transaction) {
            const fx = parseTransactionFxMeta(transaction);
            reset({
                id: transaction.id,
                description: transaction.description,
                amount: fx.isForeign ? fx.originalAmount : transaction.amount,
                currency: fx.currency,
                exchangeRate: fx.isForeign ? fx.exchangeRate : getExchangeRateToArs(fx.currency, dollarRate),
                categoryId: transaction.categoryId,
                date: new Date(transaction.date),
                accountId: transaction.accountId || '',
            });
        } else if (initialData) {
            reset({
                id: '',
                description: initialData.description || '',
                amount: initialData.amount,
                currency: initialData.currency || 'ARS',
                exchangeRate: initialData.exchangeRate || getExchangeRateToArs(initialData.currency || 'ARS', dollarRate),
                categoryId: initialData.categoryId || '',
                date: initialData.date ? new Date(initialData.date) : new Date(),
                accountId: '',
            });
            if (initialData.suggestedCategoryName && !initialData.categoryId) {
                setNewCategoryName(initialData.suggestedCategoryName);
                setIsCreatingCategory(true);
            }
        } else {
            reset({
                id: '',
                description: '',
                amount: undefined,
                currency: 'ARS',
                exchangeRate: 1,
                categoryId: '',
                date: new Date(),
                accountId: '',
            });
        }
    }, [transaction, initialData, reset, dollarRate]);

    const onSubmit: SubmitHandler<FormValues> = async (data) => {
        setIsLoading(true);
        if (!firestore) {
            toast({ title: 'Error', description: 'Firestore no está disponible', variant: 'destructive'});
            setIsLoading(false);
            return;
        }

        try {
            const collectionRef = collection(firestore, "users", userId, "transactions");
            const txCurrency: NativeCurrency = data.currency || 'ARS';
            const effectiveRate =
                txCurrency === 'ARS'
                    ? 1
                    : (Number(data.exchangeRate) > 0
                        ? Number(data.exchangeRate)
                        : getExchangeRateToArs(txCurrency, dollarRate));
            const amountInArs = convertNativeToArs(data.amount, txCurrency, effectiveRate);
            const existingCleanNotes = transaction ? parseTransactionFxMeta(transaction).cleanNotes : '';
            const fxNotes = encodeTransactionFxNotes(data.amount, txCurrency, effectiveRate, existingCleanNotes);

            if (activeTab === 'ingreso' && data.accountId) {
                // Double-entry: create income, create payment, update account
                const accountRef = doc(firestore, 'users', userId, 'accounts', data.accountId);
                
                await runTransaction(firestore, async (firestoreTransaction) => {
                    const accountDoc = await firestoreTransaction.get(accountRef);
                    if (!accountDoc.exists()) {
                        throw "La cuenta seleccionada ya no existe.";
                    }
                    const currentAccountData = accountDoc.data() as Account;
                    
                    const paymentAmount = amountInArs;
                    const newPaidAmount = currentAccountData.paidAmount + paymentAmount;
                    const newStatus = newPaidAmount >= currentAccountData.amount ? 'pagada' : 'pendiente';

                    // 1. Create the income transaction
                    const incomeData: Record<string, unknown> = {
                        type: 'ingreso' as const,
                        amount: amountInArs,
                        currency: txCurrency,
                        date: data.date.getTime(),
                        description: data.description,
                    };
                    if (fxNotes) incomeData.notes = fxNotes;
                    firestoreTransaction.set(doc(collectionRef), incomeData);

                    // 2. Create the payment transaction
                    const paymentTransactionData = {
                        type: 'pago' as const,
                        amount: paymentAmount,
                        currency: 'ARS',
                        date: data.date.getTime(),
                        description: `Pago de ${currentAccountData.name}`,
                        accountId: data.accountId,
                    };
                    firestoreTransaction.set(doc(collectionRef), paymentTransactionData);
                    
                    // 3. Update the account
                    firestoreTransaction.update(accountRef, { paidAmount: newPaidAmount, status: newStatus });
                });

                toast({
                    title: 'Éxito',
                    description: 'Ingreso y pago registrados. Cuenta actualizada.',
                });
            } else if (activeTab === 'gasto' && data.accountId) {
                // This is a payment from the expense tab
                const accountRef = doc(firestore, 'users', userId, 'accounts', data.accountId);
                
                await runTransaction(firestore, async (firestoreTransaction) => {
                    const accountDoc = await firestoreTransaction.get(accountRef);
                    if (!accountDoc.exists()) {
                        throw "La cuenta a pagar no existe.";
                    }
                    const currentAccountData = accountDoc.data() as Account;

                    const paymentAmount = amountInArs;
                    const newPaidAmount = currentAccountData.paidAmount + paymentAmount;
                    const newStatus = newPaidAmount >= currentAccountData.amount ? 'pagada' : 'pendiente';

                    // 1. Create the payment transaction
                    const paymentTransaction: Record<string, unknown> = {
                        type: 'pago' as const,
                        amount: paymentAmount,
                        currency: txCurrency,
                        date: data.date.getTime(),
                        description: data.description || `Pago de ${currentAccountData.name}`,
                        accountId: data.accountId,
                    };
                    if (fxNotes) paymentTransaction.notes = fxNotes;
                    firestoreTransaction.set(doc(collectionRef), paymentTransaction);

                    // 2. Update the account
                    firestoreTransaction.update(accountRef, { paidAmount: newPaidAmount, status: newStatus });
                });
                
                toast({
                    title: 'Éxito',
                    description: 'Pago registrado y cuenta actualizada.',
                });

            } else {
                 // Regular income, expense, or edit transaction
                const dataToSave: Record<string, unknown> = {
                    description: data.description,
                    amount: amountInArs,
                    currency: txCurrency,
                    type: activeTab,
                    date: data.date.getTime(),
                };
                if (fxNotes) {
                    dataToSave.notes = fxNotes;
                }

                if (activeTab === 'gasto' && data.categoryId) {
                    dataToSave.categoryId = data.categoryId;
                }

                if (data.id) {
                    await setDoc(doc(collectionRef, data.id), dataToSave, { merge: true });
                } else {
                    await addDoc(collectionRef, dataToSave);
                }
                toast({
                    title: 'Éxito',
                    description: 'Transacción guardada exitosamente.',
                });
            }
            onFormSuccess();

        } catch (error) {
            console.error("Error saving:", error);
            const errorMessage = typeof error === 'string' ? error : (error as Error).message || 'No se pudo guardar.';
            toast({
                title: 'Error',
                description: errorMessage,
                variant: 'destructive',
            });
        } finally {
            setIsLoading(false);
        }
    };
    
    const pendingAccounts = accounts.filter(acc => acc.status === 'pendiente');
    const isPayingAccount = !!accountId;

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-4">
            <input type="hidden" {...register('id')} />

            <div className="rounded-lg border border-dashed border-primary/40 bg-primary/5 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary shrink-0" />
                    <div>
                        <p className="text-xs font-semibold">
                            {activeTab === 'gasto' ? 'Carga rápida por Ticket o Voz' : 'Dictado rápido por Voz'}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                            {activeTab === 'gasto'
                                ? 'Escanea una factura o dicta "Gasté 15 mil en súper".'
                                : 'Dicta "Cobré 250 mil de honorarios" para autocompletar.'}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <VoiceExpenseButton
                        categories={displayCategories.map((c) => c.name)}
                        activeTab={activeTab}
                        onParsed={handleVoiceParsed}
                    />
                    {activeTab === 'gasto' && (
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isScanning}
                                onClick={() => receiptInputRef.current?.click()}
                                className="text-xs h-8 shrink-0 bg-background"
                            >
                                {isScanning ? (
                                    <>
                                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                        Leyendo...
                                    </>
                                ) : (
                                    <>
                                        <Camera className="mr-1.5 h-3.5 w-3.5" />
                                        Escanear (IA)
                                    </>
                                )}
                            </Button>
                            <input
                                type="file"
                                ref={receiptInputRef}
                                onChange={handleReceiptFileChange}
                                accept="image/*"
                                className="hidden"
                            />
                        </>
                    )}
                </div>
            </div>

            <div>
                <Label htmlFor="description">Descripción</Label>
                <Input id="description" placeholder={activeTab === 'gasto' ? "Ej: Cena con amigos" : "Ej: Salario Mensual"} {...register('description')} />
                {errors.description && <p className="text-sm text-destructive">{errors.description.message}</p>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                    <Label htmlFor="amount">Cantidad ({selectedCurrency})</Label>
                    <Input id="amount" type="number" step="0.01" placeholder="Ej: 4500.50" {...register('amount')} />
                    {errors.amount && <p className="text-sm text-destructive">{errors.amount.message}</p>}
                </div>
                <div>
                    <Label htmlFor="currency">Moneda</Label>
                    <Controller
                        name="currency"
                        control={control}
                        render={({ field }) => (
                            <Select
                                value={field.value || 'ARS'}
                                onValueChange={(val) => {
                                    const nextCur = val as NativeCurrency;
                                    field.onChange(nextCur);
                                    setValue('exchangeRate', getExchangeRateToArs(nextCur, dollarRate));
                                }}
                            >
                                <SelectTrigger id="currency">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {NATIVE_CURRENCIES.map((cur) => (
                                        <SelectItem key={cur} value={cur}>
                                            {NATIVE_CURRENCY_LABELS[cur]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}
                    />
                </div>
            </div>

            {selectedCurrency !== 'ARS' && (
                <div className="rounded-lg border bg-muted/40 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="exchangeRate" className="text-xs">
                            Cotización de referencia ({selectedCurrency} → ARS)
                        </Label>
                        <span className="text-xs font-semibold text-primary">
                            ≈ {formatNativeMoney(
                                convertNativeToArs(Number(watchedAmount) || 0, selectedCurrency, Number(watchedRate) || getExchangeRateToArs(selectedCurrency, dollarRate)),
                                'ARS'
                            )}
                        </span>
                    </div>
                    <Input
                        id="exchangeRate"
                        type="number"
                        step="0.01"
                        {...register('exchangeRate')}
                        className="h-8 text-xs bg-background"
                    />
                    {errors.exchangeRate && <p className="text-xs text-destructive">{errors.exchangeRate.message}</p>}
                </div>
            )}
            
            {(activeTab === 'ingreso' || activeTab === 'gasto') && pendingAccounts.length > 0 && (
                <div>
                    <Label htmlFor="accountId">Asignar a Cuenta por Pagar (Opcional)</Label>
                    <Controller
                        name="accountId"
                        control={control}
                        render={({ field }) => (
                            <Select onValueChange={(value) => field.onChange(value === 'none' ? '' : value)} value={field.value || 'none'}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Selecciona una cuenta para pagar..." />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">No asignar</SelectItem>
                                    {pendingAccounts.map(acc => (
                                        <SelectItem key={acc.id} value={acc.id}>
                                            {acc.name} (Saldo: ${acc.amount - acc.paidAmount})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}
                    />
                </div>
            )}

            {activeTab === 'gasto' && !isPayingAccount && (
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <Label htmlFor="categoryId">Categoría</Label>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setIsCreatingCategory(!isCreatingCategory)}
                            className="h-6 text-xs text-primary hover:text-primary px-1.5 gap-1 font-medium"
                        >
                            {isCreatingCategory ? (
                                <>
                                    <X className="h-3 w-3" />
                                    <span>Cerrar creador</span>
                                </>
                            ) : (
                                <>
                                    <Plus className="h-3 w-3" />
                                    <span>Nueva Categoría</span>
                                </>
                            )}
                        </Button>
                    </div>

                    {/* Si no hay categorías creadas aún, aviso amistoso */}
                    {displayCategories.length === 0 && !isCreatingCategory && (
                        <div className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/5 p-3 flex items-center justify-between gap-2 text-xs">
                            <span className="text-muted-foreground">
                                No tienes categorías de gastos creadas aún.
                            </span>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setIsCreatingCategory(true)}
                                className="h-7 text-xs gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300"
                            >
                                <Plus className="h-3 w-3" />
                                Crear Primera Categoría
                            </Button>
                        </div>
                    )}

                    {/* Selector de categoría desplegable */}
                    <Controller
                        name="categoryId"
                        control={control}
                        rules={{ required: activeTab === 'gasto' && !isPayingAccount ? 'La categoría es requerida' : false }}
                        render={({ field }) => (
                            <Select
                                onValueChange={(val) => {
                                    if (val === '__create_new__') {
                                        setIsCreatingCategory(true);
                                    } else {
                                        field.onChange(val);
                                    }
                                }}
                                value={field.value}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="Selecciona una categoría" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem
                                        value="__create_new__"
                                        className="text-primary font-medium focus:text-primary focus:bg-primary/10 border-b mb-1 pb-2"
                                    >
                                        <div className="flex items-center gap-2">
                                            <FolderPlus className="h-4 w-4 text-primary" />
                                            <span>+ Crear nueva categoría aquí...</span>
                                        </div>
                                    </SelectItem>
                                    {displayCategories.map(cat => (
                                        <SelectItem key={cat.id} value={cat.id}>
                                            <div className="flex items-center gap-2">
                                                {cat.icono && <Icon name={cat.icono} className="h-3.5 w-3.5 text-muted-foreground" />}
                                                <span>{cat.name}</span>
                                            </div>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}
                    />
                    {errors.categoryId && <p className="text-sm text-destructive">{errors.categoryId.message}</p>}

                    {categorySuggestion && categorySuggestion.categoryId !== watchedCategoryId && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3 py-1.5 text-xs">
                            <span className="text-muted-foreground">
                                Sugerencia ({categorySuggestion.source === 'history' ? 'historial' : 'comercio'}):{' '}
                                <strong className="text-foreground">{categorySuggestion.categoryName}</strong>
                            </span>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="h-6 text-[11px]"
                                onClick={() => setValue('categoryId', categorySuggestion.categoryId, { shouldValidate: true })}
                            >
                                Aplicar
                            </Button>
                        </div>
                    )}

                    {/* Formulario Inline para Crear Categoría en el momento sin salir del modal */}
                    {isCreatingCategory && (
                        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-3 animate-in fade-in slide-in-from-top-1">
                            <div className="flex items-center justify-between pb-1 border-b border-primary/20">
                                <span className="text-xs font-semibold flex items-center gap-1.5 text-primary">
                                    <FolderPlus className="h-4 w-4" />
                                    Crear Categoría en el momento
                                </span>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-5 w-5 p-0 text-muted-foreground hover:text-foreground"
                                    onClick={() => setIsCreatingCategory(false)}
                                >
                                    <X className="h-3.5 w-3.5" />
                                </Button>
                            </div>

                            <div className="space-y-2">
                                <div>
                                    <Label htmlFor="quick-cat-name" className="text-xs font-medium">Nombre de la Categoría</Label>
                                    <Input
                                        id="quick-cat-name"
                                        placeholder="Ej: Combustible, Mascotas, Farmacia"
                                        value={newCategoryName}
                                        onChange={(e) => setNewCategoryName(e.target.value)}
                                        className="h-8 text-xs bg-background mt-1"
                                        autoFocus
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <Label htmlFor="quick-cat-icon" className="text-xs font-medium">Icono</Label>
                                        <Select value={newCategoryIcon} onValueChange={setNewCategoryIcon}>
                                            <SelectTrigger id="quick-cat-icon" className="h-8 text-xs bg-background mt-1">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="max-h-56">
                                                {availableIcons.map((iconInfo) => (
                                                    <SelectItem key={iconInfo.name} value={iconInfo.name} className="text-xs">
                                                        <div className="flex items-center gap-2">
                                                            <Icon name={iconInfo.name} className="h-3.5 w-3.5" />
                                                            <span>{iconInfo.label}</span>
                                                        </div>
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div>
                                        <Label htmlFor="quick-cat-class" className="text-xs font-medium">Regla 50/30/20</Label>
                                        <Select
                                            value={newCategoryClassification}
                                            onValueChange={(val: any) => setNewCategoryClassification(val)}
                                        >
                                            <SelectTrigger id="quick-cat-class" className="h-8 text-xs bg-background mt-1">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="necesidad" className="text-xs">
                                                    🟢 50% Necesidad
                                                </SelectItem>
                                                <SelectItem value="deseo" className="text-xs">
                                                    🟡 30% Deseo
                                                </SelectItem>
                                                <SelectItem value="ahorro" className="text-xs">
                                                    🔵 20% Ahorro
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div>
                                    <Label htmlFor="quick-cat-budget" className="text-xs font-medium">Presupuesto Mensual Límite (Opcional)</Label>
                                    <Input
                                        id="quick-cat-budget"
                                        type="number"
                                        placeholder="Ej: 50000"
                                        value={newCategoryBudget}
                                        onChange={(e) => setNewCategoryBudget(e.target.value)}
                                        className="h-8 text-xs bg-background mt-1"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-1 border-t border-primary/20">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 text-xs"
                                    onClick={() => setIsCreatingCategory(false)}
                                >
                                    Cancelar
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-7 text-xs gap-1.5"
                                    disabled={isSavingCategory || !newCategoryName.trim()}
                                    onClick={handleQuickCreateCategory}
                                >
                                    {isSavingCategory ? (
                                        <>
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            Guardando...
                                        </>
                                    ) : (
                                        <>
                                            <Check className="h-3.5 w-3.5" />
                                            Crear y Asignar
                                        </>
                                    )}
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            )}
            
            <div>
                <Label htmlFor="date">Fecha</Label>
                <Controller
                    name="date"
                    control={control}
                    render={({ field }) => (
                        <Popover modal={true}>
                            <PopoverTrigger asChild>
                            <Button
                                variant={"outline"}
                                className={cn(
                                "w-full justify-start text-left font-normal",
                                !field.value && "text-muted-foreground"
                                )}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {field.value ? format(field.value, "PPP", { locale: es }) : <span>Selecciona una fecha</span>}
                            </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                                <Calendar
                                    mode="single"
                                    selected={field.value}
                                    onSelect={field.onChange}
                                    initialFocus
                                    locale={es}
                                    />
                            </PopoverContent>
                        </Popover>
                    )}
                />
                {errors.date && <p className="text-sm text-destructive">{errors.date.message}</p>}
            </div>

            <Button type="submit" disabled={isLoading} className="w-full">
                {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Guardando...</> : 
                `Guardar ${activeTab === 'ingreso' && accountId ? 'Ingreso y Pago' : (activeTab === 'gasto' && accountId ? 'Pago' : (activeTab === 'gasto' ? 'Gasto' : 'Ingreso'))}`
                }
            </Button>
        </form>
    );
}
