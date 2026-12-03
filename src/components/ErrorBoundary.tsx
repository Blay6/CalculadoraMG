import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly =
      'Ocurrió un problema inesperado al sincronizar tu sesión.';

    if (error.message.includes('Quota exceeded')) {
      friendly =
        'Se alcanzó el límite diario de lecturas de la base de datos. Inténtalo nuevamente mañana.';
    } else if (
      error.message.includes('Missing or insufficient permissions') ||
      error.message.includes('permission-denied')
    ) {
      friendly =
        'No tienes permisos para completar esta operación en tu sesión. Intenta volver a iniciar sesión.';
    }

    return {
      hasError: true,
      message: friendly,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary capturó un error:', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-12 text-slate-900 dark:text-slate-100">
        <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                No se pudo continuar la sesión
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {this.state.message}
              </p>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Recargar calculadora</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
