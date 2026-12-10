/**
 * Routes files dropped on the window: while the capture sheet is open they are
 * attached to it; otherwise the drop zone saves them straight away.
 */
type Attach = (files: File[]) => void;

let attach: Attach | null = null;

/** The open capture sheet registers here; the returned function unregisters it. */
export function registerSheetDrop(fn: Attach): () => void {
  attach = fn;
  return () => {
    if (attach === fn) attach = null;
  };
}

export function sheetTakesDrops(): boolean {
  return attach !== null;
}

/** Hands the files to the open sheet. Returns false when no sheet is open. */
export function attachToSheet(files: File[]): boolean {
  if (!attach) return false;
  attach(files);
  return true;
}
