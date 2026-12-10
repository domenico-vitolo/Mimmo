import { useCallback, useState } from 'react';

const KEY = 'mimmo.library.collapsed';

function load(): string[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Collapsed Library sections; kept for the session, so Back from an item keeps them. */
export function useCollapsed(): [Set<string>, (id: string) => void] {
  const [ids, setIds] = useState(() => new Set(load()));
  const toggle = useCallback((id: string) => {
    setIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      try {
        sessionStorage.setItem(KEY, JSON.stringify([...next]));
      } catch {
        // private mode: collapse just isn't remembered
      }
      return next;
    });
  }, []);
  return [ids, toggle];
}
