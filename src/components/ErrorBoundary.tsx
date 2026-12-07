import React from 'react';

interface State { failed: boolean }

/** يمنع الصفحة البيضا: لو مكوّن وقع نعرض رسالة هادية وزرار إعادة تحميل. بياناتك محفوظة. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('UI error caught by boundary:', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const ar = document.documentElement.lang !== 'en';
    return (
      <div role="alert" className="min-h-screen flex items-center justify-center p-6 bg-slate-950 text-slate-100">
        <div className="max-w-sm text-center space-y-4">
          <div className="text-4xl" aria-hidden="true">🌿</div>
          <h1 className="text-lg font-bold">{ar ? 'حصلت مشكلة بسيطة' : 'Something went wrong'}</h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            {ar ? 'متقلقش، بياناتك وخطتك محفوظة. جرّب تعيد تحميل الصفحة.' : 'Your data and plan are safe. Try reloading the page.'}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="px-5 py-3 rounded-xl bg-brand-blue text-white text-sm font-bold"
          >
            {ar ? 'إعادة تحميل' : 'Reload'}
          </button>
        </div>
      </div>
    );
  }
}
