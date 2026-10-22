'use client';

import { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Sparkles,
  MessageSquare,
  X,
  Send,
  Loader2,
  Bot,
  User as UserIcon,
  HelpCircle,
  Minimize2,
} from 'lucide-react';
import { askClarityCopilot } from '@/ai/flows/clarity-chat';
import { useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import { Transaction, Categoria, Account, SavingsGoal } from '@/lib/definitions';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: number;
}

const QUICK_QUESTIONS = [
  '¿Cómo evalúas mi salud financiera este mes?',
  '¿En qué categoría tengo mayores gastos?',
  '¿Cuál es la mejor estrategia para pagar mis deudas?',
  '¿Puedo permitirme un gasto imprevisto de $50.000?',
];

export function ClarityCopilot() {
  const { user } = useUser();
  const firestore = useFirestore();

  const [isOpen, setIsOpen] = useState(false);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      content:
        '¡Hola! Soy **Clarity AI**, tu copiloto financiero inteligente. Puedo analizar tus gastos, simular compras, optimizar tus deudas o ayudarte a cumplir tus metas. ¿En qué te puedo asesorar hoy?',
      timestamp: Date.now(),
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Queries to collect current context for the AI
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
    return query(collection(firestore, 'users', user.uid, 'accounts'), where('status', '==', 'pendiente'));
  }, [firestore, user]);
  const { data: accounts } = useCollection<Account>(accountsQuery);

  const goalsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'users', user.uid, 'savingsGoals');
  }, [firestore, user]);
  const { data: savingsGoals } = useCollection<SavingsGoal>(goalsQuery);

  // Auto-scroll when messages change
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputMessage).trim();
    if (!text || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputMessage('');
    setIsLoading(true);

    try {
      // Build financial context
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

      const topCats = Object.entries(categoryExpenses)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, val]) => `${name} ($${val})`);

      const goalsList = (savingsGoals || []).map(
        (g) => `${g.title} (${g.currentAmount} / ${g.targetAmount})`
      );

      const conversationHistory = [...messages, userMsg].map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const reply = await askClarityCopilot({
        messages: conversationHistory,
        context: {
          balance,
          totalIngresos,
          totalGastos,
          cuentasPendientes: totalCuentas,
          topCategorias: topCats,
          savingsGoals: goalsList,
        },
      });

      const assistantMsg: ChatMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        content: reply,
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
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
      {/* Floating Toggle Button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-primary-foreground shadow-xl transition-all duration-300 hover:scale-105 hover:shadow-2xl focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          aria-label="Abrir Asistente Clarity AI"
        >
          <Sparkles className="h-5 w-5 animate-pulse" />
          <span className="text-sm font-semibold hidden sm:inline">Clarity AI</span>
          <Badge variant="secondary" className="bg-primary-foreground/20 text-primary-foreground text-xs px-1.5 py-0.2">
            Beta
          </Badge>
        </button>
      )}

      {/* Floating Chat Window */}
      {isOpen && (
        <div className="fixed bottom-4 right-4 z-50 flex h-[580px] w-[95vw] max-w-[420px] flex-col rounded-2xl border bg-card shadow-2xl overflow-hidden transition-all duration-300 animate-in fade-in slide-in-from-bottom-5">
          {/* Header */}
          <div className="flex items-center justify-between border-b bg-primary px-4 py-3 text-primary-foreground">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-foreground/20">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-semibold text-sm leading-none">Clarity AI Copilot</h3>
                <p className="text-[11px] text-primary-foreground/80 mt-0.5">Asesor financiero en tiempo real</p>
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

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'model' && (
                  <div className="flex h-7 w-7 shrink-0 select-none items-center justify-center rounded-full bg-primary/10 text-primary mt-0.5">
                    <Bot className="h-4 w-4" />
                  </div>
                )}
                <div
                  className={`rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed max-w-[85%] ${
                    msg.role === 'user'
                      ? 'bg-primary text-primary-foreground rounded-tr-none'
                      : 'bg-muted/80 text-foreground rounded-tl-none border'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                </div>
                {msg.role === 'user' && (
                  <div className="flex h-7 w-7 shrink-0 select-none items-center justify-center rounded-full bg-primary text-primary-foreground mt-0.5 text-xs">
                    <UserIcon className="h-4 w-4" />
                  </div>
                )}
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-2.5 justify-start items-center">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="rounded-2xl bg-muted/80 px-4 py-2 text-xs text-muted-foreground flex items-center gap-2 border">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  <span>Analizando tus finanzas...</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Suggestions Chips */}
          <div className="border-t bg-muted/20 px-3 py-2 overflow-x-auto flex gap-1.5 no-scrollbar">
            {QUICK_QUESTIONS.map((q, idx) => (
              <button
                key={idx}
                onClick={() => handleSendMessage(q)}
                disabled={isLoading}
                className="whitespace-nowrap rounded-full border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input Footer */}
          <div className="border-t p-3 bg-card">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="flex items-center gap-2"
            >
              <Input
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                placeholder="Pregúntale algo a Clarity..."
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

