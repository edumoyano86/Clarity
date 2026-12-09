'use client';

import { useEffect, useRef } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { useFirestore, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { ToastAction } from '@/components/ui/toast';
import type { RecurringTransaction } from '@/lib/definitions';
import {
  processDueRecurringTransactions,
  undoAppliedRecurringRecords,
} from '@/lib/recurring-engine';

export function RecurringAutoRunner() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const executedUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!firestore || !user?.uid) return;
    if (executedUidRef.current === user.uid) return;
    executedUidRef.current = user.uid;

    let active = true;
    const uid = user.uid;

    getDocs(collection(firestore, 'users', uid, 'recurringTransactions'))
      .then(async (snap) => {
        if (!active || snap.empty) return;
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RecurringTransaction, 'id'>),
        }));

        const applied = await processDueRecurringTransactions(firestore, uid, items);
        if (!active || applied.length === 0) return;

        toast({
          title: `${applied.length} movimiento(s) recurrente(s) aplicado(s)`,
          description: applied.map((r) => r.description).slice(0, 2).join(', '),
          action: (
            <ToastAction
              altText="Deshacer"
              onClick={() => {
                void undoAppliedRecurringRecords(firestore, uid, applied).then((count) => {
                  if (count > 0) {
                    toast({
                      title: 'Movimientos revertidos',
                      description: `Se revirtieron ${count} movimiento(s) recurrente(s).`,
                    });
                  }
                });
              }}
            >
              Deshacer
            </ToastAction>
          ),
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [firestore, user?.uid, toast]);

  return null;
}
