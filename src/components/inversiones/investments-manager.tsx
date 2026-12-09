'use client';

import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHeader, TableRow, TableHead } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Investment, InvestmentDividend, InvestmentTrade, PriceData, PortfolioDataPoint, PriceHistory } from "@/lib/definitions";
import { ManagerPage } from '../shared/manager-page';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { InvestmentForm } from './investment-form';
import { InvestmentsProPanels } from './investments-pro-panels';
import { PortfolioNewsRadar } from './portfolio-news-radar';
import { Button } from '../ui/button';
import { Edit, Trash2, TrendingUp, TrendingDown, Loader2, DollarSign, AlertCircle, Info, Plus, Minus } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../ui/alert-dialog';
import { useFirestore } from '@/firebase';
import { deleteDoc, doc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { PortfolioChart } from './portfolio-chart';
import { Label } from '../ui/label';
import { SellInvestmentDialog } from './sell-investment-dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../ui/tooltip';
import { PortfolioPeriod } from '@/app/(main)/inversiones/page';
import { Input } from '../ui/input';
import { updateDoc } from 'firebase/firestore';
import { useUserPreferences } from '@/context/user-preferences-context';
import { formatMoney, getAssetNativeCurrency, type PortfolioCurrencyMode } from '@/lib/currency';
import { calculateTnaAccrual, isFixedIncomeAsset } from '@/lib/investments-pro';


interface InvestmentsManagerProps {
    investments: Investment[];
    userId: string;
    chartData: PortfolioDataPoint[];
    totalValue: number;
    isLoading: boolean;
    currentPrices: PriceData;
    priceHistory: PriceHistory;
    trades?: InvestmentTrade[];
    dividends?: InvestmentDividend[];
    period: PortfolioPeriod;
    setPeriod: (period: PortfolioPeriod) => void;
}

export function InvestmentsManager({ 
    investments, 
    userId, 
    chartData, 
    totalValue, 
    isLoading,
    currentPrices,
    priceHistory,
    trades = [],
    dividends = [],
    period, 
    setPeriod,
}: InvestmentsManagerProps) {
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isAlertOpen, setIsAlertOpen] = useState(false);
    const [isSellDialogOpen, setIsSellDialogOpen] = useState(false);
    const [selectedInvestment, setSelectedInvestment] = useState<Investment | undefined>(undefined);
    const [investmentToSell, setInvestmentToSell] = useState<Investment | undefined>(undefined);
    const [investmentToDelete, setInvestmentToDelete] = useState<Investment | null>(null);
    const [isAdjustOpen, setIsAdjustOpen] = useState(false);
    const [investmentToAdjust, setInvestmentToAdjust] = useState<Investment | null>(null);
    const [adjustAmount, setAdjustAmount] = useState('');
    const [isAdjusting, setIsAdjusting] = useState(false);
    const [currencyMode, setCurrencyMode] = useState<PortfolioCurrencyMode>('native');

    const { dollarRate, dollarLabel, preferredCurrency, formatNativeAsset } = useUserPreferences();
    const chartShowInArs =
        currencyMode === 'native' ? preferredCurrency !== 'USD' : currencyMode === 'ARS';

    const firestore = useFirestore();
    const { toast } = useToast();

    const handleOpenForm = (investment?: Investment) => {
        setSelectedInvestment(investment);
        setIsFormOpen(true);
    };

    const handleCloseForm = () => {
        setIsFormOpen(false);
        setSelectedInvestment(undefined);
    };

    const handleOpenSellDialog = (investment: Investment) => {
        setInvestmentToSell(investment);
        setIsSellDialogOpen(true);
    };

    const handleOpenAlert = (investment: Investment) => {
        setInvestmentToDelete(investment);
        setIsAlertOpen(true);
    };

    const handleCloseAlert = () => {
        setInvestmentToDelete(null);
        setIsAlertOpen(false);
    };

    const handleDelete = async () => {
        if (!investmentToDelete) return;
        try {
            const docId = investmentToDelete.id;
            if (!docId) {
                throw new Error("ID de activo inválido para eliminar.");
            }
            await deleteDoc(doc(firestore, 'users', userId, 'investments', docId));
            toast({ title: 'Éxito', description: 'Inversión eliminada correctamente.' });
        } catch (error) {
            console.error("Error deleting investment:", error);
            toast({ title: 'Error', description: (error as Error).message || 'No se pudo eliminar la inversión.', variant: 'destructive' });
        } finally {
            handleCloseAlert();
        }
    };

    const handleOpenAdjust = (investment: Investment) => {
        setInvestmentToAdjust(investment);
        setAdjustAmount('');
        setIsAdjustOpen(true);
    };

    const handleAdjust = async (type: 'add' | 'subtract') => {
        if (!investmentToAdjust || !adjustAmount || isNaN(parseFloat(adjustAmount))) return;
        
        setIsAdjusting(true);
        try {
            const amountChange = parseFloat(adjustAmount);
            const newAmount = type === 'add' 
                ? investmentToAdjust.amount + amountChange 
                : investmentToAdjust.amount - amountChange;

            if (newAmount < 0) {
                throw new Error("El monto resultante no puede ser negativo.");
            }

            await updateDoc(doc(firestore, 'users', userId, 'investments', investmentToAdjust.id!), {
                amount: newAmount
            });

            toast({ title: 'Éxito', description: `Balance de ${investmentToAdjust.name} actualizado correctamente.` });
            setIsAdjustOpen(false);
        } catch (error) {
            console.error("Error adjusting balance:", error);
            toast({ title: 'Error', description: (error as Error).message || 'No se pudo ajustar el balance.', variant: 'destructive' });
        } finally {
            setIsAdjusting(false);
        }
    };

    const sortedInvestments = useMemo(() => {
        if (!investments) return [];
        return [...investments].sort((a, b) => {
            let aValue = 0;
            let bValue = 0;

            if (isFixedIncomeAsset(a.assetType)) {
                aValue = calculateTnaAccrual(a.amount, a.tna, a.purchaseDate, Date.now(), a.maturityDate).currentValue;
            } else {
                const priceKeyA = a.assetType === 'crypto' ? a.coinGeckoId : a.symbol;
                const ratioA = a.ratio || 1;
                aValue = (a.amount * ((priceKeyA && currentPrices[priceKeyA]?.price) || 0)) / ratioA;
            }

            if (isFixedIncomeAsset(b.assetType)) {
                bValue = calculateTnaAccrual(b.amount, b.tna, b.purchaseDate, Date.now(), b.maturityDate).currentValue;
            } else {
                const priceKeyB = b.assetType === 'crypto' ? b.coinGeckoId : b.symbol;
                const ratioB = b.ratio || 1;
                bValue = (b.amount * ((priceKeyB && currentPrices[priceKeyB]?.price) || 0)) / ratioB;
            }
            
            return bValue - aValue;
        });
    }, [investments, currentPrices]);

    const renderPortfolioRow = (investment: Investment) => {
        if (isFixedIncomeAsset(investment.assetType)) {
            const accrual = calculateTnaAccrual(
                investment.amount,
                investment.tna,
                investment.purchaseDate,
                Date.now(),
                investment.maturityDate
            );
            const principalVal = formatNativeAsset(investment.amount, investment, currencyMode);
            const currentVal = formatNativeAsset(accrual.currentValue, investment, currencyMode);
            const interestVal = formatNativeAsset(accrual.accruedInterest, investment, currencyMode);
            const typeLabel =
                investment.assetType === 'plazo_fijo'
                    ? 'Plazo Fijo'
                    : investment.assetType === 'billetera_remunerada'
                      ? 'Billetera Remunerada'
                      : 'FCI / Fondo';
            return (
                <TableRow key={investment.id}>
                    <TableCell>
                        <div className='font-medium flex items-center gap-1.5 flex-wrap'>
                            <span>{investment.name}</span>
                            {investment.tna ? (
                                <Badge variant="secondary" className="text-[10px]">
                                    TNA {investment.tna}%
                                </Badge>
                            ) : null}
                        </div>
                        <div className='text-xs text-muted-foreground'>
                            {typeLabel} (ARS)
                            {accrual.daysToMaturity !== null
                                ? ` · ${accrual.daysToMaturity > 0 ? `Vence en ${accrual.daysToMaturity}d` : 'Vencido'}`
                                : ''}
                        </div>
                    </TableCell>
                    <TableCell>-</TableCell>
                    <TableCell>{investment.tna ? `${investment.tna}% TNA` : '-'}</TableCell>
                    <TableCell>{principalVal.primary}</TableCell>
                    <TableCell>
                        <div>{currentVal.primary}</div>
                        {currentVal.secondary && (
                            <div className='text-[11px] text-muted-foreground'>≈ {currentVal.secondary}</div>
                        )}
                    </TableCell>
                    <TableCell>
                        {accrual.accruedInterest > 0 ? (
                            <span className="text-emerald-600 font-medium text-xs">
                                +{interestVal.primary} ({accrual.daysElapsed}d)
                            </span>
                        ) : (
                            <span className="text-muted-foreground">N/A</span>
                        )}
                    </TableCell>
                    <TableCell className='text-right space-x-0'>
                        <Button variant="ghost" size="icon" onClick={() => handleOpenAdjust(investment)} title="Ajustar Balance">
                            <Plus className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleOpenForm(investment)} title="Editar">
                            <Edit className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleOpenAlert(investment)} title="Eliminar">
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </TableCell>
                </TableRow>
            );
        }

        const isCrypto = investment.assetType === 'crypto';
        const priceKey = isCrypto ? investment.coinGeckoId : investment.symbol;
        const isDataIncomplete = !priceKey;
        
        if (isDataIncomplete) {
             return (
                <TableRow key={investment.id || Math.random()}>
                    <TableCell>
                        <div className='font-medium'>{investment.name}</div>
                        <div className='text-sm text-muted-foreground'>{investment.symbol}</div>
                    </TableCell>
                    <TableCell colSpan={5} className="text-amber-600 text-center font-medium">
                        <TooltipProvider>
                            <Tooltip>
                                <TooltipTrigger>
                                    <div className="flex items-center gap-2 justify-center">
                                        <AlertCircle className="h-4 w-4" />
                                        Requiere Actualización
                                    </div>
                                </TooltipTrigger>
                                <TooltipContent>
                                    <p>Activo con datos inválidos. Por favor, elimínalo y vuelve a crearlo para ver su valor.</p>
                                </TooltipContent>
                            </Tooltip>
                        </TooltipProvider>
                    </TableCell>
                    <TableCell className='text-right space-x-0'>
                        <Button variant="ghost" size="icon" onClick={() => handleOpenForm(investment)} title="Editar">
                            <Edit className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleOpenAlert(investment)} title="Eliminar">
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </TableCell>
                </TableRow>
            );
        }
        
        const ratio = investment.ratio || 1;
        const purchaseDateStr = new Date(investment.purchaseDate).toISOString().split('T')[0];
        const historyForAsset = priceHistory.get(priceKey);
        const rawPurchasePrice = historyForAsset?.get(purchaseDateStr);
        
        // Use custom purchasePrice if present (which is already per unit), otherwise use historical price divided by ratio
        const purchasePrice = investment.purchasePrice !== undefined && investment.purchasePrice !== null
            ? investment.purchasePrice
            : (rawPurchasePrice !== undefined ? rawPurchasePrice / ratio : undefined);

        const purchaseValue = purchasePrice !== undefined ? investment.amount * purchasePrice : null;
        const rawCurrentPrice = currentPrices[priceKey]?.price;
        const currentPrice = rawCurrentPrice !== undefined 
            ? rawCurrentPrice / ratio 
            : (purchasePrice !== undefined ? purchasePrice : undefined);
        const currentValue = currentPrice !== undefined ? investment.amount * currentPrice : null;
        
        const pnl = (currentValue !== null && purchaseValue !== null) ? currentValue - purchaseValue : null;
        const pnlPercent = (pnl !== null && purchaseValue !== null && purchaseValue > 0) ? (pnl / purchaseValue) * 100 : null;
        const nativeCur = getAssetNativeCurrency(investment);
        const pPriceFmt = purchasePrice !== undefined ? formatNativeAsset(purchasePrice, investment, currencyMode) : null;
        const pValFmt = purchaseValue !== null ? formatNativeAsset(purchaseValue, investment, currencyMode) : null;
        const cValFmt = currentValue !== null ? formatNativeAsset(currentValue, investment, currencyMode) : null;
        const pnlFormatted = pnl !== null
            ? formatMoney(
                currencyMode === 'USD' || (currencyMode === 'native' && nativeCur === 'USD')
                    ? pnl / (dollarRate > 0 ? dollarRate : 1450)
                    : pnl,
                currencyMode === 'ARS' ? 'ARS' : currencyMode === 'USD' ? 'USD' : nativeCur
              )
            : null;

        return (
            <TableRow key={investment.id}>
                <TableCell>
                    <div className='font-medium'>{investment.name}</div>
                    <div className='text-sm text-muted-foreground'>
                        {investment.symbol}
                        {investment.ratio && investment.ratio > 1 ? ` (Ratio ${investment.ratio}:1 • ARS)` : ` (${nativeCur})`}
                    </div>
                </TableCell>
                <TableCell>{investment.amount.toFixed(4)}</TableCell>
                <TableCell>{isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (pPriceFmt ? pPriceFmt.primary : 'N/A')}</TableCell>
                <TableCell>{isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (pValFmt ? pValFmt.primary : 'N/A')}</TableCell>
                <TableCell>
                    {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : cValFmt ? (
                        <div>
                            <div className='font-medium'>{cValFmt.primary}</div>
                            {cValFmt.secondary && (
                                <div className='text-[11px] text-muted-foreground'>≈ {cValFmt.secondary}</div>
                            )}
                        </div>
                    ) : 'N/A'}
                </TableCell>
                <TableCell>
                    {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (
                        pnl !== null && pnlPercent !== null && pnlFormatted ? (
                            <div className={`flex items-center gap-1 font-medium ${pnl >= 0 ? 'text-green-600' : 'text-destructive'}`}>
                                {pnl >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                                <span>{pnlFormatted} ({pnlPercent.toFixed(2)}%)</span>
                            </div>
                        ) : 'N/A'
                    )}
                </TableCell>
                <TableCell className='text-right space-x-0'>
                     <Button variant="ghost" size="icon" onClick={() => handleOpenAdjust(investment)} title="Ajustar Balance">
                        <Plus className="h-4 w-4" />
                    </Button>
                     <Button variant="ghost" size="icon" onClick={() => handleOpenSellDialog(investment)} title="Vender">
                        <DollarSign className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => handleOpenForm(investment)} title="Editar">
                        <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => handleOpenAlert(investment)} title="Eliminar">
                        <Trash2 className="h-4 w-4" />
                    </Button>
                </TableCell>
            </TableRow>
        )
    }

    return (
        <>
            <ManagerPage
                title="Portafolio de Inversiones"
                description="Realiza un seguimiento de tus activos."
                buttonLabel="Añadir Inversión"
                onButtonClick={() => handleOpenForm()}
            >
                <div className="space-y-8">
                    <PortfolioChart 
                        chartData={chartData} 
                        totalValue={totalValue} 
                        isLoading={isLoading}
                        period={period}
                        setPeriod={setPeriod}
                        showInArs={chartShowInArs}
                        dollarRate={dollarRate}
                    />
                    <InvestmentsProPanels
                        userId={userId}
                        investments={investments}
                        currentPrices={currentPrices}
                        priceHistory={priceHistory}
                        trades={trades}
                        dividends={dividends}
                    />
                    <Card>
                        <CardHeader>
                            <div className='flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3'>
                                <CardTitle>Detalle de Activos</CardTitle>
                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="text-xs text-muted-foreground">
                                        {dollarLabel}: <strong className="text-foreground">${dollarRate.toLocaleString('es-AR')}</strong>
                                    </span>
                                    <div className="inline-flex rounded-lg border bg-muted/50 p-0.5 text-xs">
                                        {(
                                            [
                                                { id: 'native', label: 'Nativa (Auto)' },
                                                { id: 'ARS', label: 'ARS' },
                                                { id: 'USD', label: 'USD' },
                                            ] as Array<{ id: PortfolioCurrencyMode; label: string }>
                                        ).map((opt) => (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => setCurrencyMode(opt.id)}
                                                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                                                    currencyMode === opt.id
                                                        ? 'bg-background text-foreground shadow-xs'
                                                        : 'text-muted-foreground hover:text-foreground'
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className='pt-0'>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Activo</TableHead>
                                        <TableHead>Tenencia</TableHead>
                                        <TableHead>Precio de Compra</TableHead>
                                        <TableHead>Valor de Compra</TableHead>
                                        <TableHead>Valor Actual</TableHead>
                                        <TableHead>
                                            <div className="flex items-center gap-1">
                                                G/P
                                                <TooltipProvider>
                                                    <Tooltip>
                                                        <TooltipTrigger asChild>
                                                            <Info className="h-3 w-3 cursor-help text-muted-foreground" />
                                                        </TooltipTrigger>
                                                        <TooltipContent>
                                                            <p>Ganancia / Pérdida total desde la fecha de compra.</p>
                                                        </TooltipContent>
                                                    </Tooltip>
                                                </TooltipProvider>
                                            </div>
                                        </TableHead>
                                        <TableHead className='text-right'>Acciones</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {investments.length > 0 ? (
                                        sortedInvestments.map(renderPortfolioRow)
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={7} className="text-center h-24">
                                                No tienes inversiones registradas.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                    <PortfolioNewsRadar investments={investments} />
                </div>
            </ManagerPage>

            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{selectedInvestment ? 'Editar' : 'Nueva'} Inversión</DialogTitle>
                        <DialogDescription>
                            Añade un nuevo activo a tu portafolio.
                        </DialogDescription>
                    </DialogHeader>
                    <InvestmentForm userId={userId} investment={selectedInvestment} onFormSuccess={handleCloseForm} />
                </DialogContent>
            </Dialog>

            <Dialog open={isAdjustOpen} onOpenChange={setIsAdjustOpen}>
                <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle>Ajustar Balance</DialogTitle>
                        <DialogDescription>
                            Suma o resta una cantidad a tu tenencia de {investmentToAdjust?.name}.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid gap-2">
                            <Label htmlFor="adjust-amount">Monto a ajustar ({investmentToAdjust?.symbol || 'ARS'})</Label>
                            <Input
                                id="adjust-amount"
                                type="number"
                                step="any"
                                placeholder="0.00"
                                value={adjustAmount}
                                onChange={(e) => setAdjustAmount(e.target.value)}
                            />
                        </div>
                        <div className="flex gap-4 pt-2">
                            <Button 
                                className="flex-1 bg-green-600 hover:bg-green-700" 
                                onClick={() => handleAdjust('add')}
                                disabled={isAdjusting || !adjustAmount}
                            >
                                {isAdjusting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                                Sumar
                            </Button>
                            <Button 
                                variant="destructive" 
                                className="flex-1" 
                                onClick={() => handleAdjust('subtract')}
                                disabled={isAdjusting || !adjustAmount}
                            >
                                {isAdjusting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Minus className="mr-2 h-4 w-4" />}
                                Restar
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {investmentToSell && (
                 <SellInvestmentDialog
                    isOpen={isSellDialogOpen}
                    onOpenChange={setIsSellDialogOpen}
                    investment={investmentToSell}
                    userId={userId}
                    prices={currentPrices}
                    showInArs={
                        currencyMode === 'native'
                            ? getAssetNativeCurrency(investmentToSell) === 'ARS'
                            : currencyMode === 'ARS'
                    }
                    dollarRate={dollarRate}
                    onSuccess={() => {
                        setIsSellDialogOpen(false);
                        setInvestmentToSell(undefined);
                    }}
                />
            )}

            <AlertDialog open={isAlertOpen} onOpenChange={setIsAlertOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Esta acción no se puede deshacer. Se eliminará permanentemente la inversión.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={handleCloseAlert}>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete}>Eliminar</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
