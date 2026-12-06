import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  componentDidCatch(error: Error) {
    console.error('[ui]', error);
  }
  render() {
    if (this.state.error)
      return (
        <div className="mx-auto max-w-lg py-16 text-center">
          <h1 className="text-2xl font-black">Something went wrong on this page</h1>
          <p className="mt-2 text-sm text-fg-2">A bot tripped over a cable. Your game is saved — try going back or reloading.</p>
          <pre className="mt-4 max-h-40 overflow-auto rounded-xl bg-surface-2 p-3 text-left text-xs text-fg-3">{this.state.error.message}</pre>
          <div className="mt-6 flex justify-center gap-3">
            <button className="btn-secondary" onClick={() => history.back()}>
              Go back
            </button>
            <button className="btn-primary" onClick={() => location.reload()}>
              Reload
            </button>
          </div>
        </div>
      );
    return this.props.children;
  }
}
