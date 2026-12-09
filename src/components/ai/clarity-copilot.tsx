'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Sparkles,
  Send,
  Loader2,
  Bot,
  User as UserIcon,
  Minimize2,
  X,
  CheckCircle2,
  XCircle,
  Wrench,
} from 'lucide-react';
import { useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { addDoc, collection, doc, query, runTransaction, where } from 'firebase/firestore';
import {
  Transaction,
  Categoria,
  Account,
  SavingsGoal,
  WalletAccount,
  InstallmentPlan,
} from '@/lib/definitions';
import { useUserPreferences } from '@/context/user-preferences-context';
import { useToast } from '@/hooks/use-toast';
import { fetchWithFirebaseAuth } from '@/lib/sentinel/authFetch';
import type {
  CopilotActionProposal,
  CopilotApiResponse,
  CopilotFinancialSnapshot,
} from '@/lib/copilot-tools';
import { encodeTransactionFxNotes } from '@/lib/multi-currency';
import { computeInstallmentAmount } from '@/lib/credit-cards';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: number;
  toolsUsed?: string[];
  proposedActions?: CopilotActionProposal[];
}

const QUICK_QUESTIONS = [
  '¿Cómo evalúas mi salud financiera este mes?',
  'Cargá $18.000 en Supermercado',
  'Simulá pagar $100.000 a mis deudas con bola de nieve',
  'Creá una meta para Vacaciones por USD 1500',
];

export function ClarityCopilot() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();
  const { dollarRate } = useUserPreferences();

  const [isOpen, setIsOpen] = useState(false);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [actionStates, setActionStates] = useState<
    Record<string, 'pending' | 'executing' | 'confirmed' | 'cancelled'>
  >({});
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      content:
        '¡Hola! Soy **Clarity AI v2**, tu copiloto con herramientas reales. Puedo consultar tus movimientos, simular cancelación de deudas y preparar cargas de gastos o metas para que apruebes con un clic.',
      timestamp: Date.now(),
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const transactionsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'transactions');
  }, [firestore, user]);
  const { data: transactions } = useCollection<Transaction>(transactionsQuery);

  const categoriesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'expenseCategories');
  }, [firestore, user]);
  const { data: categorias } = useCollection<Categoria>(categoriesQuery);

  const accountsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(
      collection(firestore, 'users', user.uid, 'accounts'),
      where('status', '==', 'pendiente')
    );
  }, [firestore, user]);
  const { data: accounts } = useCollection<Account>(accountsQuery);

  const goalsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'savingsGoals');
  }, [firestore, user]);
  const { data: savingsGoals } = useCollection<SavingsGoal>(goalsQuery);

  const walletsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'wallets');
  }, [firestore, user]);
  const { data: wallets } = useCollection<WalletAccount>(walletsQuery);

  const plansQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'installmentPlans');
  }, [firestore, user]);
  const { data: installmentPlans } = useCollection<InstallmentPlan>(plansQuery);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const buildSnapshot = (): CopilotFinancialSnapshot => {
    const totalIngresos = (transactions || [])
      .filter((t) => t.type === 'ingreso')
      .reduce((sum, t) => sum + t.amount, 0);
    const totalGastos = (transactions || [])
      .filter((t) => t.type === 'gasto' || t.type === 'pago')
      .reduce((sum, t) => sum + t.amount, 0);
    const balance = totalIngresos - totalGastos;
    const totalCuentas = (accounts || []).reduce(
      (sum, a) => sum + Math.max(0, a.amount - a.paidAmount),
      0
    );

    const categoryExpenses: Record<string, number> = {};
    (transactions || [])
      .filter((t) => t.type === 'gasto')
      .forEach((t) => {
        const cat = (categorias || []).find((c) => c.id === t.categoryId);
        const name = cat?.name || 'Varios';
        categoryExpenses[name] = (categoryExpenses[name] || 0) + t.amount;
      });

    const topCategorias = Object.entries(categoryExpenses)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, spent]) => ({ name, spent }));

    const installmentsMonthlyTotal = (installmentPlans || [])
      .filter((p) => p.paidInstallments < p.installmentsCount)
      .reduce(
        (sum, p) =>
          sum +
          computeInstallmentAmount(
            p.totalAmount,
            p.installmentsCount,
            p.interestRatePercent || 0
          ).installmentAmount,
        0
      );

    return {
      balance,
      totalIngresos,
      totalGastos,
      cuentasPendientes: totalCuentas,
      dollarRate,
      topCategorias,
      categories: (categorias || []).map((c) => ({ id: c.id, name: c.name })),
      wallets: (wallets || []).map((w) => ({
        id: w.id,
        name: w.name,
        type: w.type,
        balance: w.balance,
        currency: w.currency,
      })),
      accounts: (accounts || []).map((a) => ({
        id: a.id,
        name: a.name,
        remaining: Math.max(0, a.amount - a.paidAmount),
        dueDate: a.dueDate,
      })),
      savingsGoals: (savingsGoals || []).map((g) => ({
        id: g.id,
        title: g.title,
        currentAmount: g.currentAmount,
        targetAmount: g.targetAmount,
        currency: g.currency,
      })),
      installmentsMonthlyTotal,
    };
  };

  const handleConfirmProposal = async (proposal: CopilotActionProposal) => {
    if (!firestore || !user) return;
    setActionStates((prev) => ({ ...prev, [proposal.proposalId]: 'executing' }));
    try {
      if (proposal.kind === 'create_transaction') {
        const p = proposal.payload;
        const txRef = doc(collection(firestore, 'users', user.uid, 'transactions'));
        const fxNotes = encodeTransactionFxNotes(p.originalAmount, p.currency, p.exchangeRate);
        const txDoc: Record<string, unknown> = {
          type: p.type,
          amount: p.amountArs,
          currency: p.currency,
          description: p.description,
          date: p.date || Date.now(),
          source: 'copilot',
          createdAt: Date.now(),
        };
        if (p.categoryId) txDoc.categoryId = p.categoryId;
        if (p.walletId) txDoc.walletId = p.walletId;
        if (fxNotes) txDoc.notes = fxNotes;

        if (p.walletId) {
          const walletRef = doc(firestore, 'users', user.uid, 'wallets', p.walletId);
          await runTransaction(firestore, async (tx) => {
            const wSnap = await tx.get(walletRef);
            if (wSnap.exists()) {
              const curBal = Number((wSnap.data() as WalletAccount).balance) || 0;
              const delta = p.type === 'ingreso' ? p.amountArs : -p.amountArs;
              tx.update(walletRef, { balance: curBal + delta });
            }
            tx.set(txRef, txDoc);
          });
        } else {
          await addDoc(collection(firestore, 'users', user.uid, 'transactions'), txDoc);
        }

        toast({
          title: 'Acción confirmada',
          description: `Se registró "${p.description}" en Clarity.`,
        });
      } else if (proposal.kind === 'create_goal') {
        const g = proposal.payload;
        await addDoc(collection(firestore, 'users', user.uid, 'savingsGoals'), {
          title: g.title,
          targetAmount: g.targetAmount,
          currentAmount: g.currentAmount,
          currency: g.currency,
          ...(g.deadline ? { deadline: g.deadline } : {}),
          createdAt: Date.now(),
        });
        toast({
          title: 'Meta creada',
          description: `Meta "${g.title}" agregada correctamente.`,
        });
      }
      setActionStates((prev) => ({ ...prev, [proposal.proposalId]: 'confirmed' }));
    } catch (err) {
      console.error('Error ejecutando acción propuesta por Copilot:', err);
      toast({
        title: 'No se pudo ejecutar la acción',
        description: err instanceof Error ? err.message : 'Intenta nuevamente.',
        variant: 'destructive',
      });
      setActionStates((prev) => ({ ...prev, [proposal.proposalId]: 'pending' }));
    }
  };

  const handleCancelProposal = (proposalId: string) => {
    setActionStates((prev) => ({ ...prev, [proposalId]: 'cancelled' }));
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputMessage).trim();
    if (!text || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInputMessage('');
    setIsLoading(true);

    try {
      const res = await fetchWithFirebaseAuth('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          snapshot: buildSnapshot(),
        }),
      });
      const json = (await res.json()) as CopilotApiResponse & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Error consultando Copilot.');
      }

      const proposals = Array.isArray(json.proposedActions) ? json.proposedActions : [];
      if (proposals.length > 0) {
        setActionStates((prev) => {
          const updated = { ...prev };
          for (const pr of proposals) {
            if (!updated[pr.proposalId]) updated[pr.proposalId] = 'pending';
          }
          return updated;
        });
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `model-${Date.now()}`,
          role: 'model',
          content: json.reply || 'No pude generar una respuesta.',
          timestamp: Date.now(),
          toolsUsed: json.toolsUsed,
          proposedActions: proposals,
        },
      ]);
    } catch (err) {
      console.error('Error enviando mensaje a Clarity AI:', err);
      setMessages((prev) => [
        ...prev,
        {
          id: `error-${Date.now()}`,
          role: 'model',
          content: 'Lo siento, tuve un problema al procesar tu solicitud. Por favor intenta nuevamente.',
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  if (!user) return null;

  return (
    <>
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-primary-foreground shadow-xl transition-all duration-300 hover:scale-105 hover:shadow-2xl focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          aria-label="Abrir Asistente Clarity AI"
        >
          <Sparkles className="h-5 w-5 animate-pulse" />
          <span className="text-sm font-semibold hidden sm:inline">Clarity AI</span>
          <Badge variant="secondary" className="bg-primary-foreground/20 text-primary-foreground text-xs px-1.5 py-0.2">
            v2 Tools
          </Badge>
        </button>
      )}

      {isOpen && (
        <div className="fixed bottom-4 right-4 z-50 flex h-[600px] w-[95vw] max-w-[430px] flex-col rounded-2xl border bg-card shadow-2xl overflow-hidden transition-all duration-300 animate-in fade-in slide-in-from-bottom-5">
          <div className="flex items-center justify-between border-b bg-primary px-4 py-3 text-primary-foreground">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-foreground/20">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-semibold text-sm leading-none">Clarity AI Copilot v2</h3>
                <p className="text-[11px] text-primary-foreground/80 mt-0.5">
                  Consultas en vivo y acciones con confirmación
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(false)}
                className="h-8 w-8 text-primary-foreground hover:bg-primary-foreground/20"
              >
                <Minimize2 className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(false)}
                className="h-8 w-8 text-primary-foreground hover:bg-primary-foreground/20"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((msg) => (
              <div key={msg.id} className="space-y-2">
                <div className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {msg.role === 'model' && (
                    <div className="flex h-7 w-7 shrink-0 select-none items-center justify-center rounded-full bg-primary/10 text-primary mt-0.5">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}
                  <div
                    className={`rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed max-w-[85%] space-y-2 ${
                      msg.role === 'user'
                        ? 'bg-primary text-primary-foreground rounded-tr-none'
                        : 'bg-muted/80 text-foreground rounded-tl-none border'
                    }`}
                  >
                    {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                      <div className="flex flex-wrap gap-1 pb-1 border-b border-border/50">
                        {msg.toolsUsed.map((t) => (
                          <Badge key={t} variant="secondary" className="text-[10px] gap-1 font-normal">
                            <Wrench className="h-2.5 w-2.5" />
                            {t}
                          </Badge>
                        ))}
                      </div>
                    )}
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  </div>
                  {msg.role === 'user' && (
                    <div className="flex h-7 w-7 shrink-0 select-none items-center justify-center rounded-full bg-primary text-primary-foreground mt-0.5 text-xs">
                      <UserIcon className="h-4 w-4" />
                    </div>
                  )}
                </div>

                {msg.proposedActions &&
                  msg.proposedActions.map((proposal) => {
                    const state = actionStates[proposal.proposalId] || 'pending';
                    return (
                      <div
                        key={proposal.proposalId}
                        className="ml-9 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-primary">{proposal.title}</span>
                          {state === 'confirmed' && (
                            <Badge variant="secondary" className="text-[10px] text-emerald-700 bg-emerald-500/15">
                              Ejecutada
                            </Badge>
                          )}
                          {state === 'cancelled' && (
                            <Badge variant="outline" className="text-[10px]">
                              Cancelada
                            </Badge>
                          )}
                        </div>
                        <p className="text-muted-foreground">{proposal.summary}</p>
                        {state === 'pending' && (
                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              size="sm"
                              className="h-7 text-xs gap-1"
                              onClick={() => void handleConfirmProposal(proposal)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Confirmar y Ejecutar
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs gap-1"
                              onClick={() => handleCancelProposal(proposal.proposalId)}
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Cancelar
                            </Button>
                          </div>
                        )}
                        {state === 'executing' && (
                          <div className="flex items-center gap-1.5 text-primary">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Guardando en Clarity...</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-2.5 justify-start items-center">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="rounded-2xl bg-muted/80 px-4 py-2 text-xs text-muted-foreground flex items-center gap-2 border">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  <span>Consultando tus herramientas y finanzas...</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="border-t bg-muted/20 px-3 py-2 overflow-x-auto flex gap-1.5 no-scrollbar">
            {QUICK_QUESTIONS.map((q, idx) => (
              <button
                key={idx}
                onClick={() => void handleSendMessage(q)}
                disabled={isLoading}
                className="whitespace-nowrap rounded-full border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="border-t p-3 bg-card">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage();
              }}
              className="flex items-center gap-2"
            >
              <Input
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                placeholder="Pregúntale algo o pídele una acción a Clarity..."
                className="h-10 text-xs sm:text-sm"
                disabled={isLoading}
              />
              <Button type="submit" size="icon" disabled={isLoading || !inputMessage.trim()} className="h-10 w-10 shrink-0">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
