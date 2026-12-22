import { Box, Text } from "ink";
import { useCallback, useEffect, useState } from "react";
import { QuillError } from "../errors.js";
import type { NoteSummary } from "../note.js";
import { MAX_TITLE, truncate } from "../ui/format.js";
import { Confirm, ErrorBox, KeyHints, Prompt, StatusLine, TextField, type Status, useKeys } from "../ui/kit/index.js";

/**
 * The TUI's write actions. Each one is a task that takes over the notes
 * area while it runs (the browser stops listening to keys), and reports its
 * outcome in the footer.
 */
export type Task =
  /** `n`: the title is asked first; once given, the body. */
  | { kind: "new"; title?: string }
  | { kind: "delete"; note: NoteSummary };

/** What was typed for a new note. */
export interface Draft {
  title: string;
  body: string;
}

/** How long a ✓ stays in the footer before the key hints come back. */
export const SUCCESS_HOLD = 1200;

/** What the footer shows instead of the key hints. */
export type Feedback = Status | { state: "info"; text: string };

/**
 * The footer's feedback: idle → pending → ✓ (back to idle after 1.2s) or ✗ (stays
 * until the next key, so it can be read).
 */
export function useFeedback(initial: Feedback = { state: "idle" }) {
  const [feedback, setFeedback] = useState<Feedback>(initial);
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
export function DeleteQuestion({ note, onAnswer }: { note: NoteSummary; onAnswer(confirmed: boolean): void }) {
  useKeys((input, key) => {
    if (key.ctrl && input === "c") onAnswer(false);
  });
  return (
    <Confirm
      question={`Delete "${truncate(note.title, MAX_TITLE)}"?`}
      detail="It goes to Trash. You can restore it for 30 days."
      verb="Delete note"
      onSubmit={onAnswer}
    />
  );
}

/** The footer's keys while a task has the screen. */
export function taskKeys(task: Task): ReadonlyArray<readonly [string, string]> {
  if (task.kind === "delete") return DELETE_KEYS;
  return [
    ["Enter", task.title === undefined ? "next" : "save"],
    ["Esc", "cancel"],
  ];
}

export interface NewNoteBoxProps {
  /** Set once the title step is done. */
  title: string | undefined;
  /** What the fields start with, when saving it failed before. */
  draft?: Draft | undefined;
  onTitle(title: string): void;
  onSave(draft: Draft): void;
  onCancel(): void;
}

/**
 * `n`: a short note written inside the TUI, like `quill new`'s form: a title
 * (required, with an inline error when empty), then an optional one-line body.
 * Esc or Ctrl+C cancels without saving.
 */
export function NewNoteBox({ title, draft, onTitle, onSave, onCancel }: NewNoteBoxProps) {
  const [empty, setEmpty] = useState(false);
  useKeys((input, key) => {
    if (key.escape || (key.ctrl && input === "c")) onCancel();
  });
  return (
    <Box flexDirection="column" rowGap={1}>
      {title === undefined ? (
        <Prompt label="Title">
          <TextField
            initial={draft?.title ?? ""}
            onChange={() => setEmpty(false)}
            onSubmit={(value) => (value.trim() ? onTitle(value.trim()) : setEmpty(true))}
          />
        </Prompt>
      ) : (
        <>
          <Text wrap="truncate">Title  {title}</Text>
          <Prompt label="Body (optional)" detail="One line. Press e on the note later for more.">
            <TextField key="body" initial={draft?.body ?? ""} onSubmit={(body) => onSave({ title, body: body.trim() })} />
          </Prompt>
        </>
      )}
      {empty ? <ErrorBox message="A note needs a title." hint="Type one, or press Esc to cancel." /> : null}
    </Box>
  );
}
