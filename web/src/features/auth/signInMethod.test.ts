import { describe, expect, it } from 'vitest';
import { prefersRedirect } from './signInMethod';

const media = (matches: boolean) => () => ({ matches });

describe('prefersRedirect', () => {
  it('uses redirect in the installed app', () => {
    expect(prefersRedirect(media(true), {})).toBe(true);
    expect(prefersRedirect(media(false), { standalone: true })).toBe(true);
  });

  it('uses a popup in a normal browser tab', () => {
    expect(prefersRedirect(media(false), {})).toBe(false);
    expect(prefersRedirect(media(false), { standalone: false })).toBe(false);
  });
});
