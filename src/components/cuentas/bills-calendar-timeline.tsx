'use client';

import React, { useState, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Account, RecurringTransaction, ScheduledInstallment } from '@/lib/definitions';
import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  startOfToday,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  format,
  isToday,
  addDays,
  isAfter,
  isBefore,
} from 'date-fns';
import { es } from 'date-fns/locale';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  Receipt,
  Sparkles,
  ArrowRight,
} from 'lucide-react';

interface BillsCalendarTimelineProps {
  accounts: Account[];
  recurring?: RecurringTransaction[];
  scheduledInstallments?: ScheduledInstallment[];
  onPayAccount?: (account: Account) => void;
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
};

export function BillsCalendarTimeline({
  accounts,
  recurring = [],
  scheduledInstallments = [],
  onPayAccount,
}: BillsCalendarTimelineProps) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());

  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(monthStart);
  const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 }); // Comienza en Lunes
  const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });

  const calendarDays = useMemo(() => {
    return eachDayOfInterval({ start: calendarStart, end: calendarEnd });
  }, [calendarStart, calendarEnd]);

  // Mapeo de cuentas por día
  const accountsByDay = useMemo(() => {
    const map = new Map<string, Account[]>();
    accounts.forEach((acc) => {
      const dateKey = format(new Date(acc.dueDate), 'yyyy-MM-dd');
      const list = map.get(dateKey) || [];
      list.push(acc);
      map.set(dateKey, list);
    });
    return map;
  }, [accounts]);

  // Mapeo de recurrentes por día
  const recurringByDay = useMemo(() => {
    const map = new Map<string, RecurringTransaction[]>();
    recurring.forEach((rec) => {
      const dateKey = format(new Date(rec.nextDate), 'yyyy-MM-dd');
      const list = map.get(dateKey) || [];
      list.push(rec);
      map.set(dateKey, list);
    });
    return map;
  }, [recurring]);

  // Mapeo de cuotas de tarjeta impagas por día
  const installmentsByDay = useMemo(() => {
    const map = new Map<string, ScheduledInstallment[]>();
    scheduledInstallments.forEach((inst) => {
      if (inst.isPaid) return;
      const dateKey = format(new Date(inst.dueDate), 'yyyy-MM-dd');
      const list = map.get(dateKey) || [];
      list.push(inst);
      map.set(dateKey, list);
    });
    return map;
  }, [scheduledInstallments]);

  // Resumen de la semana actual
  const today = useMemo(() => startOfToday(), []);
  const next7DaysEnd = useMemo(() => addDays(today, 7), [today]);

  const thisWeekDueAccounts = useMemo(() => {
    return accounts.filter((acc) => {
      if (acc.status === 'pagada' || (acc.paidAmount >= acc.amount)) return false;
      const due = new Date(acc.dueDate);
      return (isAfter(due, today) || isSameDay(due, today)) && isBefore(due, next7DaysEnd);
    });
  }, [accounts, today, next7DaysEnd]);

  const thisWeekInstallments = useMemo(() => {
    return scheduledInstallments.filter((inst) => {
      if (inst.isPaid) return false;
      const due = new Date(inst.dueDate);
      return (isAfter(due, today) || isSameDay(due, today)) && isBefore(due, next7DaysEnd);
    });
  }, [scheduledInstallments, today, next7DaysEnd]);

  const thisWeekDueTotal = useMemo(() => {
    const billsSum = thisWeekDueAccounts.reduce(
      (sum, acc) => sum + Math.max(0, acc.amount - acc.paidAmount),
      0
    );
    const instSum = thisWeekInstallments.reduce((sum, inst) => sum + inst.amount, 0);
    return billsSum + instSum;
  }, [thisWeekDueAccounts, thisWeekInstallments]);

  // Cuentas del día seleccionado
  const selectedDayKey = format(selectedDay, 'yyyy-MM-dd');
  const selectedDayAccounts = accountsByDay.get(selectedDayKey) || [];
  const selectedDayRecurring = recurringByDay.get(selectedDayKey) || [];
  const selectedDayInstallments = installmentsByDay.get(selectedDayKey) || [];

  const handlePrevMonth = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  return (
    <Card className="border-border/60 overflow-hidden shadow-sm">
      <CardHeader className="pb-3 border-b border-border/40">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                <CalendarIcon className="h-4 w-4" />
              </div>
              <CardTitle className="text-base sm:text-lg font-semibold tracking-tight">
                Calendario de Vencimientos y Compromisos
              </CardTitle>
            </div>
            <CardDescription className="text-xs">
              Anticipa qué días vencen tus cuentas para nunca pagar intereses por mora.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" className="h-8 w-8" onClick={handlePrevMonth}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-sm font-semibold capitalize min-w-32 text-center">
              {format(currentDate, 'MMMM yyyy', { locale: es })}
            </span>
            <Button variant="outline" size="icon" className="h-8 w-8" onClick={handleNextMonth}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Banner de Esta Semana */}
        {(thisWeekDueAccounts.length > 0 || thisWeekInstallments.length > 0) && (
          <div className="mt-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
              <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                <strong>Atención:</strong> Esta semana vencen{' '}
                {thisWeekDueAccounts.length > 0 && (
                  <>
                    <strong>{thisWeekDueAccounts.length} cuentas</strong>
                    {thisWeekInstallments.length > 0 ? ' y ' : ' '}
                  </>
                )}
                {thisWeekInstallments.length > 0 && (
                  <>
                    <strong>{thisWeekInstallments.length} cuotas</strong>{' '}
                  </>
                )}
                por un total de <strong>{formatCurrency(thisWeekDueTotal)}</strong>.
              </span>
            </div>
            <span className="text-amber-700 dark:text-amber-300 font-medium shrink-0">
              Próximos 7 días
            </span>
          </div>
        )}
      </CardHeader>

      <CardContent className="p-4 space-y-4">
        {/* Cabecera de días de la semana */}
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-muted-foreground pb-1">
          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
            <div key={d} className="py-1">
              {d}
            </div>
          ))}
        </div>

        {/* Cuadrícula de días del mes */}
        <div className="grid grid-cols-7 gap-1.5">
          {calendarDays.map((day, idx) => {
            const isCurrentMonth = isSameMonth(day, monthStart);
            const isCurrentDay = isToday(day);
            const isSelected = isSameDay(day, selectedDay);
            const dateKey = format(day, 'yyyy-MM-dd');

            const dayAccounts = accountsByDay.get(dateKey) || [];
            const dayRecurring = recurringByDay.get(dateKey) || [];
            const dayInstallments = installmentsByDay.get(dateKey) || [];

            const pendingCount =
              dayAccounts.filter((a) => a.status === 'pendiente' && a.paidAmount < a.amount)
                .length + dayInstallments.length;
            const paidCount = dayAccounts.filter(
              (a) => a.status === 'pagada' || a.paidAmount >= a.amount
            ).length;

            return (
              <div
                key={idx}
                onClick={() => setSelectedDay(day)}
                className={`min-h-20 sm:min-h-24 p-1.5 rounded-lg border text-left cursor-pointer transition-all flex flex-col justify-between ${
                  !isCurrentMonth
                    ? 'opacity-35 bg-muted/10 border-transparent'
                    : isSelected
                    ? 'border-primary ring-2 ring-primary/20 bg-primary/5'
                    : 'border-border/60 bg-card hover:bg-muted/30'
                } ${isCurrentDay ? 'border-primary/60 font-bold' : ''}`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-full ${
                      isCurrentDay
                        ? 'bg-primary text-primary-foreground font-bold'
                        : isSelected
                        ? 'text-primary font-bold'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {format(day, 'd')}
                  </span>

                  {pendingCount > 0 && (
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  )}
                </div>

                {/* Badges de Cuentas */}
                <div className="space-y-1 mt-1 overflow-hidden">
                  {dayAccounts.slice(0, 2).map((acc) => {
                    const isPaid = acc.status === 'pagada' || acc.paidAmount >= acc.amount;
                    return (
                      <div
                        key={acc.id}
                        className={`text-[10px] px-1 py-0.5 rounded truncate font-medium ${
                          isPaid
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            : 'bg-red-500/15 text-red-700 dark:text-red-400'
                        }`}
                        title={`${acc.name}: ${formatCurrency(acc.amount)}`}
                      >
                        {acc.name}
                      </div>
                    );
                  })}

                  {dayAccounts.length > 2 && (
                    <div className="text-[9px] text-muted-foreground font-medium pl-1">
                      +{dayAccounts.length - 2} más
                    </div>
                  )}

                  {dayRecurring.length > 0 && dayAccounts.length === 0 && (
                    <div className="text-[10px] px-1 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 truncate">
                      {dayRecurring[0].description}
                    </div>
                  )}

                  {dayInstallments.slice(0, 1).map((inst) => (
                    <div
                      key={`${inst.planId}-${inst.installmentNumber}`}
                      className="text-[10px] px-1 py-0.5 rounded bg-violet-500/15 text-violet-700 dark:text-violet-300 truncate font-medium"
                      title={`${inst.cardName} · ${inst.description} (${inst.installmentNumber}/${inst.totalInstallments}): ${formatCurrency(inst.amount)}`}
                    >
                      {inst.description} {inst.installmentNumber}/{inst.totalInstallments}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Detalle del Día Seleccionado */}
        <div className="mt-4 pt-4 border-t border-border/40">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <CalendarIcon className="h-4 w-4 text-primary" />
              Compromisos del {format(selectedDay, "EEEE d 'de' MMMM", { locale: es })}
            </h4>
            <Badge variant="outline" className="text-xs">
              {selectedDayAccounts.length + selectedDayRecurring.length + selectedDayInstallments.length} registros
            </Badge>
          </div>

          {selectedDayAccounts.length === 0 &&
          selectedDayRecurring.length === 0 &&
          selectedDayInstallments.length === 0 ? (
            <p className="text-xs text-muted-foreground italic py-3 text-center">
              No hay vencimientos de cuentas, cuotas ni débitos programados para este día.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {selectedDayAccounts.map((acc) => {
                const isPaid = acc.status === 'pagada' || acc.paidAmount >= acc.amount;
                const remaining = Math.max(0, acc.amount - acc.paidAmount);

                return (
                  <div
                    key={acc.id}
                    className={`p-3 rounded-lg border flex items-center justify-between gap-3 ${
                      isPaid
                        ? 'bg-emerald-500/5 border-emerald-500/20'
                        : 'bg-card border-border/70'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <CreditCard className="h-3.5 w-3.5 text-muted-foreground" />
                        {acc.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Total: <strong>{formatCurrency(acc.amount)}</strong>
                        {!isPaid && ` · Saldo: ${formatCurrency(remaining)}`}
                      </p>
                    </div>

                    <div>
                      {isPaid ? (
                        <Badge variant="outline" className="text-emerald-600 border-emerald-500/30 text-[11px] gap-1">
                          <CheckCircle2 className="h-3 w-3" />
                          Pagada
                        </Badge>
                      ) : onPayAccount ? (
                        <Button
                          size="sm"
                          className="h-7 text-xs gap-1"
                          onClick={() => onPayAccount(acc)}
                        >
                          Abonar
                        </Button>
                      ) : (
                        <Badge variant="destructive" className="text-[11px]">
                          Pendiente
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}

              {selectedDayRecurring.map((rec) => (
                <div
                  key={rec.id}
                  className="p-3 rounded-lg border bg-amber-500/5 border-amber-500/20 flex items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Receipt className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                      {rec.description} (Débito Programado)
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {rec.type === 'gasto' ? 'Gasto periódico' : 'Ingreso periódico'}:{' '}
                      <strong>{formatCurrency(rec.amount)}</strong>
                    </p>
                  </div>
                  <Badge variant="outline" className="text-amber-600 border-amber-500/30 text-[11px]">
                    Recurrente
                  </Badge>
                </div>
              ))}

              {selectedDayInstallments.map((inst) => (
                <div
                  key={`${inst.planId}-${inst.installmentNumber}`}
                  className="p-3 rounded-lg border bg-violet-500/5 border-violet-500/20 flex items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                      {inst.description} (Cuota {inst.installmentNumber}/{inst.totalInstallments})
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {inst.cardName} · Monto: <strong>{formatCurrency(inst.amount)}</strong>
                    </p>
                  </div>
                  <Badge variant="outline" className="text-violet-600 border-violet-500/30 text-[11px]">
                    Tarjeta
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

