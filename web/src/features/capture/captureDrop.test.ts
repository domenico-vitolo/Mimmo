import { describe, expect, it, vi } from 'vitest';
import { attachToSheet, registerSheetDrop, sheetTakesDrops } from './captureDrop';

const pdf = new File(['x'], 'menu.pdf', { type: 'application/pdf' });

describe('captureDrop', () => {
  it('lets the drop zone save when no sheet is open', () => {
    expect(sheetTakesDrops()).toBe(false);
    expect(attachToSheet([pdf])).toBe(false);
  });

  it('attaches dropped files to the open sheet, until it closes', () => {
    const fn = vi.fn();
    const unregister = registerSheetDrop(fn);
    expect(sheetTakesDrops()).toBe(true);
    expect(attachToSheet([pdf])).toBe(true);
    expect(fn).toHaveBeenCalledWith([pdf]);
    unregister();
    expect(sheetTakesDrops()).toBe(false);
  });

  it('ignores a stale unregister from an older sheet', () => {
    const first = registerSheetDrop(vi.fn());
    const second = registerSheetDrop(vi.fn());
    first();
    expect(sheetTakesDrops()).toBe(true);
    second();
  });
});
