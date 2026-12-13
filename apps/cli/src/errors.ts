/**
 * A problem the user can fix. Rendered as two lines: what went wrong, then how
 * to fix it. Maps to exit code 1.
 */
export class QuillError extends Error {
  readonly hint: string;

  constructor(message: string, hint: string) {
    super(message);
    this.name = "QuillError";
    this.hint = hint;
  }
}

/** The command line itself was wrong (unknown command, missing argument). Exit code 2. */
export class UsageError extends QuillError {
  constructor(message: string, hint: string) {
    super(message, hint);
    this.name = "UsageError";
  }
}

export const ExitCode = { ok: 0, error: 1, usage: 2 } as const;
