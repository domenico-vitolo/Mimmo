import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, CircleX } from 'lucide-react';
import { ToastContext, type ToastOptions } from './toastContext';
import './Toast.css';

const SHOW_MS = 3000;

/** Hosts the single toast (MASTER §3.2, §4). Never blocks input. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastOptions & { key: number }) | null>(null);
  const [visible, setVisible] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const show = useCallback((t: ToastOptions) => {
    window.clearTimeout(timer.current);
    setToast({ ...t, key: Date.now() });
    setVisible(true);
    timer.current = window.setTimeout(() => setVisible(false), SHOW_MS);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const tone = toast?.tone ?? 'success';
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className={`toast${visible ? ' on' : ''}`} role="status" aria-live="polite">
        {toast && (
          <>
            {tone === 'success' && <Check aria-hidden="true" className="toast-icon toast-ok" />}
            {tone === 'error' && <CircleX aria-hidden="true" className="toast-icon toast-err" />}
            <span>{toast.message}</span>
            {toast.action && (
              <Link className="toast-action" to={toast.action.to} onClick={() => setVisible(false)}>
                {toast.action.label}
              </Link>
            )}
          </>
        )}
      </div>
    </ToastContext.Provider>
  );
}
