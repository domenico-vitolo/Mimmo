import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NeedsContentBanner } from './NeedsContentBanner';

afterEach(cleanup);

const save = () => screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
const box = () => screen.getByLabelText('Text to add') as HTMLTextAreaElement;

describe('NeedsContentBanner (MASTER §3.5, FR-15)', () => {
  it('says what the item needs, by type', () => {
    render(<NeedsContentBanner type="instagram_reel" onSubmit={vi.fn()} />);
    expect(
      screen.getByText('This reel needs content — paste the text or add screenshots'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: /Add images/ })).toBeTruthy();
    cleanup();
    render(<NeedsContentBanner type="tiktok" onSubmit={vi.fn()} />);
    expect(screen.getByText(/This TikTok needs content/)).toBeTruthy();
  });

  it('Save is off until there is text or an image', () => {
    render(<NeedsContentBanner type="instagram_reel" onSubmit={vi.fn()} />);
    expect(save().disabled).toBe(true);
    fireEvent.change(box(), { target: { value: '   ' } });
    expect(save().disabled).toBe(true);
    fireEvent.change(box(), { target: { value: 'Demel, Vienna' } });
    expect(save().disabled).toBe(false);
  });

  it('sends the text and images, then clears the box', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null);
    render(<NeedsContentBanner type="instagram_reel" onSubmit={onSubmit} />);
    const shot = new File(['x'], 'shot.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('needs-picker'), { target: { files: [shot] } });
    expect(screen.getByText('shot.png')).toBeTruthy();
    fireEvent.change(box(), { target: { value: 'Demel, Vienna' } });
    fireEvent.click(save());
    await waitFor(() => expect(box().value).toBe(''));
    expect(onSubmit).toHaveBeenCalledWith('Demel, Vienna', [shot]);
    expect(screen.queryByText('shot.png')).toBeNull();
  });

  it('keeps what was typed and shows the problem when saving fails', async () => {
    const onSubmit = vi.fn().mockResolvedValue('No connection — try again.');
    render(<NeedsContentBanner type="link" onSubmit={onSubmit} />);
    fireEvent.change(box(), { target: { value: 'text' } });
    fireEvent.click(save());
    expect((await screen.findByRole('alert')).textContent).toBe('No connection — try again.');
    expect(box().value).toBe('text');
  });
});
