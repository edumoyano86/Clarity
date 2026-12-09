'use client';

import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { reportAppError } from '@/lib/observability';

interface ModuleErrorBoundaryProps {
  moduleName: string;
  children: ReactNode;
}

interface ModuleErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ModuleErrorBoundary extends Component<
  ModuleErrorBoundaryProps,
  ModuleErrorBoundaryState
> {
  constructor(props: ModuleErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ModuleErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Error inesperado al renderizar este módulo.',
    };
  }

  componentDidCatch(error: Error, _errorInfo: ErrorInfo) {
    reportAppError(error, {
      module: this.props.moduleName,
      severity: 'error',
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <Card className="border-destructive/40 bg-destructive/5 my-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-destructive">
              <AlertTriangle className="h-5 w-5" />
              <span>Error en el módulo {this.props.moduleName}</span>
            </CardTitle>
            <CardDescription>{this.state.message}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reintentar
            </Button>
            <Button asChild size="sm" variant="secondary">
              <Link href="/">
                <Home className="mr-1.5 h-3.5 w-3.5" />
                Ir al inicio
              </Link>
            </Button>
          </CardContent>
        </Card>
      );
    }
    return this.props.children;
  }
}
