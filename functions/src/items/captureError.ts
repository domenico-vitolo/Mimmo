/** A save the owner must fix; `message` is shown as-is (TDD §6.1). */
export class CaptureError extends Error {
  constructor(
    message: string,
    /** HTTP status for the Shortcut endpoint (M3): 400, 413… */
    readonly httpStatus = 400,
  ) {
    super(message);
    this.name = 'CaptureError';
  }
}
