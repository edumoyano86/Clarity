'use client';

import { useState } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHeader, TableRow, TableHead } from "@/components/ui/table";
import { Categoria, Transaction, Account } from "@/lib/definitions";
import { ManagerPage } from '../shared/manager-page';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { TransactionForm } from './transaction-form';
import { Badge } from '../ui/badge';
import { Icon } from '../icons';
import { Button } from '../ui/button';
import { Edit, Loader2, Trash2 } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../ui/alert-dialog';
import { useFirestore } from '@/firebase';
import { deleteDoc, doc, runTransaction } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { RecurringTransactions } from './recurring-transactions';
import { DataImportExport } from './data-import-export';
import { ReceiptScannerDialog } from './receipt-scanner-dialog';
import { formatNativeMoney, parseTransactionFxMeta } from '@/lib/multi-currency';
import { TRANSACTION_PERIOD_LABELS, type TransactionPeriodFilter } from '@/lib/monthly-summaries';

const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(amount);
};

interface TransactionsManagerProps {
    transactions: Transaction[];
    categorias: Categoria[];
    accounts: Account[];
    userId: string;
    periodFilter?: TransactionPeriodFilter;
    onPeriodFilterChange?: (next: TransactionPeriodFilter) => void;
    hasMore?: boolean;
    isLoadingMore?: boolean;
    onLoadMore?: () => void;
}

export function TransactionsManager({
    transactions,
    categorias,
    accounts,
    userId,
    periodFilter = 'ultimos_3_meses',
    onPeriodFilterChange,
    hasMore = false,
    isLoadingMore = false,
    onLoadMore,
}: TransactionsManagerProps) {
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [isAlertOpen, setIsAlertOpen] = useState(false);
    const [selectedTransaction, setSelectedTransaction] = useState<Transaction | undefined>(undefined);
    const [transactionToDelete, setTransactionToDelete] = useState<Transaction | null>(null);
    const [activeTab, setActiveTab] = useState<'ingreso' | 'gasto'>('ingreso');
    const [prefilledScanData, setPrefilledScanData] = useState<{
        description?: string;
        amount?: number;
        date?: Date;
        categoryId?: string;
        suggestedCategoryName?: string;
    } | undefined>(undefined);

    const firestore = useFirestore();
    const { toast } = useToast();
    
    const getCategory = (id: string) => categorias.find(c => c.id === id);
    const getAccount = (id: string) => accounts.find(a => a.id === id);

    const handleOpenDialog = (transaction?: Transaction) => {
        if(transaction) {
            // Cannot edit payments, they are records of an action.
            if (transaction.type === 'pago') return; 
            setActiveTab(transaction.type === 'ingreso' ? 'ingreso' : 'gasto');
        } else {
            // Reset to default tab when adding a new transaction
            setActiveTab('ingreso');
        }
        setPrefilledScanData(undefined);
        setSelectedTransaction(transaction);
        setIsDialogOpen(true);
    };

    const handleApplyExtractedScan = (data: {
        description: string;
        amount: number;
        date: Date;
        categoryId?: string;
        suggestedCategoryName?: string;
    }) => {
        setPrefilledScanData(data);
        setSelectedTransaction(undefined);
        setActiveTab('gasto');
        setIsDialogOpen(true);
    };

    const handleCloseDialog = () => {
        setIsDialogOpen(false);
        setSelectedTransaction(undefined);
        setPrefilledScanData(undefined);
    };

    const handleOpenAlert = (transaction: Transaction) => {
        setTransactionToDelete(transaction);
        setIsAlertOpen(true);
    };

    const handleCloseAlert = () => {
        setTransactionToDelete(null);
        setIsAlertOpen(false);
    };

    const handleDelete = async () => {
        if (!transactionToDelete || !firestore) return;
        try {
            if (transactionToDelete.type === 'pago' && transactionToDelete.accountId) {
                await runTransaction(firestore, async (transaction) => {
                    const accountRef = doc(firestore, 'users', userId, 'accounts', transactionToDelete.accountId!);
                    const paymentDocRef = doc(firestore, 'users', userId, 'transactions', transactionToDelete.id);

                    const accDoc = await transaction.get(accountRef);
                    if (accDoc.exists()) {
                        const accData = accDoc.data() as Account;
                        const newPaidAmount = Math.max(0, (accData.paidAmount || 0) - transactionToDelete.amount);
                        const newStatus = newPaidAmount >= accData.amount ? 'pagada' : 'pendiente';

                        transaction.update(accountRef, {
                            paidAmount: newPaidAmount,
                            status: newStatus,
                        });
                    }
                    transaction.delete(paymentDocRef);
                });
                toast({ title: 'Abono revertido', description: 'Transacción de pago eliminada y saldo de deuda actualizado.' });
            } else {
                await deleteDoc(doc(firestore, 'users', userId, 'transactions', transactionToDelete.id));
                toast({ title: 'Éxito', description: 'Transacción eliminada correctamente.' });
            }
        } catch (error) {
            console.error('Error al eliminar transacción:', error);
            toast({ title: 'Error', description: 'No se pudo eliminar la transacción.', variant: 'destructive' });
        } finally {
            handleCloseAlert();
        }
    };


    const renderRow = (transaction: Transaction) => {
        const categoria = transaction.categoryId ? getCategory(transaction.categoryId) : null;
        const account = transaction.accountId ? getAccount(transaction.accountId) : null;
        const fx = parseTransactionFxMeta(transaction);
        
        const description = transaction.type === 'pago' 
            ? `Pago de ${account?.name || 'cuenta'}`
            : transaction.description;

        return (
            <TableRow key={transaction.id}>
                <TableCell className="font-medium">
                     <div className="flex items-center gap-2">
                        {categoria && <Icon name={categoria.icono} className='h-5 w-5 text-muted-foreground'/>}
                        <div>
                            <div>{description}</div>
                            {transaction.type === 'pago' && <div className='text-xs text-muted-foreground'>Transacción de Pago</div>}
                            {fx.cleanNotes && <div className='text-xs text-muted-foreground'>{fx.cleanNotes}</div>}
                        </div>
                    </div>
                </TableCell>
                <TableCell>{new Date(transaction.date).toLocaleDateString('es-ES')}</TableCell>
                <TableCell>
                    <div className="flex flex-col items-start gap-1">
                        <Badge variant={transaction.type === 'ingreso' ? 'secondary' : 'outline'} className={transaction.type === 'ingreso' ? 'text-green-600' : 'text-destructive'}>
                            {transaction.type === 'ingreso' ? '+' : '-'} {formatCurrency(transaction.amount)}
                        </Badge>
                        {fx.isForeign && (
                            <span className="text-[11px] text-muted-foreground font-mono">
                                {formatNativeMoney(fx.originalAmount, fx.currency)} @ ${fx.exchangeRate.toLocaleString('es-AR')}
                            </span>
                        )}
                    </div>
                </TableCell>
                <TableCell className='text-right'>
                    <Button variant="ghost" size="icon" onClick={() => handleOpenDialog(transaction)} disabled={transaction.type === 'pago'}>
                        <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => handleOpenAlert(transaction)}>
                        <Trash2 className="h-4 w-4" />
                    </Button>
                </TableCell>
            </TableRow>
        )
    }

    return (
        <>
            <ManagerPage
                title="Transacciones"
                description="Registra y gestiona todos tus movimientos."
                buttonLabel="Añadir Transacción"
                onButtonClick={() => handleOpenDialog()}
                secondaryAction={
                    <ReceiptScannerDialog
                        categorias={categorias}
                        onApplyExtractedData={handleApplyExtractedScan}
                    />
                }
            >
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1.4fr)_400px] items-start">
                    <Card>
                        <CardContent className='pt-6 space-y-4'>
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b">
                                <div className="inline-flex flex-wrap rounded-lg border bg-muted/40 p-0.5 text-xs">
                                    {(['mes_actual', 'ultimos_3_meses', 'ano_actual', 'todos'] as TransactionPeriodFilter[]).map((key) => (
                                        <button
                                            key={key}
                                            type="button"
                                            onClick={() => onPeriodFilterChange?.(key)}
                                            className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                                                periodFilter === key
                                                    ? 'bg-background text-foreground shadow-xs'
                                                    : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                        >
                                            {TRANSACTION_PERIOD_LABELS[key]}
                                        </button>
                                    ))}
                                </div>
                                <Badge variant="secondary" className="text-[11px]">
                                    {transactions.length} movimiento(s) cargado(s)
                                </Badge>
                            </div>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Descripción</TableHead>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Cantidad</TableHead>
                                        <TableHead className='text-right'>Acciones</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {transactions.length > 0 ? (
                                        transactions.map(renderRow)
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={4} className="text-center text-muted-foreground h-20">
                                                No hay movimientos en este período.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                            {hasMore && onLoadMore && (
                                <div className="flex justify-center pt-2">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={onLoadMore}
                                        disabled={isLoadingMore}
                                    >
                                        {isLoadingMore && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                                        Cargar más movimientos
                                    </Button>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                    <div className="space-y-6 lg:sticky lg:top-6">
                        <RecurringTransactions categorias={categorias} userId={userId} />
                        <DataImportExport transactions={transactions} categorias={categorias} accounts={accounts} userId={userId} />
                    </div>
                </div>
            </ManagerPage>
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{selectedTransaction ? 'Editar' : 'Nueva'} Transacción</DialogTitle>
                         <DialogDescription>
                            Completa los detalles de tu movimiento.
                        </DialogDescription>
                    </DialogHeader>
                    <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'ingreso' | 'gasto')} className="w-full">
                        <TabsList className='grid w-full grid-cols-2'>
                            <TabsTrigger value='ingreso' disabled={!!selectedTransaction && selectedTransaction.type !== 'ingreso'}>Ingreso</TabsTrigger>
                            <TabsTrigger value='gasto' disabled={!!selectedTransaction && selectedTransaction.type !== 'gasto'}>Gasto</TabsTrigger>
                        </TabsList>
                        <TabsContent value="ingreso">
                            <TransactionForm
                                categorias={categorias}
                                accounts={accounts}
                                transactions={transactions}
                                userId={userId}
                                transaction={selectedTransaction}
                                initialData={prefilledScanData}
                                onFormSuccess={handleCloseDialog}
                                activeTab={activeTab}
                            />
                        </TabsContent>
                        <TabsContent value="gasto">
                             <TransactionForm
                                categorias={categorias}
                                accounts={accounts}
                                transactions={transactions}
                                userId={userId}
                                transaction={selectedTransaction}
                                initialData={prefilledScanData}
                                onFormSuccess={handleCloseDialog}
                                activeTab={activeTab}
                            />
                        </TabsContent>
                    </Tabs>
                </DialogContent>
            </Dialog>

            <AlertDialog open={isAlertOpen} onOpenChange={setIsAlertOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Esta acción no se puede deshacer. Se eliminará permanentemente la transacción. Si es un pago, no se revertirá el cambio en la cuenta por pagar.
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
