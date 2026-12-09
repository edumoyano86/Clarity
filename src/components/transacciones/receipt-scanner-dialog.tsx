'use client';

import React, { useState, useRef } from 'react';
import Image from 'next/image';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { scanReceiptWithAI, ReceiptScanOutput } from '@/ai/flows/receipt-scanner';
import { Categoria } from '@/lib/definitions';
import { useToast } from '@/hooks/use-toast';
import {
  Camera,
  UploadCloud,
  Sparkles,
  Loader2,
  CheckCircle2,
  Receipt,
  Store,
  DollarSign,
  Calendar,
  Tag,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';

interface ReceiptScannerDialogProps {
  categorias: Categoria[];
  onApplyExtractedData: (data: {
    description: string;
    amount: number;
    date: Date;
    categoryId?: string;
    suggestedCategoryName?: string;
  }) => void;
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
};

export function ReceiptScannerDialog({ categorias, onApplyExtractedData }: ReceiptScannerDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ReceiptScanOutput | null>(null);
  const [matchedCategoryId, setMatchedCategoryId] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedFile(file);
    setScanResult(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      setPreviewUrl(event.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleStartScan = async () => {
    if (!previewUrl) return;

    setIsScanning(true);
    setScanResult(null);

    try {
      const result = await scanReceiptWithAI({ imageBase64: previewUrl });
      setScanResult(result);

      // Vincular categoría sugerida
      if (result.suggestedCategory && categorias.length > 0) {
        const query = result.suggestedCategory.toLowerCase();
        const matched = categorias.find(
          (c) => c.name.toLowerCase().includes(query) || query.includes(c.name.toLowerCase())
        );
        if (matched) {
          setMatchedCategoryId(matched.id);
        }
      }

      toast({
        title: 'Ticket analizado con éxito',
        description: `Comercio: ${result.merchantName} · Monto: $${result.amount.toLocaleString('es-AR')}`,
      });
    } catch (error: any) {
      console.error('Error al escanear ticket:', error);
      toast({
        title: 'Error al escanear',
        description: error?.message || 'No se pudo leer la imagen. Prueba con una foto más nítida o iluminada.',
        variant: 'destructive',
      });
    } finally {
      setIsScanning(false);
    }
  };

  const handleApply = () => {
    if (!scanResult) return;

    const desc = scanResult.summary
      ? `${scanResult.merchantName} - ${scanResult.summary}`
      : scanResult.merchantName;

    let date = new Date();
    if (scanResult.date) {
      const parsed = new Date(scanResult.date);
      if (!isNaN(parsed.getTime())) {
        date = parsed;
      }
    }

    onApplyExtractedData({
      description: desc,
      amount: scanResult.amount,
      date,
      categoryId: matchedCategoryId || undefined,
      suggestedCategoryName: !matchedCategoryId ? scanResult.suggestedCategory : undefined,
    });

    setIsOpen(false);
    resetState();
  };

  const resetState = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setScanResult(null);
    setMatchedCategoryId('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => {
      setIsOpen(open);
      if (!open) resetState();
    }}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="gap-2 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent border-primary/30 hover:border-primary text-primary hover:text-primary font-medium shadow-xs"
        >
          <Camera className="h-4 w-4" />
          <span>Escanear Ticket (IA)</span>
          <Sparkles className="h-3 w-3 text-amber-500 animate-pulse" />
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <Sparkles className="h-5 w-5 text-primary" />
            </div>
            <div>
              <DialogTitle className="text-lg">Escáner Inteligente de Tickets & Facturas</DialogTitle>
              <DialogDescription className="text-xs">
                Sube o fotografía tu comprobante. Gemini extraerá comercio, total, fecha y categoría en segundos.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Zona de Subida / Drag & Drop */}
          {!previewUrl ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-border/80 hover:border-primary/60 rounded-xl p-8 text-center cursor-pointer transition-colors bg-muted/20 hover:bg-muted/40 space-y-3"
            >
              <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
                <UploadCloud className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Toca aquí para subir o tomar una foto</p>
                <p className="text-xs text-muted-foreground">
                  Formatos soportados: JPG, PNG, WebP de tickets fiscales, facturas o comprobantes
                </p>
              </div>
              <Button type="button" variant="secondary" size="sm" className="text-xs gap-1.5">
                <Camera className="h-3.5 w-3.5" />
                Seleccionar Imagen
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Previsualización de la Imagen */}
              <div className="relative rounded-xl border bg-black/5 dark:bg-black/20 overflow-hidden max-h-56 flex items-center justify-center p-2">
                <Image
                  src={previewUrl}
                  alt="Vista previa del ticket"
                  width={400}
                  height={240}
                  unoptimized
                  className="max-h-52 w-auto object-contain rounded-lg"
                />

                {isScanning && (
                  <div className="absolute inset-0 bg-background/80 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-primary font-medium text-sm">
                    <Loader2 className="h-7 w-7 animate-spin" />
                    <span>Gemini Multimodal leyendo ticket...</span>
                  </div>
                )}
              </div>

              {/* Botón de Re-selección si aún no se procesó */}
              {!scanResult && !isScanning && (
                <div className="flex justify-between items-center">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs text-muted-foreground gap-1.5"
                    onClick={resetState}
                  >
                    <RefreshCw className="h-3 w-3" />
                    Cambiar foto
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="gap-2"
                    onClick={handleStartScan}
                  >
                    <Sparkles className="h-4 w-4" />
                    Analizar con IA
                  </Button>
                </div>
              )}

              {/* Resultados extraídos por la IA */}
              {scanResult && (
                <div className="p-4 rounded-xl border bg-emerald-500/5 border-emerald-500/20 space-y-3 animate-in fade-in slide-in-from-bottom-2">
                  <div className="flex items-center justify-between pb-2 border-b border-emerald-500/20">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Datos extraídos con éxito
                      </span>
                    </div>
                    <Badge variant="outline" className="text-[11px] font-mono">
                      Precisión Alta
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="space-y-0.5">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <Store className="h-3 w-3" /> Comercio:
                      </span>
                      <p className="font-bold text-foreground text-sm truncate">
                        {scanResult.merchantName}
                      </p>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <DollarSign className="h-3 w-3" /> Monto Total:
                      </span>
                      <p className="font-extrabold text-emerald-600 dark:text-emerald-400 text-base">
                        {formatCurrency(scanResult.amount)}
                      </p>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> Fecha:
                      </span>
                      <p className="font-medium text-foreground">
                        {scanResult.date || 'Hoy'}
                      </p>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <Tag className="h-3 w-3" /> Categoría:
                      </span>
                      <p className="font-medium text-foreground truncate">
                        {scanResult.suggestedCategory || 'General'}
                      </p>
                    </div>
                  </div>

                  {scanResult.summary && (
                    <div className="pt-2 border-t border-emerald-500/10 text-xs">
                      <span className="text-muted-foreground font-medium">Conceptos: </span>
                      <span className="text-foreground italic">{scanResult.summary}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            className="hidden"
          />
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="ghost" size="sm" onClick={() => setIsOpen(false)}>
            Cerrar
          </Button>

          {scanResult && (
            <Button size="sm" className="gap-2" onClick={handleApply}>
              <span>Rellenar Formulario de Gasto</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

