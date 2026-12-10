import { createContext, useContext } from 'react';

export interface ToastOptions {
  message: string;
  /** success: check icon; error: circle-x icon; plain: text only (MASTER §3.2). */
  tone?: 'success' | 'error' | 'plain';
  action?: { label: string; to: string };
}

export const ToastContext = createContext<((t: ToastOptions) => void) | null>(null);

/** Shows a toast for 3 s, bottom-centre above the tab bar (MASTER §4). */
export function useToast(): (t: ToastOptions) => void {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast must be used inside <ToastProvider>');
  return show;
}
