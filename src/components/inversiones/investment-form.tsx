'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useForm, SubmitHandler, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { CalendarIcon, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { Calendar } from '../ui/calendar';
import { cn } from '@/lib/utils';
import { es } from 'date-fns/locale';
import { useFirestore } from '@/firebase';
import { collection, doc, runTransaction, DocumentReference } from 'firebase/firestore';
import { Investment } from '@/lib/definitions';
import { isFixedIncomeAsset } from '@/lib/investments-pro';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group';
import { AssetSearchCombobox, type AssetSearchResult, type CryptoSearchResult, type StockSearchResult } from './asset-search-combobox';


const InvestmentSchema = z.object({
    id: z.string().optional(),
    assetType: z.enum(['crypto', 'stock', 'fund', 'plazo_fijo', 'billetera_remunerada'], { required_error: 'Debes seleccionar un tipo de activo.' }),
    symbol: z.string().optional(),
    name: z.string().min(1, 'El nombre del activo es requerido'),
    amount: z.coerce.number().positive('La cantidad o valor debe ser un número positivo.'),
    purchaseDate: z.date({ required_error: 'La fecha de compra es requerida.' }),
    coinGeckoId: z.string().optional(),
    ratio: z.coerce.number().positive('El ratio debe ser un número positivo.').optional(),
    purchasePrice: z.coerce.number().positive('El precio de compra debe ser un número positivo.').optional().nullable(),
    tna: z.coerce.number().min(0, 'La TNA no puede ser negativa.').max(1000, 'TNA fuera de rango.').optional().nullable(),
    maturityDate: z.date().optional().nullable(),
    targetPrice: z.coerce.number().positive('El precio objetivo debe ser mayor a 0.').optional().nullable(),
    alertDirection: z.enum(['above', 'below']).optional(),
}).superRefine((data, ctx) => {
    if (!isFixedIncomeAsset(data.assetType)) {
        if (!data.id) {
             ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['id'],
                message: 'Debes buscar y seleccionar un activo de la lista.',
            });
        }
        if (data.assetType === 'crypto' && (!data.coinGeckoId || data.coinGeckoId.length === 0)) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['id'],
                message: 'Para criptomonedas, el ID de CoinGecko es requerido.',
            });
        }
    }
});


type FormValues = z.infer<typeof InvestmentSchema>;

interface InvestmentFormProps {
    userId: string;
    investment?: Investment;
    onFormSuccess: () => void;
}

export function InvestmentForm({ userId, investment, onFormSuccess }: InvestmentFormProps) {
    const { toast } = useToast();
    const firestore = useFirestore();
    const [isLoading, setIsLoading] = useState(false);
    const [selectedAsset, setSelectedAsset] = useState<AssetSearchResult | null>(null);

    const { register, handleSubmit, formState: { errors }, control, reset, watch, setValue, trigger } = useForm<FormValues>({
        resolver: zodResolver(InvestmentSchema),
        defaultValues: {
            assetType: investment?.assetType || 'crypto',
        }
    });

    const assetType = watch('assetType');

    useEffect(() => {
        if (investment) {
            const initialAsset: AssetSearchResult = { 
                symbol: investment.symbol || '', 
                name: investment.name, 
                id: investment.assetType === 'crypto' ? (investment.coinGeckoId || '') : (investment.symbol || '')
            };
            reset({
                id: investment.id,
                assetType: investment.assetType,
                symbol: investment.symbol,
                name: investment.name,
                amount: investment.amount,
                purchaseDate: new Date(investment.purchaseDate),
                coinGeckoId: investment.coinGeckoId,
                ratio: investment.ratio || 1,
                purchasePrice: investment.purchasePrice || null,
                tna: investment.tna ?? null,
                maturityDate: investment.maturityDate ? new Date(investment.maturityDate) : null,
                targetPrice: investment.targetPrice ?? null,
                alertDirection: investment.alertDirection || 'above',
            });
            setSelectedAsset(initialAsset);
        } else {
             reset({
                id: '',
                assetType: 'crypto',
                symbol: '',
                name: '',
                amount: undefined,
                purchaseDate: new Date(),
                coinGeckoId: '',
                ratio: 1,
                purchasePrice: null,
                tna: null,
                maturityDate: null,
                targetPrice: null,
                alertDirection: 'above',
            });
            setSelectedAsset(null);
        }
    }, [investment, reset]);

    const handleSelectAsset = useCallback((asset: AssetSearchResult | null) => {
        setSelectedAsset(asset);
        if (asset) {
            setValue('name', asset.name);
            setValue('symbol', asset.symbol.toUpperCase());
            
            if (assetType === 'crypto') {
                const cryptoAsset = asset as CryptoSearchResult;
                setValue('id', cryptoAsset.id);
                setValue('coinGeckoId', cryptoAsset.id);
            } else { 
                const stockAsset = asset as StockSearchResult;
                setValue('id', stockAsset.symbol.toUpperCase());
                setValue('coinGeckoId', '');
            }
        } else {
            setValue('id', '');
            setValue('symbol', '');
            setValue('name', '');
            setValue('coinGeckoId', '');
        }
        trigger(['id', 'coinGeckoId']);
    }, [assetType, setValue, trigger]);

    const isFixedIncome = isFixedIncomeAsset(assetType);

    useEffect(() => {
        if (!investment && (assetType === 'crypto' || assetType === 'stock')) {
            handleSelectAsset(null);
        }
    }, [assetType, investment, handleSelectAsset]);


    const onSubmit: SubmitHandler<FormValues> = async (data) => {
        setIsLoading(true);
        try {
            const collectionRef = collection(firestore, 'users', userId, 'investments');
            const fixed = isFixedIncomeAsset(data.assetType);
            
            let newDocId: string;
            if (fixed) {
                const slug = data.name.toLowerCase().replace(/[^a-z0-9]/g, '-');
                newDocId = investment?.id || `${data.assetType}_${slug}_${Date.now().toString(36).slice(-4)}`;
            } else if (data.assetType === 'crypto') {
                if (!data.coinGeckoId) throw new Error("El ID de CoinGecko es requerido para criptomonedas.");
                newDocId = data.coinGeckoId;
            } else {
                newDocId = (data.symbol || '').toUpperCase();
            }

            const dataToSave: Record<string, unknown> = {
                assetType: data.assetType,
                name: data.name,
                amount: Number(data.amount),
                id: newDocId,
                purchaseDate: data.purchaseDate.getTime(),
                symbol: fixed ? '' : (data.symbol || ''),
                ratio: data.ratio ? Number(data.ratio) : 1,
                purchasePrice: fixed ? null : (data.purchasePrice ? Number(data.purchasePrice) : null),
                tna: fixed && data.tna !== null && data.tna !== undefined && !Number.isNaN(Number(data.tna))
                    ? Number(data.tna)
                    : null,
                maturityDate: data.assetType === 'plazo_fijo' && data.maturityDate
                    ? data.maturityDate.getTime()
                    : null,
                targetPrice: !fixed && data.targetPrice ? Number(data.targetPrice) : null,
                alertDirection: !fixed && data.targetPrice ? (data.alertDirection || 'above') : 'above',
            };
            if (!fixed && data.coinGeckoId) {
                dataToSave.coinGeckoId = data.coinGeckoId;
            }

            await runTransaction(firestore, async (transaction) => {
                const newDocRef = doc(collectionRef, newDocId);
                let oldDocRef: DocumentReference | undefined;
                
                if (investment && investment.id !== newDocId) {
                    oldDocRef = doc(collectionRef, investment.id);
                }

                const newDocSnap = await transaction.get(newDocRef);
                
                if (oldDocRef) {
                    transaction.delete(oldDocRef);
                }

                if (newDocSnap.exists() && (!investment || investment.id !== newDocId)) { 
                    const existingData = newDocSnap.data() as Investment;
                    const newAmount = existingData.amount + data.amount;
                    
                    const weightedPurchaseDate = Math.round(
                        (existingData.purchaseDate * existingData.amount + data.purchaseDate.getTime() * data.amount) / newAmount
                    );

                    let weightedPrice = existingData.purchasePrice || null;
                    const incomingPrice = data.purchasePrice ? Number(data.purchasePrice) : null;
                    if (incomingPrice && existingData.purchasePrice) {
                        weightedPrice = Math.round(
                            ((existingData.purchasePrice * existingData.amount + incomingPrice * data.amount) / newAmount) * 100
                        ) / 100;
                    } else if (incomingPrice) {
                        weightedPrice = incomingPrice;
                    }

                    transaction.update(newDocRef, { 
                        amount: newAmount, 
                        purchaseDate: weightedPurchaseDate,
                        ratio: data.ratio ? Number(data.ratio) : (existingData.ratio || 1),
                        purchasePrice: weightedPrice,
                        ...(data.targetPrice ? { targetPrice: Number(data.targetPrice), alertDirection: data.alertDirection || 'above' } : {}),
                    });

                } else { 
                    transaction.set(newDocRef, dataToSave, { merge: true });
                }
            });

            toast({ title: 'Éxito', description: 'Inversión guardada exitosamente.'});
            onFormSuccess();
        } catch (error) {
             console.error("Error saving investment:", error);
            toast({ title: 'Error', description: (error as Error).message || 'No se pudo guardar la inversión.', variant: 'destructive' });
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            
            <Controller
                name="assetType"
                control={control}
                render={({ field }) => (
                    <RadioGroup 
                        onValueChange={field.onChange} 
                        value={field.value} 
                        className="grid grid-cols-2 sm:grid-cols-3 gap-2"
                        disabled={!!investment}
                    >
                        <div>
                            <RadioGroupItem value="crypto" id="crypto" className="peer sr-only" />
                            <Label htmlFor="crypto" className="flex flex-col items-center justify-center rounded-md border-2 border-muted bg-popover p-2.5 text-xs text-center hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-70">Criptomoneda</Label>
                        </div>
                        <div>
                            <RadioGroupItem value="stock" id="stock" className="peer sr-only" />
                             <Label htmlFor="stock" className="flex flex-col items-center justify-center rounded-md border-2 border-muted bg-popover p-2.5 text-xs text-center hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-70">Acción / CEDEAR</Label>
                        </div>
                        <div>
                            <RadioGroupItem value="fund" id="fund" className="peer sr-only" />
                             <Label htmlFor="fund" className="flex flex-col items-center justify-center rounded-md border-2 border-muted bg-popover p-2.5 text-xs text-center hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-70">FCI / Fondo</Label>
                        </div>
                        <div>
                            <RadioGroupItem value="plazo_fijo" id="plazo_fijo" className="peer sr-only" />
                             <Label htmlFor="plazo_fijo" className="flex flex-col items-center justify-center rounded-md border-2 border-muted bg-popover p-2.5 text-xs text-center hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-70">Plazo Fijo</Label>
                        </div>
                        <div className="col-span-2 sm:col-span-2">
                            <RadioGroupItem value="billetera_remunerada" id="billetera_remunerada" className="peer sr-only" />
                             <Label htmlFor="billetera_remunerada" className="flex flex-col items-center justify-center rounded-md border-2 border-muted bg-popover p-2.5 text-xs text-center hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-70">Billetera Remunerada</Label>
                        </div>
                    </RadioGroup>
                )}
            />

            {!isFixedIncome ? (
                <div className="space-y-4">
                    <div>
                        <Label htmlFor="asset-search">Activo</Label>
                        <AssetSearchCombobox
                            assetType={assetType === 'crypto' ? 'crypto' : 'stock'}
                            onSelectAsset={handleSelectAsset}
                            disabled={!!investment}
                            key={assetType}
                        />
                        {errors.id && <p className="text-sm text-destructive">{errors.id.message}</p>}
                        {errors.coinGeckoId && <p className="text-sm text-destructive">{errors.coinGeckoId.message}</p>}
                    </div>
                    {assetType === 'stock' && (
                        <div>
                            <Label htmlFor="ratio">Ratio CEDEAR (Opcional)</Label>
                            <Input id="ratio" type="number" placeholder="Ej: 39 para VIG, 10 para AAPL" {...register('ratio')} />
                            <p className="text-xs text-muted-foreground mt-1">
                                Si es un CEDEAR, ingresa el ratio de conversión (ej: 39 para VIG). Deja en blanco si es la acción directa de EE.UU.
                            </p>
                            {errors.ratio && <p className="text-sm text-destructive">{errors.ratio.message}</p>}
                        </div>
                    )}
                </div>
            ) : (
                <div className="space-y-3">
                    <div>
                        <Label htmlFor="name">Nombre de la Inversión / Instrumento</Label>
                        <Input
                            id="name"
                            placeholder={
                                assetType === 'plazo_fijo'
                                    ? 'Ej: Plazo Fijo Banco Galicia'
                                    : assetType === 'billetera_remunerada'
                                      ? 'Ej: Mercado Pago / Personal Pay'
                                      : 'Ej: FCI Balanz Money Market'
                            }
                            {...register('name')}
                            disabled={!!investment}
                        />
                        {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <Label htmlFor="tna">TNA % Anual (Opcional)</Label>
                            <Input id="tna" type="number" step="0.1" placeholder="Ej: 36.5" {...register('tna')} />
                            {errors.tna && <p className="text-xs text-destructive">{errors.tna.message}</p>}
                        </div>
                        {assetType === 'plazo_fijo' && (
                            <div>
                                <Label>Vencimiento (Opcional)</Label>
                                <Controller
                                    name="maturityDate"
                                    control={control}
                                    render={({ field }) => (
                                        <Popover modal={true}>
                                            <PopoverTrigger asChild>
                                                <Button type="button" variant="outline" className={cn("w-full justify-start text-left font-normal", !field.value && "text-muted-foreground")}>
                                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                                    {field.value ? format(field.value, "dd/MM/yyyy", { locale: es }) : <span>Elegir fecha</span>}
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent className="w-auto p-0">
                                                <Calendar mode="single" selected={field.value || undefined} onSelect={field.onChange} initialFocus locale={es} />
                                            </PopoverContent>
                                        </Popover>
                                    )}
                                />
                            </div>
                        )}
                    </div>
                </div>
            )}
            
            <div>
                <Label htmlFor="amount">{isFixedIncome ? 'Capital Invertido ($ ARS)' : 'Cantidad'}</Label>
                <Input id="amount" type="number" step="any" placeholder={isFixedIncome ? 'Ej: 500000' : 'Ej: 0.5'} {...register('amount')} />
                 {errors.amount && <p className="text-sm text-destructive">{errors.amount.message}</p>}
            </div>

            {!isFixedIncome && (
                <div className="space-y-3">
                    <div>
                        <Label htmlFor="purchasePrice">Precio de Compra Unitario (Opcional, en ARS)</Label>
                        <Input id="purchasePrice" type="number" step="any" placeholder="Ej: 9297.75" {...register('purchasePrice')} />
                        <p className="text-xs text-muted-foreground mt-1">
                            Ingresa el precio por unidad pagado en pesos. Si lo dejas vacío, se usará el precio de mercado histórico.
                        </p>
                        {errors.purchasePrice && <p className="text-sm text-destructive">{errors.purchasePrice.message}</p>}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3">
                        <div>
                            <Label htmlFor="targetPrice" className="text-xs">Precio Objetivo (Alerta)</Label>
                            <Input id="targetPrice" type="number" step="any" placeholder="Ej: 95000" {...register('targetPrice')} className="h-8 text-xs mt-1 bg-background" />
                            {errors.targetPrice && <p className="text-xs text-destructive">{errors.targetPrice.message}</p>}
                        </div>
                        <div>
                            <Label htmlFor="alertDirection" className="text-xs">Condición</Label>
                            <Controller
                                name="alertDirection"
                                control={control}
                                render={({ field }) => (
                                    <select
                                        id="alertDirection"
                                        value={field.value || 'above'}
                                        onChange={(e) => field.onChange(e.target.value)}
                                        className="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs mt-1"
                                    >
                                        <option value="above">Avisar al superar</option>
                                        <option value="below">Avisar al bajar de</option>
                                    </select>
                                )}
                            />
                        </div>
                    </div>
                </div>
            )}

             <div>
                <Label htmlFor="purchaseDate">Fecha de Compra</Label>
                <Controller
                    name="purchaseDate"
                    control={control}
                    render={({ field }) => (
                        <Popover modal={true}>
                            <PopoverTrigger asChild>
                            <Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !field.value && "text-muted-foreground")}>
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {field.value ? format(field.value, "PPP", { locale: es }) : <span>Selecciona una fecha</span>}
                            </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0">
                                <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus locale={es}/>
                            </PopoverContent>
                        </Popover>
                    )}
                />
                {errors.purchaseDate && <p className="text-sm text-destructive">{errors.purchaseDate.message}</p>}
            </div>
             <Button type="submit" disabled={isLoading} className="w-full">
                {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Guardando...</> : 'Guardar Inversión'}
            </Button>
        </form>
    );
}
