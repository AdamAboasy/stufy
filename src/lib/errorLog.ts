/**
 * آخر خطأ حصل في الواجهة، محفوظ في المتصفح عشان الطالب يبعته بدل ما نخمّن.
 *
 * بنسجّل: الرسالة، الـstack، رقم البناء اللي شغّال، هل في service worker مسيطر،
 * وأسماء الكاش. ده اللي بيفرّق بين «نسخة قديمة في الكاش» و«كود بيقع».
 */
const KEY = 'ssp.lastError';

export interface ErrorRecord {
  at: string;
  message: string;
  stack: string;
  componentStack?: string;
  url: string;
  ua: string;
  build: string;
  controlled: boolean;
  caches: string[];
}

const readBuild = async (): Promise<string> => {
  try {
    const res = await fetch(`/build.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return 'unknown';
    const j = (await res.json()) as { buildId?: string };
    return j.buildId || 'unknown';
  } catch {
    return 'unknown';
  }
};

const readCaches = async (): Promise<string[]> => {
  try {
    return 'caches' in window ? await caches.keys() : [];
  } catch {
    return [];
  }
};

export const recordError = async (error: unknown, componentStack?: string): Promise<ErrorRecord> => {
  const err = error as Error;
  const record: ErrorRecord = {
    at: new Date().toISOString(),
    message: String(err?.message || error || 'unknown'),
    stack: String(err?.stack || '').slice(0, 4000),
    componentStack: componentStack ? componentStack.slice(0, 2000) : undefined,
    url: typeof location !== 'undefined' ? location.href : '',
    ua: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    build: await readBuild(),
    controlled: typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller,
    caches: await readCaches()
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    /* مفيش تخزين: بنعرضه على الشاشة بس */
  }
  return record;
};

export const lastError = (): ErrorRecord | null => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ErrorRecord) : null;
  } catch {
    return null;
  }
};

/** بداية من جديد: نشيل الـworker والكاش وأي حالة محفوظة من نسخة قديمة، وبعدين نعيد التحميل */
export const startOver = async (): Promise<void> => {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
  } catch {
    /* ignore */
  }
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
  } catch {
    /* ignore */
  }
  try {
    for (const store of [localStorage, sessionStorage]) {
      const doomed: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        // بنسيب آخر خطأ عشان الطالب يلاقيه لو رجع تاني
        if (k && k.startsWith('ssp') && k !== KEY) doomed.push(k);
      }
      doomed.forEach(k => store.removeItem(k));
    }
  } catch {
    /* ignore */
  }
  location.reload();
};
