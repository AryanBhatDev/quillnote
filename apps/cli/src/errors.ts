/**
 * A problem the user can fix. Rendered as two lines: what went wrong, then how
 * to fix it. Maps to exit code 1.
 */
export class QuillError extends Error {
  readonly hint: string;
  /** Extra lines under the hint, e.g. the notes an ambiguous id matched. Keep it rare. */
  readonly details: readonly string[];

  constructor(message: string, hint: string, details: readonly string[] = []) {
    super(message);
    this.name = "QuillError";
    this.hint = hint;
    this.details = details;
  }
}

/** The command line itself was wrong (unknown command, missing argument). Exit code 2. */
export class UsageError extends QuillError {
  constructor(message: string, hint: string) {
    super(message, hint);
    this.name = "UsageError";
  }
}

export const ExitCode = { ok: 0, error: 1, usage: 2,
  /** Ctrl+C, as shells report it (128 + SIGINT). */
  cancelled: 130 } as const;

/** The user pressed Ctrl+C at a question. `run()` prints the message and exits with 130 without saving anything. */
export class Cancelled extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Cancelled";
  }
}
