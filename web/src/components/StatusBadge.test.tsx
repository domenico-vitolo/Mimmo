import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StatusBadge } from './StatusBadge';

afterEach(cleanup);

describe('StatusBadge (MASTER §1: icon + label, never colour only)', () => {
  it.each([
    ['processing', 'Processing…', 'badge-proc'],
    ['needs_content', 'Needs content', 'badge-warn'],
    ['queued', 'Queued', 'badge-warn'],
    ['failed', 'Failed', 'badge-danger'],
  ] as const)('%s shows "%s" with an icon', (status, label, cls) => {
    const { container } = render(<StatusBadge status={status} />);
    const badge = screen.getByText(label);
    expect(badge.className).toContain(cls);
    expect(container.querySelector('svg, .spinner')).not.toBeNull();
  });

  it('ready items show no badge', () => {
    const { container } = render(<StatusBadge status="ready" />);
    expect(container.innerHTML).toBe('');
  });
});
