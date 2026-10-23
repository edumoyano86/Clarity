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
import { CalendarIcon, Loader2, Sparkles, Camera } from 'lucide-react';
import { format } from 'date-fns';
import { Calendar } from '../ui/calendar';
import { cn } from '@/lib/utils';
import { es } from 'date-fns/locale';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Categoria, Transaction, Account } from '@/lib/definitions';
import { useFirestore } from '@/firebase';
import { collection, addDoc, doc, setDoc, runTransaction } from 'firebase/firestore';
import { scanReceiptWithAI } from '@/ai/flows/receipt-scanner';

const TransactionSchema = z.object({
  id: z.string().optional(),
  description: z.string().min(1, 'La descripción es requerida.'),
  amount: z.coerce.number({ invalid_type_error: 'La cantidad debe ser un número.'}).positive('La cantidad debe ser un número positivo'),
  date: z.date({ required_error: 'La fecha es requerida.'}),
  categoryId: z.string().optional(),
  accountId: z.string().optional(),
});

type FormValues = z.infer<typeof TransactionSchema>;

interface TransactionFormProps {
    categorias: Categoria[];
    accounts: Account[];
    userId: string;
    transaction?: Transaction;
    initialData?: Partial<FormValues>;
    onFormSuccess: () => void;
    activeTab: 'ingreso' | 'gasto';
}

export function TransactionForm({ categorias, accounts, userId, transaction, initialData, onFormSuccess, activeTab }: TransactionFormProps) {
    const { toast } = useToast();
    const firestore = useFirestore();
    const [isLoading, setIsLoading] = useState(false);
    const [isScanning, setIsScanning] = useState(false);
    const receiptInputRef = React.useRef<HTMLInputElement>(null);
    
    const { register, handleSubmit, formState: { errors }, control, reset, watch, setValue } = useForm<FormValues>({
        resolver: zodResolver(TransactionSchema),
    });

    const accountId = watch('accountId');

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
                        }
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
    
    useEffect(() => {
        if (transaction) {
            reset({
                id: transaction.id,
                description: transaction.description,
                amount: transaction.amount,
                categoryId: transaction.categoryId,
                date: new Date(transaction.date),
                accountId: transaction.accountId || '',
            });
        } else if (initialData) {
            reset({
                id: '',
                description: initialData.description || '',
                amount: initialData.amount,
                categoryId: initialData.categoryId || '',
                date: initialData.date ? new Date(initialData.date) : new Date(),
                accountId: '',
            });
        } else {
            reset({
                id: '',
                description: '',
                amount: undefined,
                categoryId: '',
                date: new Date(),
                accountId: '',
            });
        }
    }, [transaction, initialData, reset]);

    const onSubmit: SubmitHandler<FormValues> = async (data) => {
        setIsLoading(true);
        if (!firestore) {
            toast({ title: 'Error', description: 'Firestore no está disponible', variant: 'destructive'});
            setIsLoading(false);
            return;
        }

        try {
            const collectionRef = collection(firestore, "users", userId, "transactions");

            if (activeTab === 'ingreso' && data.accountId) {
                // Double-entry: create income, create payment, update account
                const accountRef = doc(firestore, 'users', userId, 'accounts', data.accountId);
                
                await runTransaction(firestore, async (firestoreTransaction) => {
                    const accountDoc = await firestoreTransaction.get(accountRef);
                    if (!accountDoc.exists()) {
                        throw "La cuenta seleccionada ya no existe.";
                    }
                    const currentAccountData = accountDoc.data() as Account;
                    
                    const paymentAmount = data.amount;
                    const newPaidAmount = currentAccountData.paidAmount + paymentAmount;
                    const newStatus = newPaidAmount >= currentAccountData.amount ? 'pagada' : 'pendiente';

                    // 1. Create the income transaction
                    const incomeData = {
                        type: 'ingreso' as const,
                        amount: data.amount,
                        date: data.date.getTime(),
                        description: data.description,
                    };
                    firestoreTransaction.set(doc(collectionRef), incomeData);

                    // 2. Create the payment transaction
                    const paymentTransactionData = {
                        type: 'pago' as const,
                        amount: paymentAmount,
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

                    const paymentAmount = data.amount;
                    const newPaidAmount = currentAccountData.paidAmount + paymentAmount;
                    const newStatus = newPaidAmount >= currentAccountData.amount ? 'pagada' : 'pendiente';

                    // 1. Create the payment transaction
                    const paymentTransaction = {
                        type: 'pago' as const,
                        amount: paymentAmount,
                        date: data.date.getTime(),
                        description: data.description || `Pago de ${currentAccountData.name}`,
                        accountId: data.accountId,
                    };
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
                const { id, accountId, ...txData } = data;
                
                const dataToSave: any = {
                    ...txData,
                    type: activeTab,
                    date: txData.date.getTime(),
                };

                if (activeTab === 'gasto') {
                    dataToSave.categoryId = txData.categoryId;
                } else {
                    delete dataToSave.categoryId;
                }

                if (id) {
                    await setDoc(doc(collectionRef, id), dataToSave, { merge: true });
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

            {activeTab === 'gasto' && (
                <div className="rounded-lg border border-dashed border-primary/40 bg-primary/5 p-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-primary shrink-0" />
                        <div>
                            <p className="text-xs font-semibold">¿Tienes un ticket o comprobante?</p>
                            <p className="text-[11px] text-muted-foreground">La IA completará monto, comercio y fecha automáticamente.</p>
                        </div>
                    </div>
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
                </div>
            )}

            <div>
                <Label htmlFor="description">Descripción</Label>
                <Input id="description" placeholder={activeTab === 'gasto' ? "Ej: Cena con amigos" : "Ej: Salario Mensual"} {...register('description')} />
                {errors.description && <p className="text-sm text-destructive">{errors.description.message}</p>}
            </div>
            <div>
                <Label htmlFor="amount">Cantidad</Label>
                <Input id="amount" type="number" step="0.01" placeholder="Ej: 4500.50" {...register('amount')} />
                {errors.amount && <p className="text-sm text-destructive">{errors.amount.message}</p>}
            </div>
            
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
                <div>
                    <Label htmlFor="categoryId">Categoría</Label>
                    <Controller
                        name="categoryId"
                        control={control}
                        rules={{ required: activeTab === 'gasto' && !isPayingAccount ? 'La categoría es requerida' : false }}
                        render={({ field }) => (
                            <Select onValueChange={field.onChange} value={field.value}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Selecciona una categoría" />
                                </SelectTrigger>
                                <SelectContent>
                                    {categorias.map(cat => (
                                        <SelectItem key={cat.id} value={cat.id}>
                                            {cat.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}
                    />
                    {errors.categoryId && <p className="text-sm text-destructive">{errors.categoryId.message}</p>}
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
