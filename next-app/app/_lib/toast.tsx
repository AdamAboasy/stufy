'use client';

/** توست بسيط: رسالة واحدة تحت الشاشة، بتختفي لوحدها. */
import { createContext, useCallback, useContext, useState } from 'react';

const ToastContext = createContext<(message: string) => void>(() => undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);

  const show = useCallback((next: string) => {
    setMessage(next);
    window.setTimeout(() => setMessage(current => (current === next ? null : current)), 4000);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {message && (
        <div
          role="status"
          className="fixed bottom-4 inset-x-4 z-50 mx-auto max-w-md rounded-xl bg-slate-900 text-white text-xs font-bold px-4 py-3 text-center shadow-lg"
        >
          {message}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export const useToast = (): ((message: string) => void) => useContext(ToastContext);
