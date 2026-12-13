import { Text, useInput } from "ink";
import { useCallback, useEffect, useState } from "react";
import { QuillError } from "../errors.js";
import type { Note } from "../note.js";
import { MAX_TITLE, truncate } from "../ui/format.js";
import { Confirm, KeyHints, StatusLine, type Status } from "../ui/kit/index.js";

/**
 * #19: the TUI's write actions. Each one is a task that takes over the notes
 * area while it runs (the browser stops listening to keys), and reports its
 * outcome in the footer.
 */
export type Task = { kind: "delete"; note: Note };

/** How long a ✓ stays in the footer before the key hints come back (direction.md § Terminal). */
export const SUCCESS_HOLD = 1200;

/** What the footer shows instead of the key hints. */
export type Feedback = Status | { state: "info"; text: string };

/**
 * The footer's feedback: idle → pending → ✓ (back to idle after 1.2s) or ✗ (stays
 * until the next key, so it can be read).
 */
export function useFeedback() {
  const [feedback, setFeedback] = useState<Feedback>({ state: "idle" });
  useEffect(() => {
    if (feedback.state !== "success" && feedback.state !== "info") return;
    const timer = setTimeout(() => setFeedback({ state: "idle" }), SUCCESS_HOLD);
    return () => clearTimeout(timer);
  }, [feedback]);
  /** Drops a finished outcome (called on the next key press). */
  const dismiss = useCallback(() => setFeedback((f) => (f.state === "pending" ? f : { state: "idle" })), []);
  return [feedback, setFeedback, dismiss] as const;
}

/** A failure as the footer's two-line ✗: what went wrong, then what to do. */
export function failure(error: unknown): Feedback {
  if (error instanceof QuillError) return { state: "error", message: error.message, hint: error.hint };
  const message = error instanceof Error ? error.message : String(error);
  return { state: "error", message: `Something went wrong: ${message}`, hint: "Nothing was changed. Try again." };
}

/** The footer: key hints at rest, otherwise the feedback. Two lines tall at most (an error). */
export function Footer({ feedback, keys }: { feedback: Feedback; keys: ReadonlyArray<readonly [string, string]> }) {
  if (feedback.state === "idle") return <KeyHints keys={keys} />;
  if (feedback.state === "info") return <Text>{feedback.text}</Text>;
  return <StatusLine status={feedback} />;
}

export const DELETE_KEYS = [
  ["y", "delete"],
  ["n", "cancel"],
] as const;

/** `d`: the kit's confirmation, naming the note. Esc, n and Ctrl+C cancel. */
export function DeleteQuestion({ note, onAnswer }: { note: Note; onAnswer(confirmed: boolean): void }) {
  useInput((input, key) => {
    if (key.ctrl && input === "c") onAnswer(false);
  });
  return (
    <Confirm
      question={`Delete "${truncate(note.title, MAX_TITLE)}"?`}
      detail="It can't be undone."
      verb="Delete note"
      onSubmit={onAnswer}
    />
  );
}
