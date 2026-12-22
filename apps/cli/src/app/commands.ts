import type { App } from "./app.js";

/**
 * What the keys go to: a pane, or something that takes them over, such as a
 * text field. A new one starts with no keys, so it can't set off what's under it.
 */
export type Context = "notebooks" | "notes" | "preview" | "search" | "editor" | "title" | "tags" | "name" | "choose" | "confirm";
type Keys = Partial<Record<Context, readonly string[]>>;

/** The same keys in every pane. */
const panes = (...keys: string[]): Keys => ({ notebooks: keys, notes: keys, preview: keys });

/** The same keys in the note's text, its title and its tags. */
const writing = (...keys: string[]): Keys => ({ editor: keys, title: keys, tags: keys });

/**
 * Everything the user can do, once. Which key does what, and the hints in the
 * footer, both come from here, so they can't disagree. A key is written as
 * keys.ts names it: "j", "J", "ctrl+c", "shift+down", "escape".
 */
export interface Command {
  id: string;
  title: string;
  /** What it does, in one sentence. */
  description?: string;
  /** Its keys in each context. It has none in a context that's left out. */
  keys: Keys;
  /** Its word in the footer. Commands with the same word share one hint, like ↑↓ move. */
  hint?: string | ((app: App) => string | undefined);
  /** Why it can't be done now. */
  unavailable?(app: App): string | undefined;
  run(app: App): void | Promise<void>;
}

const needsNotebook = (app: App) => (app.notebook ? undefined : "Choose a notebook in the left pane first.");
/** Left out of the footer in the left pane, where the notebook's own keys need the room. */
const noteHint = (word: string) => (app: App) => (app.focus === "notebooks" ? undefined : word);
const FOLDS: Record<string, string> = { true: "unfold", false: "fold" };

const needsNote = (app: App) => (app.selectedNote ? undefined : "No note is selected.");

/** In the footer's order. */
export const COMMANDS: readonly Command[] = [
  { id: "note.new", title: "New note", keys: panes("n"), hint: "new", run: (app) => app.newNote() },
  { id: "note.edit", title: "Edit note", keys: { ...panes("e"), notes: ["e", "return"], preview: ["e", "return"] }, hint: "edit", unavailable: needsNote, run: (app) => app.startEditing() },
  { id: "note.delete", title: "Delete note", keys: panes("d"), hint: "delete", unavailable: needsNote, run: (app) => app.deleteNote() },
  { id: "note.copy", title: "Copy note text", keys: panes("y"), hint: "copy", unavailable: needsNote, run: (app) => app.copyNote() },
  { id: "search.start", title: "Search notes", keys: panes("/"), hint: "search", run: (app) => app.startSearch() },
  { id: "move.up", title: "Move up", keys: { ...panes("up", "k"), search: ["up"], choose: ["up"] }, hint: "move", run: (app) => app.move(-1) },
  { id: "move.down", title: "Move down", keys: { ...panes("down", "j"), search: ["down"], choose: ["down"] }, hint: "move", run: (app) => app.move(1) },
  { id: "note.scrollDown", title: "Scroll the note down", keys: panes("J", "shift+down"), hint: (app) => scrolls(app), run: (app) => app.scrollNote(1) },
  { id: "note.scrollUp", title: "Scroll the note up", keys: panes("K", "shift+up"), hint: (app) => scrolls(app), run: (app) => app.scrollNote(-1) },
  { id: "search.finish", title: "Keep the matches", keys: { search: ["return"] }, hint: "done", run: (app) => app.finishSearch() },
  { id: "pane.open", title: "Open", keys: { notebooks: ["return"] }, hint: "open", run: (app) => app.focusBy(1) },
  { id: "place.fold", title: "Fold or unfold", description: "Hides or shows what's inside the notebook or tag.", keys: { notebooks: ["space"] }, hint: (app) => FOLDS[String(app.places[app.place]?.folded)], unavailable: (app) => (app.places[app.place]?.folded === undefined ? "There's nothing inside it." : undefined), run: (app) => app.fold() },
  { id: "notebook.new", title: "New notebook", description: "Makes a notebook inside the chosen one, or outside every notebook.", keys: panes("N"), hint: (app) => (app.focus === "notebooks" ? "new notebook" : undefined), run: (app) => app.newNotebook() },
  { id: "notebook.rename", title: "Rename notebook", description: "Gives the chosen notebook another name.", keys: { notebooks: ["R"] }, hint: "rename", unavailable: needsNotebook, run: (app) => app.renameNotebook() },
  { id: "notebook.move", title: "Move notebook", description: "Puts the chosen notebook inside another, with everything in it.", keys: { notebooks: ["M"] }, hint: "move notebook", unavailable: needsNotebook, run: (app) => app.moveNotebook() },
  { id: "notebook.delete", title: "Delete notebook", description: "Deletes the chosen notebook, after asking. Its notes are kept, one level up.", keys: { notebooks: ["D"] }, hint: "delete notebook", unavailable: needsNotebook, run: (app) => app.deleteNotebook() },
  { id: "note.move", title: "Move note to a notebook", description: "Puts the note in the notebook whose name you type.", keys: panes("m"), hint: noteHint("to notebook"), unavailable: (app) => needsNote(app) ?? (app.notebooks.length === 0 ? "There are no notebooks yet. Press N to make one." : undefined), run: (app) => app.moveNote() },
  { id: "note.favorite", title: "Favorite or unfavorite note", description: "Adds the note to Favorites, or takes it out.", keys: panes("f"), hint: noteHint("favorite"), unavailable: needsNote, run: (app) => app.toggle("favorite") },
  { id: "note.pin", title: "Pin or unpin note", description: "Keeps the note at the top of its lists, or lets it go.", keys: panes("p"), hint: noteHint("pin"), unavailable: needsNote, run: (app) => app.toggle("pinned") },
  { id: "note.archive", title: "Archive or unarchive note", description: "Moves the note to Archive, out of every other list, or brings it back.", keys: panes("a"), hint: noteHint("archive"), unavailable: needsNote, run: (app) => app.toggle("archived") },
  { id: "prompt.submit", title: "Answer the question", description: "Does what the question at the bottom asks.", keys: { name: ["return"], choose: ["return"], confirm: ["y"] }, hint: (app) => (app.prompt?.kind === "confirm" ? "yes, delete" : app.prompt?.kind === "choose" ? (app.options.length > 0 ? "choose" : undefined) : "done"), unavailable: (app) => (app.prompt ? undefined : "No question is open."), run: (app) => app.submitPrompt() },
  { id: "prompt.cancel", title: "Cancel the question", description: "Closes the question at the bottom and changes nothing.", keys: { name: ["escape"], choose: ["escape"], confirm: ["escape", "n"] }, hint: "cancel", unavailable: (app) => (app.prompt ? undefined : "No question is open."), run: (app) => app.cancelPrompt() },
  { id: "editor.leave", title: "Stop editing", keys: writing("escape"), hint: "done", run: (app) => app.stopEditing() },
  { id: "editor.title", title: "Edit the title", keys: { editor: ["ctrl+t"], tags: ["up"] }, hint: "title", run: (app) => app.editField("title") },
  { id: "editor.tags", title: "Edit the tags", description: "Moves the cursor to the tags, which are separated by commas.", keys: { title: ["tab", "ctrl+t"] }, hint: "tags", run: (app) => app.editField("tags") },
  { id: "editor.text", title: "Edit the text", keys: { title: ["return", "down"], tags: ["return", "down", "tab", "ctrl+t"] }, hint: "text", run: (app) => app.editField("text") },
  { id: "editor.undo", title: "Undo", keys: writing("ctrl+z"), hint: "undo", run: (app) => app.undo() },
  { id: "editor.redo", title: "Redo", keys: writing("ctrl+y"), hint: "redo", run: (app) => app.redo() },
  { id: "editor.cut", title: "Cut", keys: writing("ctrl+x"), hint: "cut", run: (app) => app.cut() },
  { id: "editor.paste", title: "Paste", keys: writing("ctrl+v"), hint: "paste", run: (app) => app.paste() },
  { id: "pane.next", title: "Next pane", keys: panes("tab"), hint: "next pane", run: (app) => app.focusBy(1, { around: true }) },
  { id: "pane.previous", title: "Previous pane", keys: panes("shift+tab"), run: (app) => app.focusBy(-1, { around: true }) },
  { id: "pane.right", title: "Pane to the right", keys: panes("right", "l"), run: (app) => app.focusBy(1) },
  { id: "pane.left", title: "Pane to the left", keys: panes("left", "h"), run: (app) => app.focusBy(-1) },
  { id: "back", title: "Back", keys: { ...panes("escape"), search: ["escape"] }, hint: (app) => (app.search ? "clear" : app.focus === "note" ? "back" : undefined), run: (app) => app.back() },
  { id: "move.pageDown", title: "Page down", keys: { ...panes("pagedown"), search: ["pagedown"] }, run: (app) => app.page(1) },
  { id: "move.pageUp", title: "Page up", keys: { ...panes("pageup"), search: ["pageup"] }, run: (app) => app.page(-1) },
  { id: "move.first", title: "Go to the top", keys: panes("g", "home"), run: (app) => app.move(-Infinity) },
  { id: "move.last", title: "Go to the bottom", keys: panes("G", "end"), run: (app) => app.move(Infinity) },
  { id: "note.editOutside", title: "Edit note in your own editor", keys: panes("E"), hint: "your editor", unavailable: needsNote, run: (app) => app.editOutside() },
  // In the editor, ctrl+c copies when text is selected.
  { id: "quit", title: "Quit", keys: { ...panes("q", "ctrl+c"), search: ["ctrl+c"], name: ["ctrl+c"], choose: ["ctrl+c"], confirm: ["ctrl+c"], ...writing("ctrl+c") }, hint: (app) => (app.selecting ? "copy" : "quit"), run: (app) => (app.editing && app.copySelection() ? undefined : app.quit()) },
];

const scrolls = (app: App) => (app.focus !== "note" && app.maxScroll > 0 ? "scroll" : undefined);

/** The keys that do `command` right now. */
const keysNow = (command: Command, app: App): readonly string[] => command.keys[app.context] ?? [];

/** Does what `key` means right now. False when it means nothing, so a text field can have it. */
export function press(app: App, key: string): boolean {
  const command = COMMANDS.find((command) => keysNow(command, app).includes(key));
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
  return [...shown].map(([word, keys]) => [keys, word]);
}

const LABELS: Record<string, string> = { up: "↑", down: "↓", left: "←", right: "→", return: "enter", escape: "esc", tab: "tab" };
const label = (key: string) => LABELS[key] ?? key;
