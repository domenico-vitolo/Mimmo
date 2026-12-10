import { useCallback } from 'react';
import { useToast } from '../../components/toastContext';
import type { SaveOutcome } from './saveCapture';

/** Toasts for a finished save (MASTER §3.2): "Saved to Mimmo" or "Already saved on …" + Open. */
export function useSaveFeedback(): (o: SaveOutcome) => void {
  const toast = useToast();
  return useCallback(
    (o: SaveOutcome) => {
      if (o.kind === 'saved') toast({ message: o.message, tone: 'success' });
      else if (o.kind === 'duplicate')
        toast({
          message: o.message,
          tone: 'plain',
          action: { label: 'Open', to: `/item/${o.itemId}` },
        });
      else toast({ message: o.message, tone: 'error' });
    },
    [toast],
  );
}
