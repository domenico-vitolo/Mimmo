/**
 * A processing failure with a short message the owner sees on the item (TDD §7.5).
 * `final`: trying again can't help (unreadable file, video too long), so the item is
 * `failed` at once instead of using the remaining attempts.
 */
export class ProcessError extends Error {
  readonly final: boolean;
  constructor(message: string, opts: { final?: boolean } = {}) {
    super(message);
    this.name = 'ProcessError';
    this.final = opts.final ?? false;
  }
}
