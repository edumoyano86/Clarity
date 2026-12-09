'use client';

import { useEffect } from 'react';
import { reportAppError } from '@/lib/observability';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportAppError(error, {
      module: 'global-root',
      severity: 'fatal',
      digest: error.digest,
    });
  }, [error]);

  return (
    <html lang="es">
      <body className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-background text-foreground">
        <h1 className="text-2xl font-bold mb-2">Error crítico en Clarity</h1>
        <p className="text-sm text-muted-foreground mb-4">
          Ocurrió una falla inesperada en la aplicación. Intenta recargar esta pantalla.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold"
        >
          Recargar Clarity
        </button>
      </body>
    </html>
  );
}
