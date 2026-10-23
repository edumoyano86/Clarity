'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Download, Upload, FileSpreadsheet, Loader2, CheckCircle2, FileUp } from 'lucide-react';
import { Transaction, Categoria, Account } from '@/lib/definitions';
import { exportTransactionsToCsv, downloadCsv } from '@/lib/export-utils';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser } from '@/firebase';
import { collection, writeBatch, doc } from 'firebase/firestore';

interface DataImportExportProps {
  transactions?: Transaction[];
  categorias?: Categoria[];
  accounts?: Account[];
  userId?: string;
}

interface ParsedImportRow {
  date: number;
  dateStr: string;
  type: 'ingreso' | 'gasto' | 'pago';
  description: string;
  amount: number;
  categoryName?: string;
  categoryId?: string;
}

export function DataImportExport({
  transactions = [],
  categorias = [],
  accounts = [],
  userId,
}: DataImportExportProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user } = useUser();
  const effectiveUserId = userId || user?.uid;

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [fileName, setFileName] = useState('');

  const handleExportCsv = () => {
    if (transactions.length === 0) {
      toast({
        title: 'Sin datos',
        description: 'No hay transacciones registradas para exportar.',
      });
      return;
    }

    exportTransactionsToCsv(transactions, categorias, accounts);
    toast({
      title: 'Reporte generado',
      description: `Se descargó el archivo CSV con ${transactions.length} transacciones para Excel.`,
    });
  };

  const handleDownloadTemplate = () => {
    const headers = ['Fecha (YYYY-MM-DD)', 'Tipo (ingreso/gasto)', 'Descripcion', 'Monto', 'Categoria'];
    const sampleRows = [
      ['2026-10-15', 'ingreso', 'Cobro de Honorarios / Sueldo', 850000, 'Ingresos'],
      ['2026-10-16', 'gasto', 'Compra en Supermercado Coto', 64200, 'Alimentación y Super'],
      ['2026-10-18', 'gasto', 'Pago Factura de Electricidad', 18500, 'Servicios e Impuestos'],
      ['2026-10-20', 'gasto', 'Cena en Restaurante', 25000, 'Ocio y Salidas'],
    ];
    downloadCsv('clarity_plantilla_transacciones.csv', headers, sampleRows);
    toast({
      title: 'Plantilla descargada',
      description: 'Abre la plantilla en Excel, completa tus movimientos y súbela nuevamente.',
    });
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();

    reader.onload = (e) => {
      const text = (e.target?.result as string) || '';
      parseCsvContent(text);
    };

    reader.readAsText(file, 'utf-8');
    // Reset file input value
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const parseCsvContent = (content: string) => {
    // Remove BOM if present
    const cleanContent = content.replace(/^\uFEFF/, '').trim();
    const lines = cleanContent.split(/\r?\n/).filter((l) => l.trim().length > 0);

    if (lines.length <= 1) {
      toast({
        title: 'Archivo vacío',
        description: 'El archivo CSV no contiene registros válidos para importar.',
        variant: 'destructive',
      });
      return;
    }

    // Determine delimiter (; or ,)
    const firstLine = lines[0];
    const delimiter = firstLine.includes(';') ? ';' : ',';

    const categoryMap = new Map<string, string>();
    categorias.forEach((c) => {
      categoryMap.set(c.name.toLowerCase().trim(), c.id);
    });

    const parsed: ParsedImportRow[] = [];

    // Parse data lines skipping header
    for (let i = 1; i < lines.length; i++) {
      const rawLine = lines[i];
      // Regex to split by delimiter while ignoring delimiters inside quotes
      const regex = new RegExp(`(?:^|${delimiter})("(?:[^"]|"")*"|[^"${delimiter}]*)`, 'g');
      const matches: string[] = [];
      let match;
      while ((match = regex.exec(rawLine)) !== null) {
        let val = match[1] || '';
        if (val.startsWith('"') && val.endsWith('"')) {
          val = val.substring(1, val.length - 1).replace(/""/g, '"');
        }
        matches.push(val.trim());
      }

      if (matches.length < 3) continue;

      // Extract columns: [Fecha, Tipo, Descripcion, Monto, Categoria]
      const rawDate = matches[0];
      const rawType = matches[1]?.toLowerCase();
      const rawDesc = matches[2] || 'Sin descripción';
      const rawAmount = parseFloat(matches[3]?.replace(/[$.]/g, '').replace(',', '.') || '0');
      const rawCat = matches[4] || '';

      const parsedDate = new Date(rawDate);
      const timestamp = isNaN(parsedDate.getTime()) ? Date.now() : parsedDate.getTime();
      const type: 'ingreso' | 'gasto' | 'pago' =
        rawType === 'ingreso' || rawType === 'income'
          ? 'ingreso'
          : rawType === 'pago'
          ? 'pago'
          : 'gasto';

      const matchedCatId = rawCat ? categoryMap.get(rawCat.toLowerCase().trim()) : undefined;

      if (!isNaN(rawAmount) && rawAmount > 0) {
        parsed.push({
          date: timestamp,
          dateStr: isNaN(parsedDate.getTime()) ? new Date().toISOString().split('T')[0] : rawDate,
          type,
          description: rawDesc,
          amount: rawAmount,
          categoryName: rawCat,
          categoryId: matchedCatId,
        });
      }
    }

    if (parsed.length === 0) {
      toast({
        title: 'Error de formato',
        description: 'No se encontraron filas con montos válidos en el archivo.',
        variant: 'destructive',
      });
      return;
    }

    setParsedRows(parsed);
    setIsImportModalOpen(true);
  };

  const handleConfirmImport = async () => {
    if (!firestore || !effectiveUserId || parsedRows.length === 0) return;
    setIsSaving(true);

    try {
      // Use batches of 450 items (Firestore limit is 500)
      const chunkSize = 450;
      for (let i = 0; i < parsedRows.length; i += chunkSize) {
        const chunk = parsedRows.slice(i, i + chunkSize);
        const batch = writeBatch(firestore);

        chunk.forEach((row) => {
          const docRef = doc(collection(firestore, 'users', effectiveUserId, 'transactions'));
          batch.set(docRef, {
            type: row.type,
            amount: row.amount,
            description: row.description,
            date: row.date,
            ...(row.categoryId ? { categoryId: row.categoryId } : {}),
          });
        });

        await batch.commit();
      }

      toast({
        title: 'Importación exitosa',
        description: `Se agregaron ${parsedRows.length} transacciones correctamente a tu cuenta.`,
      });
      setIsImportModalOpen(false);
      setParsedRows([]);
    } catch (error) {
      console.error('Error al importar transacciones:', error);
      toast({
        title: 'Error al importar',
        description: 'Ocurrió un problema guardando las transacciones.',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(amount);
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">Respaldo e Importación Masiva</CardTitle>
          </div>
          <CardDescription>
            Exporta tus movimientos para Excel o importa extractos bancarios y planillas CSV masivamente.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Button onClick={handleExportCsv} variant="outline" className="w-full justify-start">
            <Download className="mr-2 h-4 w-4" />
            Exportar a Excel (CSV)
          </Button>
          <Button onClick={() => fileInputRef.current?.click()} variant="default" className="w-full justify-start">
            <Upload className="mr-2 h-4 w-4" />
            Importar Extracto CSV
          </Button>
          <Button onClick={handleDownloadTemplate} variant="ghost" size="sm" className="w-full justify-center text-xs text-muted-foreground">
            Descargar Plantilla CSV
          </Button>
        </CardContent>
      </Card>

      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelect}
        accept=".csv,text/csv"
        className="hidden"
      />

      {/* Modal de Previsualización y Confirmación de Importación */}
      <Dialog open={isImportModalOpen} onOpenChange={setIsImportModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <FileUp className="h-5 w-5 text-primary" />
              <DialogTitle>Confirmar Importación de Transacciones</DialogTitle>
            </div>
            <DialogDescription>
              Archivo: <span className="font-medium text-foreground">{fileName}</span> · Se detectaron{' '}
              <strong className="text-foreground">{parsedRows.length}</strong> movimientos listos para importar.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-auto border rounded-md my-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Descripción</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {parsedRows.slice(0, 8).map((row, idx) => (
                  <TableRow key={idx}>
                    <TableCell className="text-xs">{row.dateStr}</TableCell>
                    <TableCell>
                      <Badge variant={row.type === 'ingreso' ? 'default' : 'secondary'} className="text-xs">
                        {row.type}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium text-xs truncate max-w-[180px]">
                      {row.description}
                    </TableCell>
                    <TableCell className="text-xs">
                      {row.categoryId ? (
                        <Badge variant="outline" className="text-xs text-emerald-600">
                          {row.categoryName}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-xs">Sin categoría</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-xs">
                      {formatCurrency(row.amount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {parsedRows.length > 8 && (
            <p className="text-xs text-muted-foreground text-center">
              Mostrando las primeras 8 filas de {parsedRows.length} en total.
            </p>
          )}

          <DialogFooter className="mt-4 gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsImportModalOpen(false)} disabled={isSaving}>
              Cancelar
            </Button>
            <Button onClick={handleConfirmImport} disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Importando...
                </>
              ) : (
                <>
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  Confirmar e Importar {parsedRows.length}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
