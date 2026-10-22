"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useFirestore, useUser } from "@/firebase";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, updateDoc } from "firebase/firestore";
import { addDays, addMonths, format } from "date-fns";
import { es } from "date-fns/locale";
import { Categoria } from "@/lib/definitions";
import { useToast } from "@/hooks/use-toast";
import { RotateCw, Play, Trash2, Calendar, Loader2 } from "lucide-react";

export type RecurringTransaction = {
  id: string;
  description: string;
  amount: number;
  type: "ingreso" | "gasto";
  cadence: "mensual" | "semanal";
  nextDate: number;
  categoryId?: string;
};

interface RecurringTransactionsProps {
  categorias?: Categoria[];
  userId?: string;
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(amount);
};

export function RecurringTransactions({ categorias = [], userId }: RecurringTransactionsProps) {
  const firestore = useFirestore();
  const { user } = useUser();
  const effectiveUserId = userId || user?.uid;
  const { toast } = useToast();

  const [items, setItems] = useState<RecurringTransaction[]>([]);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<"ingreso" | "gasto">("gasto");
  const [cadence, setCadence] = useState<"mensual" | "semanal">("mensual");
  const [categoryId, setCategoryId] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  useEffect(() => {
    if (!firestore || !effectiveUserId) return;
    const ref = collection(firestore, "users", effectiveUserId, "recurringTransactions");
    const q = query(ref, orderBy("nextDate", "asc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setItems(
        snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<RecurringTransaction, "id">),
        })) as RecurringTransaction[]
      );
    });
    return () => unsubscribe();
  }, [firestore, effectiveUserId]);

  // Motor para procesar transacciones recurrentes que ya vencieron
  const processDueItems = useCallback(async () => {
    if (!firestore || !effectiveUserId || items.length === 0) return;
    setIsProcessing(true);
    const now = Date.now();
    let appliedCount = 0;

    try {
      for (const item of items) {
        if (item.nextDate <= now) {
          // 1. Crear la transacción real
          const transRef = collection(firestore, "users", effectiveUserId, "transactions");
          await addDoc(transRef, {
            type: item.type,
            amount: item.amount,
            description: `${item.description} (Recurrente)`,
            date: item.nextDate,
            ...(item.type === "gasto" && item.categoryId ? { categoryId: item.categoryId } : {}),
          });

          // 2. Calcular la próxima fecha
          const nextDateObj =
            item.cadence === "semanal"
              ? addDays(new Date(item.nextDate), 7)
              : addMonths(new Date(item.nextDate), 1);

          // 3. Actualizar la recurrencia
          const recRef = doc(firestore, "users", effectiveUserId, "recurringTransactions", item.id);
          await updateDoc(recRef, {
            nextDate: nextDateObj.getTime(),
          });

          appliedCount++;
        }
      }

      if (appliedCount > 0) {
        toast({
          title: "Transacciones recurrentes aplicadas",
          description: `Se registraron automáticamente ${appliedCount} transacción(es) correspondiente(s) a este ciclo.`,
        });
      }
    } catch (err) {
      console.error("Error al procesar transacciones recurrentes:", err);
    } finally {
      setIsProcessing(false);
    }
  }, [firestore, effectiveUserId, items, toast]);

  // Verificar automáticamente al cargar la lista
  useEffect(() => {
    if (items.some((i) => i.nextDate <= Date.now())) {
      processDueItems();
    }
  }, [items, processDueItems]);

  const addItem = async () => {
    if (!firestore || !effectiveUserId || !description.trim()) return;
    setIsAdding(true);
    try {
      await addDoc(collection(firestore, "users", effectiveUserId, "recurringTransactions"), {
        description: description.trim(),
        amount: Math.max(0, Number(amount) || 0),
        type,
        cadence,
        nextDate: Date.now(),
        ...(type === "gasto" && categoryId ? { categoryId } : {}),
      });
      setDescription("");
      setAmount("");
      setType("gasto");
      setCadence("mensual");
      setCategoryId("");
      toast({
        title: "Recurrencia guardada",
        description: "Se programó la transacción automática periódica.",
      });
    } finally {
      setIsAdding(false);
    }
  };

  const deleteItem = async (id: string) => {
    if (!firestore || !effectiveUserId) return;
    await deleteDoc(doc(firestore, "users", effectiveUserId, "recurringTransactions", id));
    toast({
      title: "Recurrencia eliminada",
      description: "Ya no se generarán transacciones automáticas para este concepto.",
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RotateCw className="h-5 w-5 text-primary" />
            <CardTitle>Transacciones Recurrentes Automáticas</CardTitle>
          </div>
          {items.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={isProcessing}
              onClick={processDueItems}
              title="Verificar y procesar ciclos vencidos"
            >
              {isProcessing ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Play className="mr-2 h-4 w-4 text-emerald-600" />
              )}
              Verificar Vencidos
            </Button>
          )}
        </div>
        <CardDescription>
          Programa gastos o ingresos fijos (alquiler, sueldo, suscripciones). El sistema los creará
          automáticamente en tus transacciones al llegar la fecha.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 rounded-lg border p-4 bg-muted/20">
          <div className="grid gap-2">
            <Label>Descripción</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej: Alquiler, Spotify, Sueldo mensual"
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div>
              <Label>Monto</Label>
              <Input
                type="number"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Ej: 50000"
              />
            </div>
            <div>
              <Label>Frecuencia</Label>
              <select
                value={cadence}
                onChange={(e) => setCadence(e.target.value as "mensual" | "semanal")}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm"
              >
                <option value="mensual">Mensual</option>
                <option value="semanal">Semanal</option>
              </select>
            </div>
            <div>
              <Label>Tipo de Movimiento</Label>
              <div className="flex gap-1 h-10 items-center">
                <Button
                  type="button"
                  size="sm"
                  variant={type === "gasto" ? "default" : "outline"}
                  className="flex-1"
                  onClick={() => setType("gasto")}
                >
                  Gasto
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={type === "ingreso" ? "default" : "outline"}
                  className="flex-1"
                  onClick={() => setType("ingreso")}
                >
                  Ingreso
                </Button>
              </div>
            </div>
          </div>

          {type === "gasto" && categorias.length > 0 && (
            <div className="grid gap-2">
              <Label>Categoría Asignada (Opcional)</Label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm"
              >
                <option value="">Selecciona una categoría</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <Button onClick={addItem} className="w-full" disabled={isAdding || !description.trim()}>
            {isAdding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCw className="mr-2 h-4 w-4" />}
            Guardar Recurrencia
          </Button>
        </div>

        {items.length ? (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">
              Recurrencias Activas ({items.length})
            </h4>
            {items.map((item) => {
              const cat = categorias.find((c) => c.id === item.categoryId);
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border p-3 text-sm bg-card shadow-sm hover:border-primary/40 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="font-medium">{item.description}</p>
                      <Badge variant={item.type === "ingreso" ? "default" : "secondary"}>
                        {item.type}
                      </Badge>
                      <Badge variant="outline" className="capitalize">
                        {item.cadence}
                      </Badge>
                      {cat && (
                        <Badge variant="outline" className="text-xs text-muted-foreground">
                          {cat.name}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {formatCurrency(item.amount)}
                      </span>
                      <span>·</span>
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        Próximo ciclo: {format(new Date(item.nextDate), "dd 'de' MMMM, yyyy", { locale: es })}
                      </span>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => deleteItem(item.id)}
                    title="Eliminar recurrencia"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground text-center py-4">
            No tienes transacciones recurrentes configuradas.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
