import { useEffect, useRef, useState } from 'react';
import { Ellipsis, Pencil, Trash2 } from 'lucide-react';
import './ItemMenu.css';

/** The item's `…` menu (MASTER §3.5): Edit, Delete. Esc or a tap outside closes it. */
export function ItemMenu({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const outside = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLElement);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      items[(at + step + items.length) % items.length]?.focus();
      e.preventDefault();
    };
    // Close when focus really moves elsewhere (Tab). Not on blur: Safari doesn't focus a
    // tapped button, so the menu item blurs to nothing and the tap would be lost.
    const focusMoved = (e: FocusEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    document.addEventListener('focusin', focusMoved);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
      document.removeEventListener('focusin', focusMoved);
    };
  }, [open]);

  const pick = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <div className="item-menu" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="item-icon-btn"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Ellipsis aria-hidden="true" className="icon" />
      </button>
      {open && (
        <div className="item-menu-list" role="menu" aria-label="Item actions">
          <button type="button" role="menuitem" className="item-menu-item" onClick={pick(onEdit)}>
            <Pencil aria-hidden="true" className="item-small-icon" />
            Edit
          </button>
          <button
            type="button"
            role="menuitem"
            className="item-menu-item item-menu-danger"
            onClick={pick(onDelete)}
          >
            <Trash2 aria-hidden="true" className="item-small-icon" />
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
