import type { App } from "./app.js";
import type { OverlayKind } from "./overlay.js";

/**
 * What the keys go to: a pane, or something that takes them over, such as a
 * text field. A new one starts with no keys, so it can't set off what's under it.
 */
export type Context = "notebooks" | "notes" | "preview" | "search" | "editor" | "title" | "tags" | "name" | "choose" | "confirm" | OverlayKind;
type Keys = Partial<Record<Context, readonly string[]>>;

/** The same keys in every pane. */
const panes = (...keys: string[]): Keys => ({ notebooks: keys, notes: keys, preview: keys });

/** The same keys in the note's text, its title and its tags. */
const writing = (...keys: string[]): Keys => ({ editor: keys, title: keys, tags: keys });

/** The same keys in the palette, in help and in the finder. */
const overlays = (...keys: string[]): Keys => ({ palette: keys, help: keys, finder: keys });

/**
 * Everything the user can do, once. Which key does what, the hints in the
 * footer, the palette and help all come from here, so they can't disagree. A key is written as
 * keys.ts names it: "j", "J", "ctrl+c", "shift+down", "escape".
 */
export interface Command {
  id: string;
  title: string;
  /** What it does, in one sentence. */
  description: string;
  /** Other words someone may look for it with. */
  also?: string;
  /** Its keys in each context. It has none in a context that's left out. */
  keys: Keys;
  /** Its word in the footer, which has only the keys needed most: the palette and help have them all. Commands with the same word share one hint, like ↑↓ move. */
  hint?: string | ((app: App) => string | undefined);
  /** It makes sense from the editor too, which is left first. Otherwise the user is told to leave it. */
  leavesEditor?: true;
  /** The palette and help run it from every pane, or from every field of the editor, not only where its key works. */
  everywhere?: true;
  /** While it's unavailable, its key does what the next command with the same key does. */
  passes?: true;
  /** Why it can't be done now. */
  unavailable?(app: App): string | undefined;
  run(app: App): void | Promise<void>;
}

const needsNotebook = (app: App) => (app.notebook ? undefined : "Choose a notebook in the Library first.");
/** Left out of the footer in the left pane, where the keys for notebooks need the room. */
const noteHint = (word: string) => (app: App) => (app.focus === "notebooks" ? undefined : word);
const FOLDS: Record<string, string> = { true: "unfold", false: "fold" };

const needsNote = (app: App) => (app.selectedNote ? undefined : "No note is selected.");

const notInTrash = (app: App) => (app.inTrash ? "Restore the note first, with r." : needsNote(app));
const onlyInTrash = (app: App) => needsNote(app) ?? (app.inTrash ? undefined : "Only for a note in Trash.");

const needsScroll = (app: App) => (app.maxScroll > 0 ? undefined : "There's nothing to scroll.");

/** In the footer's order. */
export const COMMANDS: readonly Command[] = [
  { id: "note.new", title: "New note", description: "Writes a new note, starting with its title.", also: "create add", keys: panes("n"), hint: "new", leavesEditor: true, run: (app) => app.newNote() },
  { id: "note.edit", title: "Edit note", description: "Opens the note in quill's own editor, which saves by itself.", also: "write change", keys: { ...panes("e"), notes: ["e", "return"], preview: ["e", "return"] }, hint: noteHint("edit"), unavailable: notInTrash, run: (app) => app.startEditing() },
  { id: "note.delete", title: "Delete note", description: "Moves the note to Trash, after asking. It stays there for 30 days.", also: "remove trash", keys: panes("d"), hint: noteHint("delete"), passes: true, unavailable: (app) => (app.inTrash ? "The note is in Trash already." : needsNote(app)), leavesEditor: true, run: (app) => app.deleteNote() },
  { id: "trash.restore", title: "Restore note", description: "Takes the note out of Trash and puts it back where it was.", also: "undelete recover trash", keys: panes("r"), hint: noteHint("restore"), unavailable: onlyInTrash, run: (app) => app.restoreNote() },
  { id: "trash.delete", title: "Delete forever", description: "Deletes a note in Trash for good, after asking.", also: "erase remove trash", keys: panes("d"), hint: noteHint("delete forever"), unavailable: onlyInTrash, run: (app) => app.deleteForever() },
  { id: "trash.open", title: "View Trash", description: "Lists the notes deleted in the last 30 days.", also: "deleted bin", keys: {}, leavesEditor: true, run: (app) => app.openTrash() },
  { id: "trash.empty", title: "Empty Trash", description: "Deletes every note in Trash for good, after asking.", also: "erase clear bin", keys: {}, unavailable: (app) => (app.trashed > 0 ? undefined : "Trash is empty."), leavesEditor: true, run: (app) => app.emptyTrash() },
  { id: "note.copy", title: "Copy note text", description: "Copies the note's whole text to the clipboard.", also: "clipboard yank", keys: panes("y"), hint: noteHint("copy"), unavailable: needsNote, leavesEditor: true, run: (app) => app.copyNote() },
  { id: "search.start", title: "Search notes", description: "Shows only the notes that match what you type.", also: "find filter", keys: panes("/"), hint: "search", leavesEditor: true, run: (app) => app.startSearch() },
  { id: "note.find", title: "Go to note", description: "Jumps to a note in any notebook by its title, text or tags.", also: "open switch quick", keys: { ...panes("ctrl+p"), search: ["ctrl+p"], ...writing("ctrl+p"), ...overlays("ctrl+p") }, hint: (app) => (app.overlay?.kind === "finder" ? undefined : "go to"), run: (app) => app.toggleOverlay("finder") },
  { id: "move.up", title: "Move up", description: "Goes to the row above, or scrolls the note up.", keys: { ...panes("up", "k"), search: ["up"], choose: ["up"], ...overlays("up") }, hint: "move", run: (app) => app.move(-1) },
  { id: "move.down", title: "Move down", description: "Goes to the row below, or scrolls the note down.", keys: { ...panes("down", "j"), search: ["down"], choose: ["down"], ...overlays("down") }, hint: "move", run: (app) => app.move(1) },
  { id: "note.scrollDown", title: "Scroll the note down", description: "Scrolls the note without leaving the list.", keys: panes("J", "shift+down"), hint: (app) => scrolls(app), unavailable: needsScroll, run: (app) => app.scrollNote(1) },
  { id: "note.scrollUp", title: "Scroll the note up", description: "Scrolls the note back without leaving the list.", keys: panes("K", "shift+up"), hint: (app) => scrolls(app), unavailable: needsScroll, run: (app) => app.scrollNote(-1) },
  { id: "search.finish", title: "Keep the matches", description: "Stops typing the search and goes to the matches.", keys: { search: ["return"] }, hint: "done", run: (app) => app.finishSearch() },
  { id: "pane.open", title: "Open", description: "Goes to the notes of the chosen notebook, tag or list.", keys: { notebooks: ["return"] }, hint: "open", run: (app) => app.focusBy(1) },
  { id: "place.fold", title: "Fold or unfold", description: "Hides or shows what's inside the notebook or tag.", also: "collapse expand open close", keys: { notebooks: ["space"] }, hint: (app) => FOLDS[String(app.places[app.place]?.folded)], unavailable: (app) => (app.places[app.place]?.folded === undefined ? "There's nothing inside it." : undefined), run: (app) => app.fold() },
  { id: "notebook.new", title: "New notebook", description: "Makes a notebook inside the chosen one, or outside every notebook.", also: "create add folder", keys: panes("N"), hint: (app) => (app.focus === "notebooks" ? "new notebook" : undefined), leavesEditor: true, run: (app) => app.newNotebook() },
  { id: "notebook.rename", title: "Rename notebook", description: "Gives the chosen notebook another name.", also: "folder name", keys: { notebooks: ["R"] }, unavailable: needsNotebook, everywhere: true, leavesEditor: true, run: (app) => app.renameNotebook() },
  { id: "notebook.move", title: "Move notebook", description: "Puts the chosen notebook inside another, with everything in it.", also: "folder nest inside", keys: { notebooks: ["M"] }, unavailable: needsNotebook, everywhere: true, leavesEditor: true, run: (app) => app.moveNotebook() },
  { id: "notebook.delete", title: "Delete notebook", description: "Deletes the chosen notebook, after asking. Its notes are kept, one level up.", also: "remove folder", keys: { notebooks: ["D"] }, unavailable: needsNotebook, everywhere: true, leavesEditor: true, run: (app) => app.deleteNotebook() },
  { id: "note.move", title: "Move note", description: "Puts the note in the notebook whose name you type.", also: "notebook folder file", keys: panes("m"), hint: noteHint("to notebook"), unavailable: (app) => notInTrash(app) ?? (app.notebooks.length === 0 ? "There are no notebooks yet. Press N to make one." : undefined), leavesEditor: true, run: (app) => app.moveNote() },
  { id: "note.favorite", title: "Favorite or unfavorite note", description: "Adds the note to Favorites, or takes it out.", also: "star unstar", keys: panes("f"), unavailable: notInTrash, leavesEditor: true, run: (app) => app.toggle("favorite") },
  { id: "note.pin", title: "Pin or unpin note", description: "Keeps the note at the top of its lists, or lets it go.", also: "top unpin", keys: panes("p"), unavailable: notInTrash, leavesEditor: true, run: (app) => app.toggle("pinned") },
  { id: "note.archive", title: "Archive or unarchive note", description: "Moves the note to Archive, out of every other list, or brings it back.", also: "hide unarchive restore", keys: panes("a"), unavailable: notInTrash, leavesEditor: true, run: (app) => app.toggle("archived") },
  { id: "prompt.submit", title: "Answer the question", description: "Does what the question at the bottom asks.", keys: { name: ["return"], choose: ["return"], confirm: ["y"] }, hint: (app) => (app.prompt?.kind === "confirm" ? "yes, delete" : app.prompt?.kind === "choose" ? (app.options.length > 0 ? "choose" : undefined) : "done"), unavailable: (app) => (app.prompt ? undefined : "No question is open."), run: (app) => app.submitPrompt() },
  { id: "prompt.cancel", title: "Cancel the question", description: "Closes the question at the bottom and changes nothing.", keys: { name: ["escape"], choose: ["escape"], confirm: ["escape", "n"] }, hint: "cancel", unavailable: (app) => (app.prompt ? undefined : "No question is open."), run: (app) => app.cancelPrompt() },
  { id: "editor.leave", title: "Stop editing", description: "Goes back to the note. Your text is saved by itself.", also: "close finish save", keys: writing("escape"), hint: "done", run: (app) => app.stopEditing() },
  { id: "editor.title", title: "Edit the title", description: "Moves the cursor to the title.", also: "rename", keys: { editor: ["ctrl+t"], tags: ["up"] }, hint: "title", run: (app) => app.editField("title") },
  { id: "editor.tags", title: "Edit the tags", description: "Moves the cursor to the tags, which are separated by commas.", also: "label tag", keys: { title: ["tab", "ctrl+t"] }, hint: "tags", everywhere: true, run: (app) => app.editField("tags") },
  { id: "editor.text", title: "Edit the text", description: "Moves the cursor to the text.", keys: { title: ["return", "down"], tags: ["return", "down", "tab", "ctrl+t"] }, hint: "text", run: (app) => app.editField("text") },
  { id: "editor.undo", title: "Undo", description: "Takes back the last change to the text.", keys: writing("ctrl+z"), hint: "undo", run: (app) => app.undo() },
  { id: "editor.redo", title: "Redo", description: "Makes the change again that was undone.", keys: writing("ctrl+y"), run: (app) => app.redo() },
  { id: "note.undoDelete", title: "Bring back deleted note", description: "Takes the note you deleted last out of Trash again.", also: "undo restore undelete", keys: panes("ctrl+z"), unavailable: (app) => (app.canUndoDelete ? undefined : "No note has been deleted since quill opened."), leavesEditor: true, run: (app) => app.undoDelete() },
  { id: "editor.cut", title: "Cut", description: "Moves the selected text to the clipboard.", keys: writing("ctrl+x"), hint: (app) => (app.selecting ? "cut" : undefined), run: (app) => app.cut() },
  { id: "editor.paste", title: "Paste", description: "Puts the clipboard's text at the cursor.", also: "insert", keys: writing("ctrl+v"), run: (app) => app.paste() },
  { id: "editor.selectAll", title: "Select all", description: "Selects all of the text, the title or the tags.", keys: writing("ctrl+a"), run: (app) => app.selectAll() },
  { id: "overlay.run", title: "Run the chosen command", description: "Does what's chosen in the command palette or in help.", keys: { palette: ["return"], help: ["return"] }, hint: "run", run: (app) => runChosen(app) },
  { id: "note.open", title: "Open the found note", description: "Shows the note that's chosen in the finder.", keys: { finder: ["return"] }, hint: "open", run: (app) => app.openFound() },
  { id: "palette.open", title: "Show commands", description: "Finds and runs anything quill can do.", also: "palette menu actions", keys: { ...panes("ctrl+k", ":"), search: ["ctrl+k"], ...writing("ctrl+k"), ...overlays("ctrl+k") }, hint: (app) => (app.overlay?.kind === "palette" ? undefined : "commands"), run: (app) => app.toggleOverlay("palette") },
  { id: "help.open", title: "Help", description: "Explains this screen and lists every key.", also: "keys shortcuts keyboard", keys: { ...panes("?", "f1"), search: ["f1"], ...writing("f1"), ...overlays("f1") }, hint: (app) => (app.overlay?.kind === "help" ? undefined : "help"), run: (app) => app.toggleOverlay("help") },
  { id: "pane.next", title: "Next pane", description: "Goes to the next pane, and from the last to the first.", also: "switch focus", keys: panes("tab"), hint: "next pane", run: (app) => app.focusBy(1, { around: true }) },
  { id: "pane.previous", title: "Previous pane", description: "Goes to the pane before, and from the first to the last.", also: "switch focus", keys: panes("shift+tab"), run: (app) => app.focusBy(-1, { around: true }) },
  { id: "pane.right", title: "Pane to the right", description: "Goes one pane to the right.", also: "focus", keys: panes("right", "l"), run: (app) => app.focusBy(1) },
  { id: "pane.left", title: "Pane to the left", description: "Goes one pane to the left.", also: "focus", keys: panes("left", "h"), run: (app) => app.focusBy(-1) },
  { id: "back", title: "Back", description: "Closes what's open, clears the search, or goes back a pane.", also: "close cancel", keys: { ...panes("escape"), search: ["escape"], ...overlays("escape") }, hint: (app) => (app.overlay ? "close" : app.search ? "clear" : app.focus === "note" ? "back" : undefined), run: (app) => app.back() },
  { id: "move.pageDown", title: "Page down", description: "Moves down by a whole screen.", keys: { ...panes("pagedown"), search: ["pagedown"], ...overlays("pagedown") }, run: (app) => app.page(1) },
  { id: "move.pageUp", title: "Page up", description: "Moves up by a whole screen.", keys: { ...panes("pageup"), search: ["pageup"], ...overlays("pageup") }, run: (app) => app.page(-1) },
  { id: "move.first", title: "Go to the top", description: "Goes to the first row or line.", also: "first start home", keys: panes("g", "home"), run: (app) => app.move(-Infinity) },
  { id: "move.last", title: "Go to the bottom", description: "Goes to the last row or line.", also: "last end", keys: panes("G", "end"), run: (app) => app.move(Infinity) },
  { id: "note.editOutside", title: "Edit note in your own editor", description: "Opens the note in the program that EDITOR names.", also: "external vim", keys: panes("E"), unavailable: notInTrash, leavesEditor: true, run: (app) => app.editOutside() },
  { id: "editor.copy", title: "Copy the selected text", description: "Copies what's selected to the clipboard.", keys: writing("ctrl+c"), hint: "copy", passes: true, unavailable: (app) => (app.selecting ? undefined : "No text is selected."), run: (app) => void app.copySelection() },
  { id: "quit", title: "Quit", description: "Saves everything and closes quill.", also: "exit close leave", keys: { ...panes("q", "ctrl+c"), search: ["ctrl+c"], name: ["ctrl+c"], choose: ["ctrl+c"], confirm: ["ctrl+c"], ...writing("ctrl+c"), ...overlays("ctrl+c") }, hint: (app) => (!app.overlay && app.selecting ? undefined : "quit"), run: (app) => app.quit() },
];

const scrolls = (app: App) => (app.focus !== "note" && app.maxScroll > 0 ? "scroll" : undefined);

/** The keys that do `command` right now. */
const keysNow = (command: Command, app: App): readonly string[] => command.keys[app.context] ?? [];

const PANE_CONTEXTS: readonly Context[] = ["notebooks", "notes", "preview"];
const WRITING_CONTEXTS: readonly Context[] = ["editor", "title", "tags"];
const QUESTION_CONTEXTS: readonly Context[] = ["name", "choose", "confirm"];

/** Why `command` can't be run from the palette or help, over whatever they were opened on. */
export function whyNot(command: Command, app: App): string | undefined {
  const { under } = app;
  if (command.keys[under]) return command.unavailable?.(app);
  const places = Object.keys(command.keys) as Context[];
  const forPanes = places.length === 0 || places.some((place) => PANE_CONTEXTS.includes(place));
  const writing = WRITING_CONTEXTS.includes(under);
  if (forPanes) {
    if (writing && !command.leavesEditor) {
      const [esc] = COMMANDS.find(({ id }) => id === "editor.leave")?.keys[under] ?? [];
      return `Stop editing first${esc === undefined ? "" : `, with ${label(esc)}`}.`;
    }
    const panes = places.filter((place) => PANE_CONTEXTS.includes(place));
    if (!command.everywhere && panes.length > 0 && !panes.includes(app.pane)) return panes.includes("notebooks") ? "Only in the Library." : panes.includes("notes") ? "Only in the list of notes." : "Only while reading a note.";
    return command.unavailable?.(app);
  }
  if (command.everywhere && writing) return command.unavailable?.(app);
  if (places.includes("editor")) return writing ? "Only in the note's text." : "Only while editing a note.";
  if (places.some((place) => WRITING_CONTEXTS.includes(place))) return "Only while editing a note.";
  if (places.includes("search")) return "Only while typing a search.";
  if (places.some((place) => QUESTION_CONTEXTS.includes(place))) return "Only while quill asks you something.";
  if (places.includes("finder")) return "Only while finding a note.";
  return "Choose another command to run.";
}

/** Closes the overlay and does what's chosen in it, or says why that can't be done. */
function runChosen(app: App): void | Promise<void> {
  const command = app.overlay?.chosen;
  if (!command) return;
  const reason = whyNot(command, app);
  if (reason) return app.say({ kind: "info", text: reason });
  app.ran(command.id);
  app.closeOverlay();
  // What has no key here leaves the text field, as the user would to press its key.
  if (!command.keys[app.context] && !WRITING_CONTEXTS.some((context) => command.keys[context])) app.leaveField();
  return command.run(app);
}

/** Does what `key` means right now. False when it means nothing, so a text field can have it. */
export function press(app: App, key: string): boolean {
  const command = COMMANDS.find((command) => keysNow(command, app).includes(key) && !(command.passes && command.unavailable?.(app)));
  // While something else has the terminal, a key that still arrives here isn't for the app.
  if (app.busy) return true;
  if (!command) return false;
  // A question covers the message, so it hasn't been read.
  if (app.message && !app.prompt) app.say(undefined);
  const reason = command.unavailable?.(app);
  if (reason) app.say({ kind: "info", text: reason });
  else void command.run(app);
  return true;
}

/** What can be done right now, as [keys, word] pairs for the footer. */
export function hints(app: App): ReadonlyArray<readonly [string, string]> {
  const shown = new Map<string, string>();
  for (const command of COMMANDS) {
    const [key] = keysNow(command, app);
    const word = typeof command.hint === "function" ? command.hint(app) : command.hint;
    if (key === undefined || word === undefined || command.unavailable?.(app)) continue;
    const before = shown.get(word);
    shown.set(word, before === undefined ? label(key) : label(key).length > 1 || before.length > 1 ? `${before}/${label(key)}` : `${before}${label(key)}`);
  }
  const all = [...shown].map(([word, keys]) => [keys, word] as const);
  // With a search on there's one line for them, and the way out of it has to fit.
  return app.search && !app.overlay ? [...all.filter(([, word]) => word === "clear"), ...all.filter(([, word]) => word !== "clear")] : all;
}

const LABELS: Record<string, string> = { pageup: "pgup", pagedown: "pgdn", "shift+up": "shift+↑", "shift+down": "shift+↓", f1: "F1", up: "↑", down: "↓", left: "←", right: "→", return: "enter", escape: "esc", tab: "tab" };
/** A key as it's shown. */
export const label = (key: string) => LABELS[key] ?? key;
