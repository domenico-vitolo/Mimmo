import { useEffect, useRef, type ReactNode } from 'react';
import './Sheet.css';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
}

/**
 * Bottom sheet on phone, centred dialog on desktop (MASTER §3.2). Built on
 * <dialog>: focus stays inside, Esc closes, tapping the scrim closes.
 */
export function Sheet({ open, onClose, labelledBy, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    // The scrim click is a mouse/touch convenience; Esc is the keyboard way out.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={labelledBy}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-body">
        <div className="sheet-grab" aria-hidden="true" />
        {children}
      </div>
    </dialog>
  );
}
