import { Confirm, Screen, ask, type Ui } from "../ui/kit/index.js";
import { NoteForm, type NoteDraft } from "./note-form.js";

/** Asks for a new note's title and body. Ctrl+C rejects with `Cancelled`. */
export function askForNote(ui: Ui, draft?: NoteDraft): Promise<NoteDraft> {
  return ask<NoteDraft>(ui, "Nothing saved.", ({ done }) => <NoteForm draft={draft} onDone={done} />);
}

/** Asks before a delete. Resolves true to delete; Ctrl+C rejects with `Cancelled`. */
export function confirmDelete(ui: Ui, title: string): Promise<boolean> {
  return ask<boolean>(ui, "Nothing deleted.", ({ done }) => (
    <Screen>
      <Confirm question={`Delete "${title}"?`} detail="It can't be undone." verb="Delete note" onSubmit={done} />
    </Screen>
  ));
}
