'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useFirestore, useUser } from '@/firebase';
import { collection, onSnapshot } from 'firebase/firestore';
import { Account, Transaction, AppNotification } from '@/lib/definitions';
import {
  Bell,
  BellRing,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Calendar,
  Sparkles,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import Link from 'next/link';
import {
  getBrowserNotificationPermission,
  isBrowserNotificationSupported,
  isPushAlertsEnabled,
  requestBrowserNotificationPermission,
  sendClarityBrowserNotification,
  setPushAlertsEnabled,
} from '@/lib/browser-notifications';
import { useToast } from '@/hooks/use-toast';

export function NotificationsPopover() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [isOpen, setIsOpen] = useState(false);
  const [pushEnabled, setPushEnabled] = useState<boolean>(() => isPushAlertsEnabled());
  const pushSupported = isBrowserNotificationSupported();

  // Escuchar cuentas por pagar
  useEffect(() => {
    if (!firestore || !user?.uid) return;
    const unsub = onSnapshot(collection(firestore, 'users', user.uid, 'accounts'), (snap) => {
      setAccounts(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Account)));
    });
    return () => unsub();
  }, [firestore, user?.uid]);

  // Escuchar transacciones
  useEffect(() => {
    if (!firestore || !user?.uid) return;
    const unsub = onSnapshot(collection(firestore, 'users', user.uid, 'transactions'), (snap) => {
      setTransactions(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Transaction)));
    });
    return () => unsub();
  }, [firestore, user?.uid]);

  // Generar notificaciones proactivas en tiempo real
  const dynamicNotifications: AppNotification[] = useMemo(() => {
    const list: AppNotification[] = [];
    const now = Date.now();
    const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

    // 1. Alertas de cuentas próximas a vencer (< 72hs) o vencidas
    accounts
      .filter((acc) => acc.status === 'pendiente' && acc.amount > acc.paidAmount)
      .forEach((acc, index) => {
        const accKey = acc.id || `acc_${acc.name || 'deuda'}_${index}`;
        const timeDiff = acc.dueDate - now;
        const isOverdue = timeDiff < 0;
        const isDueSoon = timeDiff > 0 && timeDiff <= THREE_DAYS_MS;

        if (isOverdue) {
          list.push({
            id: `overdue_${accKey}`,
            type: 'debt_due',
            title: `Cuenta Vencida: ${acc.name}`,
            message: `El plazo venció. Saldo pendiente: $${(acc.amount - acc.paidAmount).toLocaleString('es-AR')}.`,
            date: acc.dueDate,
            read: readIds.has(`overdue_${accKey}`),
            actionUrl: '/cuentas',
            priority: 'high',
          });
        } else if (isDueSoon) {
          const daysLeft = Math.ceil(timeDiff / (24 * 60 * 60 * 1000));
          list.push({
            id: `duesoon_${accKey}`,
            type: 'debt_due',
            title: `Vence en ${daysLeft} ${daysLeft === 1 ? 'día' : 'días'}: ${acc.name}`,
            message: `Quedan $${(acc.amount - acc.paidAmount).toLocaleString('es-AR')} por abonar.`,
            date: acc.dueDate,
            read: readIds.has(`duesoon_${accKey}`),
            actionUrl: '/cuentas',
            priority: 'normal',
          });
        }
      });

    // 2. Alertas de Presupuesto / Regla 50/30/20
    const totalGastos = transactions
      .filter((t) => t.type === 'gasto')
      .reduce((s, t) => s + t.amount, 0);

    const totalIngresos = transactions
      .filter((t) => t.type === 'ingreso')
      .reduce((s, t) => s + t.amount, 0);

    if (totalIngresos > 0 && totalGastos > totalIngresos * 0.85) {
      const burnRate = Math.round((totalGastos / totalIngresos) * 100);
      list.push({
        id: 'burn_rate_alert',
        type: 'budget_warning',
        title: 'Alerta de Consumo Elevado',
        message: `Has consumido el ${burnRate}% de tus ingresos este período. Considera frenar gastos no esenciales.`,
        date: now,
        read: readIds.has('burn_rate_alert'),
        actionUrl: '/',
        priority: 'high',
      });
    }

    // 3. Tip de Ahorro con IA
    if (list.length === 0) {
      list.push({
        id: 'clarity_all_good',
        type: 'bot_event',
        title: 'Finanzas al Día',
        message: 'No tienes vencimientos urgentes. ¡Excelente momento para sumar a tus metas de ahorro!',
        date: now,
        read: readIds.has('clarity_all_good'),
        actionUrl: '/deseos',
        priority: 'normal',
      });
    }

    return list;
  }, [accounts, transactions, readIds]);

  const unreadCount = dynamicNotifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!pushEnabled || getBrowserNotificationPermission() !== 'granted') return;
    dynamicNotifications
      .filter((n) => !n.read && n.priority === 'high')
      .slice(0, 3)
      .forEach((n) => {
        void sendClarityBrowserNotification({
          id: n.id,
          title: n.title,
          body: n.message,
          url: n.actionUrl || '/',
        });
      });
  }, [pushEnabled, dynamicNotifications]);

  const handleTogglePush = async () => {
    if (!pushSupported) return;
    if (pushEnabled) {
      setPushAlertsEnabled(false);
      setPushEnabled(false);
      toast({
        title: 'Alertas Push desactivadas',
        description: 'Seguirás viendo tus avisos en la campana de Clarity.',
      });
      return;
    }

    const permission = await requestBrowserNotificationPermission();
    if (permission === 'granted') {
      setPushAlertsEnabled(true);
      setPushEnabled(true);
      toast({
        title: 'Alertas Push activadas',
        description: 'Te avisaremos ante cuentas vencidas o consumo elevado.',
      });
    } else {
      toast({
        title: 'Permiso no concedido',
        description: 'Habilita las notificaciones para este sitio en tu navegador.',
        variant: 'destructive',
      });
    }
  };

  const handleMarkAllAsRead = () => {
    const allIds = new Set(readIds);
    dynamicNotifications.forEach((n) => allIds.add(n.id));
    setReadIds(allIds);
  };

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-9 w-9 rounded-full"
          aria-label="Notificaciones"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground animate-pulse">
              {unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent className="w-80 sm:w-96 p-0 shadow-lg" align="end">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold">Notificaciones Proactivas</h4>
            {unreadCount > 0 && (
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                {unreadCount} nuevas
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            {pushSupported && (
              <button
                type="button"
                onClick={handleTogglePush}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  pushEnabled
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                    : 'bg-muted/50 text-muted-foreground border-border hover:text-foreground'
                }`}
                title="Activar o desactivar notificaciones push del navegador"
              >
                <BellRing className="h-3 w-3" />
                <span>{pushEnabled ? 'Push On' : 'Push Off'}</span>
              </button>
            )}
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllAsRead}
                className="text-xs text-primary hover:underline font-medium"
              >
                Marcar leídas
              </button>
            )}
          </div>
        </div>

        <ScrollArea className="max-h-[350px]">
          <div className="divide-y">
            {dynamicNotifications.map((notif, index) => {
              const isHigh = notif.priority === 'high';
              return (
                <div
                  key={`${notif.id}_${index}`}
                  className={`p-3.5 text-xs transition-colors hover:bg-muted/30 ${
                    !notif.read ? 'bg-primary/5 font-medium' : ''
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 shrink-0">
                      {notif.type === 'debt_due' ? (
                        <AlertTriangle className={`h-4 w-4 ${isHigh ? 'text-destructive' : 'text-amber-500'}`} />
                      ) : notif.type === 'budget_warning' ? (
                        <TrendingUp className="h-4 w-4 text-destructive" />
                      ) : (
                        <Sparkles className="h-4 w-4 text-emerald-500" />
                      )}
                    </div>

                    <div className="flex-1 space-y-1">
                      <p className="font-semibold text-foreground text-xs leading-tight">
                        {notif.title}
                      </p>
                      <p className="text-muted-foreground text-[11px] leading-relaxed">
                        {notif.message}
                      </p>

                      {notif.actionUrl && (
                        <Link
                          href={notif.actionUrl}
                          onClick={() => setIsOpen(false)}
                          className="inline-flex items-center gap-1 text-[11px] text-primary font-medium hover:underline pt-0.5"
                        >
                          Ver detalles <ArrowRight className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}

