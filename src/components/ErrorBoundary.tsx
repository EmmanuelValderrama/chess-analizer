import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Al cambiar (p. ej. de pestaña) se vuelve a intentar mostrar el contenido. */
  resetKey?: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Error al mostrar la vista', error, info.componentStack);
  }

  componentDidUpdate(prev: ErrorBoundaryProps) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="m-4 p-5 text-sm text-ink bg-flag/15 border border-flag/40 rounded-xl flex flex-col items-start gap-3"
      >
        <p>No se pudo mostrar esta sección. Recarga la página o prueba con otra pestaña.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-4 py-2 text-xs font-semibold text-white bg-felt hover:bg-felt-dark rounded-lg transition-colors"
        >
          Recargar
        </button>
      </div>
    );
  }
}
