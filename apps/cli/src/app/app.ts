import type { EditResult } from "../editor.js";
import { Cancelled, QuillError } from "../errors.js";
import type { Hit } from "../fuzzy.js";
import type { NoteSummary } from "../note.js";
import type { Notebook, Notes, OpenNote } from "../store/notes.js";
import { displayWidth, MAX_TITLE, truncate } from "../ui/format.js";
import type { Saver } from "../store/saver.js";
import type { Context } from "./commands.js";
import { EditSession } from "./edit-session.js";
import { clamp, type Layout, layoutFor, type Pane, PANES, scrollTop } from "./layout.js";
import { search } from "./search.js";

export interface Draft {
  title: string;
  body: string;
}

/** What the app asks of the program around it. Each may take the terminal over, and rejects with `Cancelled` when the user backs out. */
export interface Host {
  askForNote(draft: Draft | undefined): Promise<Draft>;
  confirmDelete(note: NoteSummary): Promise<boolean>;
  edit(note: OpenNote): Promise<EditResult>;
  copy(text: string): Promise<unknown>;
  /** The system clipboard's text, when it can be read. */
  readClipboard(): string | undefined;
  /** Writes text that couldn't be saved to a file, and returns its path. */
  rescue(note: OpenNote): Promise<string>;
  /** `files` have the text that couldn't be saved. */
  quit(files: readonly string[]): void;
}

/** What the app asks of the text area, which owns the text while a note is edited. */
export interface TextArea {
  onEdit: (() => void) | undefined;
  readonly plainText: string;
  getSelectedText(): string;
  undo(): boolean;
  redo(): boolean;
  cut(): string;
  paste(text: string): void;
  focus(): void;
}

/** What the footer shows instead of the keys: an outcome, or a problem with what to do about it. */
export type Message = { kind: "done" | "info"; text: string } | { kind: "error"; text: string; hint: string };

export interface Search {
  query: string;
  /** Letters go to the query. Otherwise the search is on as a filter, and the keys are the list's. */
  typing: boolean;
  /** Undefined until the first matches are in. */
  hits?: readonly Hit[];
  /** Whether the texts have been searched too. */
  done: boolean;
}

/** How long a message about something that worked stays. */
const MESSAGE_MS = 1200;

/**
 * Everything the app shows, and the only place it changes. It owns the focus,
 * the selection and the search, works out the layout, and holds one note's
 * text at a time. It knows nothing about keys (commands.ts) or drawing
 * (view.tsx), which reads it and subscribes to changes.
 */
export class App {
  focus: Pane = "notes";
  layout: Layout;
  /** Every note, most recently edited first. */
  all: readonly NoteSummary[] = [];
  notebooks: readonly Notebook[] = [];
  /** 0 is "All notes"; the notebooks follow. */
  notebook = 0;
  notebooksTop = 0;
  /** Index into `listed`. */
  selected = 0;
  top = 0;
  /** The selected note with its text, or why it can't be read. */
  opened: OpenNote | QuillError | undefined;
  /** Lines the note is scrolled down by. */
  scroll = 0;
  /** How many lines the note's text takes on screen, as last drawn. */
  noteLines = 0;
  search: Search | undefined;
  /** The note in the editor. */
  editing: EditSession | undefined;
  /** The text area the keys go to: the text's, or the title's. On screen while editing, once it has been drawn. */
  area: TextArea | undefined;
  #fields: { text: TextArea; title: TextArea } | undefined;
  /** The line the cursor is on, and how many there are. */
  cursor = { line: 1, lines: 1 };
  message: Message | undefined;

  /** The notes in the chosen notebook. */
  #inNotebook: readonly NoteSummary[] = [];
  #version = 0;
  readonly #listeners = new Set<() => void>();
  #stopSearch: (() => void) | undefined;
  #messageTimer: ReturnType<typeof setTimeout> | undefined;
  #draft: Draft | undefined;
  #busy = false;
  /** Notes whose text may not be on disk yet, by id: the one being edited, and ones just left. */
  readonly #sessions = new Map<string, EditSession>();
  /** The last text copied or cut here, for when the system clipboard can't be read. */
  #clipboard = "";
  /** The user has been told that quitting leaves text that couldn't be saved. */
  #warned = false;

  constructor(
    private readonly store: Notes,
    private readonly saver: Saver,
    private readonly host: Host,
    readonly location: string | undefined,
    size: { columns: number; rows: number },
  ) {
    this.layout = layoutFor(size.columns, size.rows, this.focus);
    this.#load();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };
  /** Changes whenever anything shown did. */
  readonly version = (): number => this.#version;

  /** The notes in the list: the notebook's, or the ones that match the search. */
  get listed(): readonly NoteSummary[] {
    return this.#hitNotes ?? this.#inNotebook;
  }
  #hitNotes: readonly NoteSummary[] | undefined;

  get selectedNote(): NoteSummary | undefined {
    return this.listed[this.selected];
  }
  get hit(): Hit | undefined {
    return this.search?.hits?.[this.selected];
  }
  /** Rows of the note's text on screen, under its details and a blank line. */
  get noteRows(): number {
    return Math.max(1, this.layout.height - 2);
  }
  get maxScroll(): number {
    return Math.max(0, this.noteLines - this.noteRows);
  }
  /** What the keys go to. */
  get context(): Context {
    if (this.editing) return this.area && this.area === this.#fields?.title ? "title" : "editor";
    if (this.search?.typing) return "search";
    return this.focus === "note" ? "preview" : this.focus;
  }
  /** Whether another program has the terminal, or a question is open. */
  get busy(): boolean {
    return this.#busy;
  }

  resize(columns: number, rows: number): void {
    this.layout = layoutFor(columns, rows, this.focus);
    this.#keepOnScreen();
    this.#changed();
  }

  /** Called with how many lines the text took once it's drawn: only the drawing knows how it wraps. */
  measured(lines: number): void {
    if (lines === this.noteLines) return;
    this.noteLines = lines;
    this.scroll = Math.min(this.scroll, this.maxScroll);
    this.#changed();
  }

  focusOn(pane: Pane): void {
    this.focus = pane;
    this.layout = layoutFor(this.layout.columns, this.layout.rows, pane);
    this.#changed();
  }
  /** The next pane to the right (or left), stopping at the edge or going around. */
  focusBy(by: 1 | -1, { around = false } = {}): void {
    const next = PANES.indexOf(this.focus) + by;
    this.focusOn(PANES[around ? (next + PANES.length) % PANES.length : clamp(next, 0, PANES.length - 1)]!);
  }

  /** Moves in the focused pane by rows (±Infinity: to an end). */
  move(by: number): void {
    if (this.focus === "note") return this.scrollNote(by);
    if (this.focus === "notebooks") {
      const next = clamp(this.notebook + by, 0, this.notebooks.length);
      if (next !== this.notebook) this.#chooseNotebook(next);
    } else {
      const next = clamp(this.selected + by, 0, Math.max(0, this.listed.length - 1));
      if (next !== this.selected) this.#select(next);
    }
    this.#changed();
  }
  page(direction: 1 | -1): void {
    this.move(direction * (this.focus === "note" ? this.noteRows : this.layout.height));
  }
  scrollNote(by: number): void {
    this.scroll = clamp(this.scroll + by, 0, this.maxScroll);
    this.#changed();
  }

  /** Starts typing a search, or goes back to the one that's on. */
  startSearch(): void {
    this.focusOn("notes");
    this.search = { query: "", done: true, ...this.search, typing: true };
    this.#changed();
  }
  setQuery(query: string): void {
    this.#stopSearch?.();
    this.#stopSearch = undefined;
    if (!query.trim()) {
      this.search = { query, typing: true, done: true };
      this.#hitNotes = undefined;
      this.#select(0);
      return this.#changed();
    }
    // The last matches stay until the first new ones are in, so the list doesn't flash.
    this.search = { ...this.search, query, typing: true, done: false };
    this.#runSearch(query, () => undefined);
    this.#changed();
  }
  /** Keeps the matches and gives the keys back to the list. */
  finishSearch(): void {
    if (!this.search?.query.trim()) return this.clearSearch();
    this.search = { ...this.search, typing: false };
    this.#changed();
  }
  /** Shows every note again, with the same one selected. */
  clearSearch(): void {
    const id = this.selectedNote?.id;
    this.#stopSearch?.();
    this.#stopSearch = undefined;
    this.search = undefined;
    this.#hitNotes = undefined;
    this.#select(this.#indexOf(id) ?? 0);
    this.#changed();
  }
  /** Esc: drops the search, or goes back a pane. */
  back(): void {
    if (this.search) this.clearSearch();
    else this.focusBy(-1);
  }

  async newNote(): Promise<void> {
    await this.#task(async () => {
      this.#draft = await this.host.askForNote(this.#draft).catch((error: unknown) => {
        this.#draft = undefined;
        throw error;
      });
      // If this fails, the next new note starts from the draft.
      const note = this.store.create({ ...this.#draft, tags: [] });
      this.#draft = undefined;
      this.#show(note.id);
      return { kind: "done", text: `Saved ${named(note)}` };
    });
  }

  /** The edit of the note on screen, in the editor or just left. */
  get session(): EditSession | undefined {
    return this.editing ?? (this.selectedNote && this.#sessions.get(this.selectedNote.id));
  }

  /** Opens the selected note in the editor. */
  startEditing(): void {
    const id = this.selectedNote?.id;
    if (id === undefined) return;
    const note = this.#read(id);
    this.opened = note;
    if (note instanceof QuillError) return this.say({ kind: "error", text: note.message, hint: note.hint });
    let session = this.#sessions.get(id);
    if (!session) this.#sessions.set(id, (session = new EditSession(note, this.saver, (session) => this.#edited(session))));
    this.editing = session;
    this.cursor = { line: 1, lines: 1 };
    this.focusOn("note");
  }
  /** Shows the note again, with the text as it was left. Saving goes on behind it. */
  stopEditing(): void {
    const session = this.editing;
    if (!session) return;
    this.detach();
    this.editing = undefined;
    this.opened = session.note;
    this.#changed();
    void session.flush().then(() => this.#settle(session));
  }
  /** The text areas are on screen and have the text and the title. */
  attach(text: TextArea, title: TextArea): void {
    const session = this.editing;
    if (!session) return;
    this.#fields = { text, title };
    this.area = text;
    text.onEdit = () => session.edited();
    title.onEdit = () => session.retitle(title.plainText);
    session.attach(() => text.plainText);
    text.focus();
  }
  /** The text areas are about to go, so the text has to be read now. */
  detach(area = this.#fields?.text): void {
    const fields = this.#fields;
    if (!fields || fields.text !== area) return;
    fields.text.onEdit = fields.title.onEdit = undefined;
    this.#fields = this.area = undefined;
    this.editing?.detach();
  }
  /** Moves the keys to the title or the text. */
  editField(name: "text" | "title"): void {
    if (!this.#fields) return;
    this.area = this.#fields[name];
    this.area.focus();
    this.#changed();
  }
  cursorAt(line: number, lines: number): void {
    if (line === this.cursor.line && lines === this.cursor.lines) return;
    this.cursor = { line, lines };
    this.#changed();
  }

  undo(): void {
    if (this.area?.undo() === false) this.say({ kind: "info", text: "Nothing to undo." });
  }
  redo(): void {
    if (this.area?.redo() === false) this.say({ kind: "info", text: "Nothing to redo." });
  }
  /** False when nothing is selected. */
  copySelection(): boolean {
    const text = this.area?.getSelectedText();
    if (!text) return false;
    this.#toClipboard(text, "Copied the selected text");
    return true;
  }
  cut(): void {
    const text = this.area?.cut();
    if (text) this.#toClipboard(text, "Cut the selected text");
    else this.say({ kind: "info", text: "Select text with shift and the arrows to cut it." });
  }
  paste(): void {
    const text = this.host.readClipboard() ?? this.#clipboard;
    if (text) this.area?.paste(text);
    else this.say({ kind: "info", text: "There's no text to paste." });
  }
  /** Not a task: keys typed meanwhile are text. */
  #toClipboard(text: string, done: string): void {
    this.#clipboard = text;
    this.host.copy(text).then(
      () => this.say({ kind: "done", text: done }),
      (error: unknown) => this.say({ kind: "error", text: `Couldn't copy: ${String(error)}`, hint: "ctrl+v still pastes it here." }),
    );
  }

  /** A session's save state changed. */
  #edited(session: EditSession): void {
    if (session.state === "saved") this.#warned = false;
    const before = session.copied?.from;
    if (before !== undefined && this.#sessions.get(before) === session) {
      this.#sessions.delete(before);
      this.#sessions.set(session.id, session);
    }
    if (session !== this.editing && session.state === "saved") this.#settle(session);
    this.#changed();
  }
  /** After an edited note is left and saved: reads the list again, and says if the text went into another note. */
  #settle(session: EditSession): void {
    if (session === this.editing || session.state !== "saved" || !this.#sessions.delete(session.id)) return;
    const { copied, id } = session;
    this.#show(copied && this.selectedNote?.id === copied.from ? id : this.selectedNote?.id);
    if (copied) this.say({ kind: "error", ...copiedText(copied, id) });
    else this.#changed();
  }

  /** Saves everything. Gives the notes that couldn't be. */
  async #flush(): Promise<EditSession[]> {
    const sessions = [...this.#sessions.values()];
    const saved = await Promise.all(sessions.map((session) => session.flush()));
    return sessions.filter((_, i) => !saved[i]);
  }
  /** Puts what couldn't be saved into files, and gives their paths. */
  async #rescue(sessions: readonly EditSession[]): Promise<string[]> {
    const files: string[] = [];
    for (const session of sessions) {
      files.push(await this.host.rescue(session.note));
      session.discard();
      this.#sessions.delete(session.id);
    }
    return files;
  }
  /** Before the app closes, however it does: saves what's left, or puts it into files, whose paths it gives. */
  async finish(): Promise<string[]> {
    return this.#rescue(await this.#flush());
  }

  async editOutside(): Promise<void> {
    await this.#withNote(async (note) => {
      const { note: saved, conflict, changed } = await this.host.edit(note);
      this.#show(saved.id);
      if (conflict) {
        return { kind: "info", text: `${note.id} ${conflict === "deleted" ? "was deleted" : "changed"} while you were editing, so your text is in a new note, ${saved.id}.` };
      }
      return changed ? { kind: "done", text: `Saved ${named(saved)}` } : { kind: "info", text: `No changes to ${note.id}; nothing saved.` };
    });
  }

  async deleteNote(): Promise<void> {
    const note = this.selectedNote;
    if (!note) return;
    await this.#task(async () => {
      if (!(await this.host.confirmDelete(note))) return undefined;
      this.store.remove(note.id);
      this.#sessions.get(note.id)?.discard();
      this.#sessions.delete(note.id);
      this.#show();
      return { kind: "done", text: `Deleted ${named(note)}` };
    });
  }

  /** Copies the whole text, however much is on screen, or the title when there's no text. */
  async copyNote(): Promise<void> {
    await this.#withNote(async (note) => {
      await this.host.copy(note.body || note.title);
      return { kind: "done", text: `Copied ${named(note)}` };
    });
  }

  /** Quits once everything is saved. If something can't be, says so first, and next time puts it into a file. */
  async quit(): Promise<void> {
    if (this.#sessions.size === 0) return this.host.quit([]);
    let files: string[] | undefined;
    await this.#task(async () => {
      const failed = await this.#flush();
      if (failed.length > 0 && !this.#warned) {
        this.#warned = true;
        return { kind: "error", text: `Not saved: ${failed[0]!.problem?.message ?? ""}`, hint: "Press ctrl+c again to quit and keep your text in a file." };
      }
      files = await this.#rescue(failed);
      return undefined;
    });
    if (files) this.host.quit(files);
  }

  /** Says where text is that couldn't be saved at an earlier time. */
  remindOf(files: readonly string[]): void {
    const [file] = files;
    if (!file) return;
    const room = this.layout.width - 2;
    const text = files.length === 1 ? "Unsaved changes are in this file until you delete it:" : `Unsaved changes are in ${files.length} files until you delete them. The first:`;
    // The path has to be there whole, over both lines if it takes them.
    if (displayWidth(file) <= room) this.say({ kind: "error", text, hint: file });
    else this.say({ kind: "error", text: `Unsaved: ${file.slice(0, room - 9)}`, hint: file.slice(room - 9) });
  }

  say(message: Message | undefined): void {
    clearTimeout(this.#messageTimer);
    this.message = message;
    // An error stays until the next key, so it can be read.
    if (message && message.kind !== "error") this.#messageTimer = setTimeout(() => this.say(undefined), MESSAGE_MS);
    this.#changed();
  }

  close(): void {
    clearTimeout(this.#messageTimer);
    this.#stopSearch?.();
    this.#listeners.clear();
  }

  #changed(): void {
    this.#version++;
    for (const listener of this.#listeners) listener();
  }

  /** Runs something that takes a while, ignoring keys meanwhile, then says how it went. */
  async #task(work: () => Promise<Message | undefined>): Promise<void> {
    this.#busy = true;
    try {
      this.say(await work());
    } catch (error) {
      if (error instanceof Cancelled) this.say({ kind: "info", text: error.message });
      else if (error instanceof QuillError) this.say({ kind: "error", text: error.message, hint: error.hint });
      else this.say({ kind: "error", text: `Something went wrong: ${error instanceof Error ? error.message : String(error)}`, hint: "Check the note before you try again." });
    } finally {
      this.#busy = false;
    }
  }
  /** Runs `work` on the selected note as it is now. */
  async #withNote(work: (note: OpenNote) => Promise<Message | undefined>): Promise<void> {
    const id = this.selectedNote?.id;
    if (id === undefined) return;
    await this.#task(async () => {
      // Another program reads the note from the disk.
      const session = this.#sessions.get(id);
      if (session && !(await session.flush())) throw session.problem;
      const note = this.#read(session?.id ?? id);
      if (note instanceof QuillError) throw note;
      return work(note);
    });
  }

  #read(id: string): OpenNote | QuillError {
    const session = this.#sessions.get(id);
    if (session) return session.note;
    try {
      return this.store.get(id) ?? new QuillError(`The note ${id} was deleted by another program.`, "Press q, then run quill again to refresh the list.");
    } catch (error) {
      if (error instanceof QuillError) return error;
      throw error;
    }
  }

  #load(): void {
    const chosen = this.notebooks[this.notebook - 1]?.seq;
    this.all = this.store.list();
    this.notebooks = this.store.notebooks();
    this.notebook = this.notebooks.findIndex((notebook) => notebook.seq === chosen) + 1;
    this.#filter();
    this.#select(this.selected);
  }
  #filter(): void {
    const notebook = this.notebooks[this.notebook - 1];
    this.#inNotebook = notebook ? this.all.filter((note) => notebook.noteIds.has(note.id)) : this.all;
  }
  #chooseNotebook(index: number): void {
    this.notebook = index;
    this.#filter();
    this.#keepOnScreen();
    if (this.search) this.#searchAgain();
    else this.#select(0);
  }

  /** Reads the list again after a write, and selects the note `id`; without one the selection stays where it is, on the next note. */
  #show(id?: string): void {
    this.#stopSearch?.();
    this.#load();
    if (id !== undefined && !this.#inNotebook.some((note) => note.id === id)) {
      this.notebook = 0;
      this.#filter();
    }
    if (this.search) this.#searchAgain(id);
    else this.#select(this.#indexOf(id) ?? this.selected);
  }

  /** Runs the same search on what's there now. A new or edited note that doesn't match it is shown anyway, by ending the search. */
  #searchAgain(id?: string): void {
    const query = this.search?.query ?? "";
    if (!query.trim()) return this.#select(this.#indexOf(id) ?? 0);
    // What's shown meanwhile may hold notes that are gone.
    const ids = new Set(this.#inNotebook.map((note) => note.id));
    const hits = this.search?.hits?.filter((hit) => ids.has(hit.note.id)) ?? [];
    this.search = { ...this.search!, hits, done: false };
    this.#hitNotes = hits.map((hit) => hit.note);
    this.#select(this.#indexOf(id) ?? this.selected);
    this.#runSearch(query, () => id);
  }
  #runSearch(query: string, want: () => string | undefined): void {
    this.#stopSearch?.();
    let first = true;
    this.#stopSearch = search(query, this.#inNotebook, () => this.store.each(), (hits, done) => {
      const id = want() ?? (first ? undefined : this.selected > 0 ? this.selectedNote?.id : undefined);
      first = false;
      this.search = { ...this.search!, hits, done };
      this.#hitNotes = hits.map((hit) => hit.note);
      const index = this.#indexOf(id);
      if (done && want() !== undefined && index === undefined) {
        this.search = undefined;
        this.#hitNotes = undefined;
        this.#select(this.#indexOf(id) ?? 0);
      } else this.#select(index ?? 0);
      this.#changed();
    });
  }

  #indexOf(id: string | undefined): number | undefined {
    const index = id === undefined ? -1 : this.listed.findIndex((note) => note.id === id);
    return index < 0 ? undefined : index;
  }

  /** Selects the note at `index` (or the nearest) and reads its text. */
  #select(index: number): void {
    this.selected = clamp(index, 0, Math.max(0, this.listed.length - 1));
    this.#keepOnScreen();
    this.scroll = 0;
    const id = this.selectedNote?.id;
    this.opened = id === undefined ? undefined : this.#read(id);
  }
  #keepOnScreen(): void {
    const rows = this.layout.height;
    this.top = scrollTop(this.top, this.selected, rows, this.listed.length);
    this.notebooksTop = scrollTop(this.notebooksTop, this.notebook, rows, this.notebooks.length + 1);
    this.scroll = Math.min(this.scroll, this.maxScroll);
  }
}

/** Says where the text went after another program got to the note first. */
export const copiedText = ({ from, why }: NonNullable<EditSession["copied"]>, id: string) => ({
  text: `Another program ${why} ${from} while you were editing.`,
  hint: `Your text is in a new note, ${id}.${why === "changed" ? ` ${from} has the other version.` : ""}`,
});

const named = (note: NoteSummary) => `${note.id}  ${truncate(note.title, MAX_TITLE)}`;
