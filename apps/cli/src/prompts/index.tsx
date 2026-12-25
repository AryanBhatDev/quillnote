import { Confirm, Screen, ask, type Ui } from "../ui/kit/index.js";
import { NoteForm, type NoteDraft } from "./note-form.js";

/** Asks for a new note's title and body. Ctrl+C rejects with `Cancelled`. */
export function askForNote(ui: Ui, draft?: NoteDraft): Promise<NoteDraft> {
  return ask<NoteDraft>(ui, "Nothing saved.", ({ done }) => <NoteForm draft={draft} onDone={done} />);
}

/** Asks before 0.2's notes are moved. Resolves true to move them; Ctrl+C rejects with `Cancelled`. */
export function confirmMove(ui: Ui, count: number, files: readonly string[]): Promise<boolean> {
  return ask<boolean>(ui, "Nothing was changed.", ({ done }) => (
    <Screen>
      <Confirm
        question={`Move your ${count} ${count === 1 ? "note" : "notes"} from Quillnote 0.2 to the new format?`}
        detail={`${files.join(" and ")} will be kept as a backup, so you can go back.`}
        verb={count === 1 ? "Move the note" : "Move the notes"}
        onSubmit={done}
      />
    </Screen>
  ));
}

/** Asks before notes are deleted for good. */
export function confirmForever(ui: Ui, question: string): Promise<boolean> {
  return ask<boolean>(ui, "Nothing deleted.", ({ done }) => (
    <Screen>
      <Confirm question={question} detail="It can't be undone." verb="Delete forever" onSubmit={done} />
    </Screen>
  ));
}

/** Asks before a delete. Resolves true to delete; Ctrl+C rejects with `Cancelled`. */
export function confirmDelete(ui: Ui, title: string): Promise<boolean> {
  return ask<boolean>(ui, "Nothing deleted.", ({ done }) => (
    <Screen>
      <Confirm question={`Delete "${title}"?`} detail="It goes to Trash. You can restore it for 30 days." verb="Delete note" onSubmit={done} />
    </Screen>
  ));
}
