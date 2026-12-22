import { Text } from "ink";
import { useState } from "react";
import { ErrorBox, KeyHints, Prompt, Screen, TextField } from "../ui/kit/index.js";

export interface NoteDraft {
  title: string;
  body: string;
}

/** `quill new` with no text: a title (required), then a one-line body (optional). `draft` is what an attempt that couldn't be saved had typed. */
export function NoteForm({ draft, onDone }: { draft?: NoteDraft | undefined; onDone(draft: NoteDraft): void }) {
  const [title, setTitle] = useState<string | undefined>();
  const [empty, setEmpty] = useState(false);
  return (
    <Screen>
      {title === undefined ? (
        <Prompt label="Title">
          <TextField
            initial={draft?.title ?? ""}
            onChange={() => setEmpty(false)}
            onSubmit={(value) => (value.trim() ? setTitle(value.trim()) : setEmpty(true))}
          />
        </Prompt>
      ) : (
        <>
          <Text>Title  {title}</Text>
          <Prompt label="Body (optional)" detail="One line. For a longer note, run quill edit after saving.">
            <TextField key="body" initial={draft?.body ?? ""} onSubmit={(body) => onDone({ title, body: body.trim() })} />
          </Prompt>
        </>
      )}
      {empty ? <ErrorBox message="A note needs a title." hint="Type one, or press Ctrl+C to quit." /> : null}
      <KeyHints keys={[["Enter", title === undefined ? "next" : "save"], ["Ctrl+C", "quit"]]} />
    </Screen>
  );
}
