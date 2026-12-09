'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { reportAppError } from '@/lib/observability';

export default function MainSectionError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportAppError(error, {
      module: 'main-route',
      severity: 'error',
      digest: error.digest,
    });
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="rounded-full bg-destructive/10 p-4 text-destructive">
        <AlertTriangle className="h-8 w-8" />
      </div>
      <div className="space-y-1 max-w-md">
        <h2 className="text-xl font-bold">Algo no salió como esperábamos</h2>
        <p className="text-sm text-muted-foreground">
          Registramos el incidente de forma segura. Puedes reintentar esta vista o volver al panel principal.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Button onClick={reset} variant="default" size="sm">
          <RotateCcw className="mr-1.5 h-4 w-4" />
          Reintentar
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/">
            <Home className="mr-1.5 h-4 w-4" />
            Inicio
          </Link>
        </Button>
      </div>
    </div>
  );
}
