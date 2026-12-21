import React from 'react';
import { lastError, recordError, startOver, type ErrorRecord } from '../lib/errorLog';

interface State { failed: boolean; chunk: boolean; record: ErrorRecord | null }

/** خطأ تحميل ملف من الحزمة: بيحصل لما النسخة اللي في الكاش تبقى أقدم من اللي على السيرفر */
const isChunkError = (error: unknown): boolean => {
  const msg = String((error as Error)?.message || error || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError|error loading dynamically imported module/i.test(msg);
};

/**
 * يمنع الصفحة البيضا. ولو حصل خطأ بنسجّله (رسالة + stack + رقم البناء) عشان
 * الطالب يبعته، بدل ما نفضل نخمّن السبب.
 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false, chunk: false, record: null };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, chunk: isChunkError(error), record: lastError() };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('UI error caught by boundary:', error);
    void recordError(error, info?.componentStack || undefined).then(record => {
      if (this.state.failed) this.setState({ record });
    });
    if (!isChunkError(error)) return;
    try {
      const last = Number(sessionStorage.getItem('ssp.chunkReloadAt') || 0);
      if (Date.now() - last > 30000) {
        sessionStorage.setItem('ssp.chunkReloadAt', String(Date.now()));
        window.location.reload();
      }
    } catch {
      /* مفيش تخزين: بنسيب الزرار للطالب */
    }
  }

  copy = async () => {
    const record = this.state.record || lastError();
    const text = record ? JSON.stringify(record, null, 1) : 'no record';
    try {
      await navigator.clipboard.writeText(text);
      this.setState({ record: record ? { ...record, message: `${record.message} — تم النسخ` } : null });
    } catch {
      /* لو النسخ مقفول، النص ظاهر على الشاشة */
    }
  };

  render() {
    if (!this.state.failed) return this.props.children;
    const ar = document.documentElement.lang !== 'en';
    const record = this.state.record || lastError();
    return (
      <div role="alert" className="min-h-screen flex items-center justify-center p-6 bg-surface text-slate-800">
        <div className="max-w-sm w-full text-center space-y-3">
          <div className="text-4xl" aria-hidden="true">🌿</div>
          <h1 className="text-lg font-bold">{ar ? 'حصلت مشكلة بسيطة' : 'Something went wrong'}</h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            {ar ? 'بياناتك وخطتك محفوظة. جرّب تعيد التحميل، ولو رجعت الشاشة دي اضغط «ابدأ من جديد».' : 'Your data is safe. Try reloading; if this screen comes back, tap Start over.'}
          </p>
          <div className="flex gap-2 justify-center">
            <button onClick={() => window.location.reload()} className="px-4 py-3 rounded-xl bg-brand-blue text-white text-sm font-bold">
              {ar ? 'إعادة تحميل' : 'Reload'}
            </button>
            <button onClick={() => { void startOver(); }} className="px-4 py-3 rounded-xl bg-slate-100 text-slate-800 text-sm font-bold border border-slate-300">
              {ar ? 'ابدأ من جديد' : 'Start over'}
            </button>
          </div>
          {record && (
            <div className="text-start space-y-2 pt-2">
              <p className="text-[11px] text-slate-500 break-words">
                {ar ? 'لو المشكلة اتكررت، ابعت النص ده:' : 'If it happens again, send this:'}
              </p>
              <pre className="text-[10px] text-slate-600 bg-slate-50 border border-slate-300 rounded-lg p-2 max-h-40 overflow-auto whitespace-pre-wrap break-words">
{`${record.message}\nbuild ${record.build} · sw ${record.controlled ? 'on' : 'off'}\n${record.at}`}
              </pre>
              <button onClick={() => { void this.copy(); }} className="inline-flex min-h-[44px] items-center px-2 text-[11px] font-bold text-brand-blue-dark underline">
                {ar ? 'انسخ التفاصيل' : 'Copy details'}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }
}
