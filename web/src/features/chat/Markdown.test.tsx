import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { Markdown, parseBlocks } from './Markdown';

describe('parseBlocks', () => {
  it('splits paragraphs and lists', () => {
    expect(parseBlocks('Yes — three shops:\n\n- **A**\n- B\n  wrapped\n\nThat’s all.')).toEqual([
      { kind: 'p', lines: ['Yes — three shops:'] },
      { kind: 'ul', items: ['**A**', 'B wrapped'] },
      { kind: 'p', lines: ['That’s all.'] },
    ]);
  });

  it('numbered lists and headings', () => {
    expect(parseBlocks('## Shops\n1. One\n2) Two')).toEqual([
      { kind: 'p', lines: ['Shops'] },
      { kind: 'ol', items: ['One', 'Two'] },
    ]);
  });
});

describe('Markdown', () => {
  it('renders bold and italics as elements, and HTML as plain text', () => {
    const { container } = render(
      <Markdown text={'**Café Demel** in *Vienna* <img src=x onerror=alert(1)>'} />,
    );
    expect(container.querySelector('strong')?.textContent).toBe('Café Demel');
    expect(container.querySelector('em')?.textContent).toBe('Vienna');
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x');
  });

  it('shows a half-streamed marker as text', () => {
    const { container } = render(<Markdown text="Yes — **Café De" />);
    expect(container.textContent).toBe('Yes — **Café De');
  });
});
