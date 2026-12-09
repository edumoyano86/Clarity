'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCollection, useFirestore, useUser, useMemoFirebase } from '@/firebase';
import { Transaction, Categoria, Account } from '@/lib/definitions';
import { TransactionsManager } from '@/components/transacciones/transactions-manager';
import {
  collection,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { format } from 'date-fns';
import {
  computeMonthlySummariesFromTransactions,
  getPeriodDateRange,
  syncMonthlySummaryDoc,
  type TransactionPeriodFilter,
} from '@/lib/monthly-summaries';

const PAGE_SIZE = 50;

export default function TransaccionesPage() {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();

  const [periodFilter, setPeriodFilter] = useState<TransactionPeriodFilter>('ultimos_3_meses');
  const [firstPageTxs, setFirstPageTxs] = useState<Transaction[]>([]);
  const [extraPagesTxs, setExtraPagesTxs] = useState<Transaction[]>([]);
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingTransactions, setLoadingTransactions] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const syncedSigRef = useRef<string>('');

  const periodConstraints = useMemo<QueryConstraint[]>(() => {
    const { startMs } = getPeriodDateRange(periodFilter);
    const list: QueryConstraint[] = [];
    if (startMs !== null) {
      list.push(where('date', '>=', startMs));
    }
    list.push(orderBy('date', 'desc'));
    return list;
  }, [periodFilter]);

  useEffect(() => {
    if (!firestore || !user) {
      setFirstPageTxs([]);
      setExtraPagesTxs([]);
      setLastDoc(null);
      setHasMore(false);
      setLoadingTransactions(false);
      return;
    }

    setLoadingTransactions(true);
    setExtraPagesTxs([]);
    const q = query(
      collection(firestore, 'users', user.uid, 'transactions'),
      ...periodConstraints,
      limit(PAGE_SIZE)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs.map(
          (d) => ({ ...(d.data() as Omit<Transaction, 'id'>), id: d.id }) as Transaction
        );
        setFirstPageTxs(docs);
        setLastDoc(snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null);
        setHasMore(snap.docs.length === PAGE_SIZE);
        setLoadingTransactions(false);
      },
      (err) => {
        console.warn('Error escuchando transacciones paginadas:', err);
        setLoadingTransactions(false);
      }
    );

    return () => unsub();
  }, [firestore, user, periodConstraints]);

  const loadMore = useCallback(async () => {
    if (!firestore || !user || !lastDoc || isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    try {
      const nextQ = query(
        collection(firestore, 'users', user.uid, 'transactions'),
        ...periodConstraints,
        startAfter(lastDoc),
        limit(PAGE_SIZE)
      );
      const snap = await getDocs(nextQ);
      const moreDocs = snap.docs.map(
        (d) => ({ ...(d.data() as Omit<Transaction, 'id'>), id: d.id }) as Transaction
      );
      setExtraPagesTxs((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const unique = moreDocs.filter((d) => !seen.has(d.id));
        return [...prev, ...unique];
      });
      if (snap.docs.length > 0) {
        setLastDoc(snap.docs[snap.docs.length - 1]);
      }
      setHasMore(snap.docs.length === PAGE_SIZE);
    } finally {
      setIsLoadingMore(false);
    }
  }, [firestore, user, lastDoc, isLoadingMore, hasMore, periodConstraints]);

  const transactions = useMemo(() => {
    const merged = [...firstPageTxs];
    const seen = new Set(merged.map((t) => t.id));
    for (const extra of extraPagesTxs) {
      if (!seen.has(extra.id)) {
        seen.add(extra.id);
        merged.push(extra);
      }
    }
    return merged;
  }, [firstPageTxs, extraPagesTxs]);

  // Background incremental sync of current month's summary document
  useEffect(() => {
    if (!firestore || !user?.uid || transactions.length === 0) return;
    const currentMonthKey = format(new Date(), 'yyyy-MM');
    const summaries = computeMonthlySummariesFromTransactions(transactions);
    const currentSummary = summaries.find((s) => s.monthKey === currentMonthKey);
    if (!currentSummary) return;

    const sig = `${currentSummary.monthKey}:${currentSummary.txCount}:${currentSummary.totalIngresos}:${currentSummary.totalGastos}:${currentSummary.totalPagos}`;
    if (syncedSigRef.current === sig) return;
    syncedSigRef.current = sig;

    syncMonthlySummaryDoc(firestore, user.uid, currentSummary).catch(() => {});
  }, [firestore, user?.uid, transactions]);

  const categoriasQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'expenseCategories');
  }, [firestore, user]);
  const { data: categorias, isLoading: loadingCategorias } = useCollection<Categoria>(categoriasQuery);

  const accountsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'accounts');
  }, [firestore, user]);
  const { data: accounts, isLoading: loadingAccounts } = useCollection<Account>(accountsQuery);

  if (loadingTransactions || loadingCategorias || loadingAccounts || isUserLoading || !user) {
    return <p>Cargando datos...</p>;
  }

  return (
    <TransactionsManager
      transactions={transactions}
      categorias={categorias || []}
      accounts={accounts || []}
      userId={user.uid}
      periodFilter={periodFilter}
      onPeriodFilterChange={setPeriodFilter}
      hasMore={hasMore}
      isLoadingMore={isLoadingMore}
      onLoadMore={() => void loadMore()}
    />
  );
}
