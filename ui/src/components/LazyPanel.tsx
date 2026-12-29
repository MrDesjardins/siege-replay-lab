import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';

interface BoundaryProps {
  label: string;
  children: ReactNode;
}

interface BoundaryState {
  failed: boolean;
  message: string;
}

class LazyPanelBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false, message: '' };

  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { failed: true, message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(`Panel failed to load: ${this.props.label}`, error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return <div className="inline-status" role="alert">
        <strong>{this.props.label} failed to load.</strong>{' '}
        {this.state.message ? <span>{this.state.message}. </span> : null}
        Navigation is still available.{' '}
        <button type="button" className="btn btn--ghost btn--compact"
          onClick={() => window.location.reload()}>Reload page</button>
      </div>;
    }
    return this.props.children;
  }
}

/** Suspense boundary for a lazy panel that keeps the shell usable if its chunk fails. */
export function LazyPanel({ label, fallback, children }: {
  label: string;
  fallback: ReactNode;
  children: ReactNode;
}) {
  return <LazyPanelBoundary label={label}>
    <Suspense fallback={fallback}>{children}</Suspense>
  </LazyPanelBoundary>;
}
