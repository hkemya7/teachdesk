import { Component, type ReactNode } from 'react';

/**
 * If a screen crashes, show a calm message with a Reload button instead of a blank page.
 * Data is safe: it is stored in the database, not in the screen.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    const ar = document.documentElement.lang === 'ar';
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-lg font-semibold">{ar ? 'حدث خطأ غير متوقع' : 'Something went wrong'}</p>
        <p className="text-sm text-slate-500">{ar ? 'بياناتك محفوظة. أعد تحميل التطبيق.' : 'Your data is safe. Reload the app to continue.'}</p>
        <button className="btn-primary" onClick={() => { location.hash = '#/'; location.reload(); }}>{ar ? 'إعادة التحميل' : 'Reload'}</button>
        <details className="max-w-md text-xs text-slate-400"><summary>Details</summary>{String(this.state.error.message)}</details>
      </div>
    );
  }
}
