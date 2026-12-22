import type { App } from "./app.js";
import type { Pane } from "./layout.js";

/**
 * Everything the user can do, once. Which key does what, and the hints in the
 * footer, both come from here, so they can't disagree. A key is written as
 * keys.ts names it: "j", "J", "ctrl+c", "shift+down", "escape".
 */
export interface Command {
  id: string;
  title: string;
  keys: readonly string[];
  /** The keys that still do this while letters go to a text field. */
  typing?: readonly string[];
  /** The panes where it applies. Everywhere, if left out. */
  panes?: readonly Pane[];
  /** Its word in the footer. Commands with the same word share one hint, like ↑↓ move. */
  hint?: string | ((app: App) => string | undefined);
  /** Why it can't be done now. */
  unavailable?(app: App): string | undefined;
  run(app: App): void | Promise<void>;
}

const needsNote = (app: App) => (app.selectedNote ? undefined : "No note is selected.");

/** In the footer's order. */
export const COMMANDS: readonly Command[] = [
  { id: "note.new", title: "New note", keys: ["n"], hint: "new", run: (app) => app.newNote() },
  { id: "note.edit", title: "Edit note in your editor", keys: ["e"], hint: "edit", unavailable: needsNote, run: (app) => app.editNote() },
  { id: "note.delete", title: "Delete note", keys: ["d"], hint: "delete", unavailable: needsNote, run: (app) => app.deleteNote() },
  { id: "note.copy", title: "Copy note text", keys: ["y"], hint: "copy", unavailable: needsNote, run: (app) => app.copyNote() },
  { id: "search.start", title: "Search notes", keys: ["/"], hint: "search", run: (app) => app.startSearch() },
  { id: "move.up", title: "Move up", keys: ["up", "k"], typing: ["up"], hint: "move", run: (app) => app.move(-1) },
  { id: "move.down", title: "Move down", keys: ["down", "j"], typing: ["down"], hint: "move", run: (app) => app.move(1) },
  { id: "note.scrollDown", title: "Scroll the note down", keys: ["J", "shift+down"], hint: (app) => scrolls(app), run: (app) => app.scrollNote(1) },
  { id: "note.scrollUp", title: "Scroll the note up", keys: ["K", "shift+up"], hint: (app) => scrolls(app), run: (app) => app.scrollNote(-1) },
  { id: "search.finish", title: "Keep the matches", keys: [], typing: ["return"], hint: "done", run: (app) => app.finishSearch() },
  { id: "pane.open", title: "Open", keys: ["return"], panes: ["notebooks", "notes"], hint: "open", run: (app) => app.focusBy(1) },
  { id: "pane.next", title: "Next pane", keys: ["tab"], hint: "next pane", run: (app) => app.focusBy(1, { around: true }) },
  { id: "pane.previous", title: "Previous pane", keys: ["shift+tab"], run: (app) => app.focusBy(-1, { around: true }) },
  { id: "pane.right", title: "Pane to the right", keys: ["right", "l"], run: (app) => app.focusBy(1) },
  { id: "pane.left", title: "Pane to the left", keys: ["left", "h"], run: (app) => app.focusBy(-1) },
  { id: "back", title: "Back", keys: ["escape"], typing: ["escape"], hint: (app) => (app.search ? "clear" : app.focus === "note" ? "back" : undefined), run: (app) => app.back() },
  { id: "move.pageDown", title: "Page down", keys: ["pagedown"], typing: ["pagedown"], run: (app) => app.page(1) },
  { id: "move.pageUp", title: "Page up", keys: ["pageup"], typing: ["pageup"], run: (app) => app.page(-1) },
  { id: "move.first", title: "Go to the top", keys: ["g", "home"], run: (app) => app.move(-Infinity) },
  { id: "move.last", title: "Go to the bottom", keys: ["G", "end"], run: (app) => app.move(Infinity) },
  { id: "quit", title: "Quit", keys: ["q", "ctrl+c"], typing: ["ctrl+c"], hint: "quit", run: (app) => app.quit() },
];

const scrolls = (app: App) => (app.focus !== "note" && app.maxScroll > 0 ? "scroll" : undefined);

/** The keys that do `command` right now. */
const keysNow = (command: Command, app: App): readonly string[] =>
  command.panes && !command.panes.includes(app.focus) ? [] : app.search?.typing ? (command.typing ?? []) : command.keys;

/** Does what `key` means right now. False when it means nothing, so a text field can have it. */
export function press(app: App, key: string): boolean {
  const command = COMMANDS.find((command) => keysNow(command, app).includes(key));
  // While something else has the terminal, a key that still arrives here isn't for the app.
  if (app.busy) return true;
  if (!command) return false;
  if (app.message) app.say(undefined);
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
