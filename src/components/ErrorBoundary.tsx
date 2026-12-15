import React from 'react';

interface State { failed: boolean; chunk: boolean }

/** خطأ تحميل ملف من الحزمة: بيحصل لما النسخة اللي في الكاش تبقى أقدم من اللي على السيرفر */
const isChunkError = (error: unknown): boolean => {
  const msg = String((error as Error)?.message || error || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError|error loading dynamically imported module/i.test(msg);
};

/** إعادة تحميل كاملة: بتشيل الـservice worker والكاش عشان النسخة القديمة ما ترجعش */
const hardReset = async () => {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
  } catch {
    /* مهما حصل، بنعيد التحميل تحت */
  }
  window.location.reload();
};

/**
 * يمنع الصفحة البيضا: لو مكوّن وقع نعرض رسالة هادية وزرار إعادة تحميل. بياناتك محفوظة.
 *
 * لو اللي وقع هو تحميل ملف من الحزمة (نسخة قديمة في الكاش بعد نشر جديد) بنصلّحها
 * لوحدنا: إعادة تحميل واحدة تلقائية، ولو اتكررت بنعرض الزرار اللي بيمسح الكاش.
 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false, chunk: false };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, chunk: isChunkError(error) };
  }

  componentDidCatch(error: unknown) {
    console.error('UI error caught by boundary:', error);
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

  render() {
    if (!this.state.failed) return this.props.children;
    const ar = document.documentElement.lang !== 'en';
    return (
      <div role="alert" className="min-h-screen flex items-center justify-center p-6 bg-surface text-slate-800">
        <div className="max-w-sm text-center space-y-4">
          <div className="text-4xl" aria-hidden="true">🌿</div>
          <h1 className="text-lg font-bold">{ar ? 'حصلت مشكلة بسيطة' : 'Something went wrong'}</h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            {this.state.chunk
              ? (ar
                  ? 'فيه نسخة جديدة من التطبيق. اضغط الزرار تحت وهيتحدّث، وبياناتك وخطتك زي ما هي.'
                  : 'There is a newer version of the app. Tap the button and it will update; your data is safe.')
              : (ar
                  ? 'متقلقش، بياناتك وخطتك محفوظة. جرّب تعيد تحميل الصفحة.'
                  : 'Your data and plan are safe. Try reloading the page.')}
          </p>
          <button
            onClick={() => { void hardReset(); }}
            className="px-5 py-3 rounded-xl bg-brand-blue text-white text-sm font-bold"
          >
            {ar ? 'إعادة تحميل' : 'Reload'}
          </button>
        </div>
      </div>
    );
  }
}
