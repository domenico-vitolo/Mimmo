import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ItemMenu } from './ItemMenu';

afterEach(cleanup);

function open() {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  render(
    <>
      <ItemMenu onEdit={onEdit} onDelete={onDelete} />
      <button type="button">elsewhere</button>
    </>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
  return { onEdit, onDelete };
}

describe('ItemMenu', () => {
  it('runs Edit and Delete even when the tap moves focus to nothing (Safari)', () => {
    const { onEdit, onDelete } = open();
    const edit = screen.getByRole('menuitem', { name: 'Edit' });
    // Safari: tapping a button blurs the focused item without focusing anything.
    fireEvent.blur(edit, { relatedTarget: null });
    fireEvent.focusOut(edit, { relatedTarget: null });
    fireEvent.click(edit);
    expect(onEdit).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const del = screen.getByRole('menuitem', { name: 'Delete' });
    fireEvent.focusOut(del, { relatedTarget: null });
    fireEvent.click(del);
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('closes when focus moves outside, a tap lands outside, or Esc', () => {
    open();
    act(() => screen.getByRole('button', { name: 'elsewhere' }).focus());
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
