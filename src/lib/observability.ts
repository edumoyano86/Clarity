export interface AppErrorEvent {
  id: string;
  timestamp: string;
  module: string;
  severity: 'warn' | 'error' | 'fatal';
  message: string;
  digest?: string;
  route?: string;
}

const MAX_BUFFER_SIZE = 30;
const recentErrors: AppErrorEvent[] = [];

function sanitizeErrorMessage(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Error inesperado de aplicación';
  return raw
    .replace(/Bearer\s+[A-Za-z0-9\-_.]+/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]')
    .slice(0, 400);
}

export function reportAppError(
  error: unknown,
  context: {
    module: string;
    severity?: AppErrorEvent['severity'];
    digest?: string;
    route?: string;
  }
): AppErrorEvent {
  const event: AppErrorEvent = {
    id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    module: context.module || 'unknown',
    severity: context.severity || 'error',
    message: sanitizeErrorMessage(error),
    digest: context.digest,
    route:
      context.route ||
      (typeof window !== 'undefined' ? window.location.pathname : undefined),
  };

  recentErrors.unshift(event);
  if (recentErrors.length > MAX_BUFFER_SIZE) {
    recentErrors.length = MAX_BUFFER_SIZE;
  }

  if (event.severity === 'warn') {
    console.warn('[Clarity Observability]', JSON.stringify(event));
  } else {
    console.error('[Clarity Observability]', JSON.stringify(event));
  }

  return event;
}

export function getRecentAppErrors(): AppErrorEvent[] {
  return [...recentErrors];
}

export function clearAppErrors(): void {
  recentErrors.length = 0;
}
