import { useEffect } from 'react';

/**
 * Sets `--kb-inset` on <html> to the height the on-screen keyboard covers, so a
 * bar pinned to the bottom can ride on top of it (MASTER §3.1). iOS doesn't shrink
 * the layout when the keyboard opens; `visualViewport` shows how much it hides.
 */
export function useKeyboardInset(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const update = () => {
      const covered = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      // Small differences are browser chrome, not a keyboard.
      root.style.setProperty('--kb-inset', `${covered > 80 ? Math.round(covered) : 0}px`);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      root.style.removeProperty('--kb-inset');
    };
  }, []);
}
