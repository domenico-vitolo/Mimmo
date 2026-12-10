import { useEffect, type RefObject } from 'react';

/** How long a reopened chat keeps following its end while sources load in. */
const SETTLE_MS = 2_000;

/**
 * Scrolls to the very bottom of the page: the end of the chat then sits just
 * above the pinned composer (an element's own `scrollIntoView` would leave it
 * behind the composer and the tab bar).
 */
export function scrollChatToEnd(): void {
  window.scrollTo({ top: document.documentElement.scrollHeight });
}

/**
 * A chat reopened from the Chats tab opens at its end, by the composer (M8).
 * Sources load a moment after the messages and push the end down, so for a short
 * while the view follows every size change — until the owner scrolls or touches.
 */
export function useOpenAtEnd(
  content: RefObject<HTMLElement | null>,
  ready: boolean,
  chatId: string,
): void {
  useEffect(() => {
    const box = content.current;
    if (!ready || !box) return;
    scrollChatToEnd();
    const observer = new ResizeObserver(scrollChatToEnd);
    observer.observe(box);
    const stop = () => {
      observer.disconnect();
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
    };
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('keydown', stop);
    const timer = window.setTimeout(stop, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [content, ready, chatId]);
}
