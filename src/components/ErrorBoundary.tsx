import { Component, type ErrorInfo, type ReactNode } from 'react';
import { exportTreeJson } from '@/services/jsonExport';
import { useTreeStore } from '@/store/treeStore';
import { downloadFile } from '@/lib/download';

type Props = { children: ReactNode };
type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info.componentStack);
  }

  private exportJson = () => {
    downloadFile(
      'ancestra-tree.json',
      'application/json',
      exportTreeJson(useTreeStore.getState().tree)
    );
  };

  private reset = () => {
    const { selectPerson, clearFocus, setSearchQuery } = useTreeStore.getState();
    selectPerson(null);
    clearFocus();
    setSearchQuery('');
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className="flex flex-1 items-center justify-center p-8">
        <div className="max-w-md rounded-2xl border border-border bg-surface-muted p-6 text-sm">
          <h2 className="text-base font-semibold text-ink">Something went wrong</h2>
          <p className="mt-2 text-ink-muted">
            Your tree is still stored in this browser. Export it as JSON to keep a copy, then try
            again.
          </p>
          <pre className="mt-3 max-h-32 overflow-auto rounded-lg bg-surface p-2 text-xs text-ink-muted">
            {error.message}
          </pre>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={this.exportJson}
              className="rounded-xl bg-accent px-3 py-2 text-white hover:bg-accent-hover transition"
            >
              Export tree as JSON
            </button>
            <button
              type="button"
              onClick={this.reset}
              className="rounded-xl border border-border px-3 py-2 text-ink hover:bg-surface transition"
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }
}
