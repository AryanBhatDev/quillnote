import type { EditResult } from "../editor.js";
import { Cancelled, QuillError } from "../errors.js";
import type { Hit } from "../fuzzy.js";
import type { ListedNote, NoteSummary } from "../note.js";
import type { Notebook, Notes, OpenNote } from "../store/notes.js";
import { MAX_TITLE, truncate } from "../ui/format.js";
import type { Saver } from "../store/saver.js";
import { counted, deleteForever } from "../store/trash.js";
import type { Context } from "./commands.js";
import { EditSession } from "./edit-session.js";
import { clamp, type Layout, layoutFor, type Pane, PANES, scrollTop } from "./layout.js";
import { Overlay, type OverlayKind } from "./overlay.js";
import { search } from "./search.js";

export interface Draft {
  title: string;
  body: string;
}

/** What the app asks of the program around it. Each may take the terminal over, and rejects with `Cancelled` when the user backs out. */
export interface Host {
  askForNote(draft: Draft | undefined): Promise<Draft>;
  confirmDelete(note: NoteSummary): Promise<boolean>;
  /** For what can't be undone. */
  confirmForever(question: string): Promise<boolean>;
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
  hasSelection(): boolean;
  getSelectedText(): string;
  selectAll(): boolean;
  undo(): boolean;
  redo(): boolean;
  cut(): string;
  paste(text: string): void;
  focus(): void;
}

/** What the footer shows instead of the keys: an outcome, a problem with what to do about it, or files, whose paths are shown whole. */
export type Message = { kind: "done" | "info"; text: string; /** Until the next key, because it says what to press. */ stays?: true } | { kind: "error"; text: string; hint: string } | { kind: "files"; text: string; files: readonly string[] };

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
  all: readonly ListedNote[] = [];
  notebooks: readonly Notebook[] = [];
  /** How many notes are in Trash. */
  trashed = 0;
  /** 0 is "All notes"; the notebooks follow, and then Trash. */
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
  /** The palette or help, over everything else, which stays as it is. */
  overlay: Overlay | undefined;
  /** Commands run from the palette or help, the last one first. */
  recent: readonly string[] = [];

  /** Notes deleted since quill opened, the last one at the end. */
  #deleted: string[] = [];
  /** The notes in the chosen notebook and those inside it, or in Trash. */
  #inNotebook: readonly ListedNote[] = [];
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
  /** How many copies the clipboard tool hasn't finished, so what it would read is older. */
  #copying = 0;
  /** The user has been told that quitting leaves text that couldn't be saved. */
  #warned = false;
  /** The files written so far for text that couldn't be saved, and what's in them. */
  readonly #kept = new Map<EditSession, { file: string; title: string; body: string }>();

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

  get inTrash(): boolean {
    return this.notebook === this.notebooks.length + 1;
  }
  get canUndoDelete(): boolean {
    return this.#deleted.length > 0;
  }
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
    return this.overlay?.kind ?? this.under;
  }
  /** What the keys go to once no overlay is open. */
  get under(): Context {
    if (this.editing) return this.area && this.area === this.#fields?.title ? "title" : "editor";
    if (this.search?.typing) return "search";
    return this.pane;
  }
  /** The focused pane, for when no text field has the keys. */
  get pane(): "notebooks" | "notes" | "preview" {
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
    if (this.overlay) return this.overlay.move(by), this.#changed();
    if (this.focus === "note") return this.scrollNote(by);
    if (this.focus === "notebooks") {
      const next = clamp(this.notebook + by, 0, this.notebooks.length + 1);
      if (next !== this.notebook) this.#chooseNotebook(next);
    } else {
      const next = clamp(this.selected + by, 0, Math.max(0, this.listed.length - 1));
      if (next !== this.selected) this.#select(next);
    }
    this.#changed();
  }
  page(direction: 1 | -1): void {
    if (this.overlay) return this.move(direction * this.overlay.rows);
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
    if (this.overlay) this.closeOverlay();
    else if (this.search) this.clearSearch();
    else this.focusBy(-1);
  }

  /** Opens the palette or help, or closes it when it's the one that's open. */
  toggleOverlay(kind: OverlayKind): void {
    if (this.overlay?.kind === kind) return this.closeOverlay();
    this.overlay = new Overlay(kind, this);
    this.#changed();
  }
  /** Gives the keys back to what had them. */
  closeOverlay(): void {
    this.overlay = undefined;
    this.area?.focus();
    this.#changed();
  }
  setOverlayQuery(query: string): void {
    this.overlay?.setQuery(query);
    this.#changed();
  }
  ran(id: string): void {
    this.recent = [id, ...this.recent.filter((other) => other !== id)];
  }
  /** Ends the typing in the editor or a search, so the panes have the keys. */
  leaveField(): void {
    if (this.editing) this.stopEditing();
    else if (this.search?.typing) this.finishSearch();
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

  /** Notes whose last save failed, also when another note is on screen. */
  get unsaved(): readonly EditSession[] {
    return [...this.#sessions.values()].filter(({ state }) => state === "failed");
  }
  /** Whether text is selected in the editor. */
  get selecting(): boolean {
    return this.area?.hasSelection() ?? false;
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

  /** Text was selected, or no longer is: ctrl+c means something else now. */
  selectionChanged(): void {
    this.#changed();
  }

  undo(): void {
    if (this.area?.undo() === false) this.say({ kind: "info", text: "Nothing to undo." });
  }
  redo(): void {
    if (this.area?.redo() === false) this.say({ kind: "info", text: "Nothing to redo." });
  }
  selectAll(): void {
    this.area?.selectAll();
    this.#changed();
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
    const text = (this.#copying > 0 ? undefined : this.host.readClipboard()) ?? this.#clipboard;
    if (text) this.area?.paste(text);
    else this.say({ kind: "info", text: "There's no text to paste." });
  }
  /** Not a task: keys typed meanwhile are text. */
  #toClipboard(text: string, done: string): void {
    this.#clipboard = text;
    this.#copying++;
    this.host.copy(text).finally(() => this.#copying--).then(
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
    if (session.state === "saved" && !session.copied) this.#retitle(session.details);
    if (session !== this.editing && session.state === "saved") this.#settle(session);
    this.#changed();
  }
  /** Shows a saved title in the list. The note moves to its new place when it's left, so the list stays still while typing. */
  #retitle({ id, title }: { id: string; title: string }): void {
    if ((this.all.find((note) => note.id === id)?.title ?? title) === title) return;
    const renamed = <T extends NoteSummary>(notes: readonly T[]) => notes.map((note) => (note.id === id ? { ...note, title } : note));
    this.all = renamed(this.all);
    this.#inNotebook = renamed(this.#inNotebook);
    this.#hitNotes &&= renamed(this.#hitNotes);
    // The letters that matched were the old title's.
    if (this.search?.hits) this.search = { ...this.search, hits: this.search.hits.map((hit) => (hit.note.id === id ? { ...hit, note: { ...hit.note, title }, title: [] } : hit)) };
  }
  /** After an edited note is left and saved: reads the list again, and says if the text went into another note. */
  #settle(session: EditSession): void {
    if (session === this.editing || session.state !== "saved" || !this.#sessions.delete(session.id)) return;
    const { copied, id } = session;
    const selected = this.selectedNote?.id;
    const { scroll } = this;
    this.#show(copied && selected === copied.from ? id : selected);
    // It may have taken a few tries, with the user reading something else by now.
    if (this.selectedNote?.id === selected) this.scroll = Math.min(scroll, this.maxScroll);
    if (copied) this.say({ kind: "error", ...copiedText(copied, id) });
    else this.#changed();
  }

  /** Saves everything. Gives the notes that couldn't be. */
  async #flush(): Promise<EditSession[]> {
    const sessions = [...this.#sessions.values()];
    // Text can still arrive while a save is under way, so again until only what failed is left.
    do await Promise.all(sessions.map((session) => session.flush()));
    while (sessions.some((session) => session.unsaved && session.state !== "failed"));
    return sessions.filter((session) => session.unsaved);
  }
  /** Puts what couldn't be saved into files. When one can't be written the others still are, and every note stays open for another try. */
  async #rescue(sessions: readonly EditSession[]): Promise<{ files: string[]; failure?: unknown }> {
    const files: string[] = [];
    let failure: unknown;
    for (const session of sessions) {
      const { note } = session;
      try {
        let kept = this.#kept.get(session);
        if (kept?.title !== note.title || kept.body !== note.body) {
          kept = { file: await this.host.rescue(note), title: note.title, body: note.body };
          this.#kept.set(session, kept);
        }
        files.push(kept.file);
      } catch (error) {
        failure ??= error;
      }
    }
    if (failure !== undefined) return { files, failure };
    for (const session of sessions) {
      session.discard();
      this.#sessions.delete(session.id);
    }
    return { files };
  }
  /** Before the app closes, however it does: saves what's left, or puts it into files. `failure` is why some of it couldn't be. */
  async finish(): Promise<{ files: string[]; failure?: unknown }> {
    const result = await this.#rescue(await this.#flush());
    for (const session of this.#sessions.values()) session.discard();
    return result;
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

  /** Moves the selected note to Trash, with what was typed last. */
  async deleteNote(): Promise<void> {
    const note = this.selectedNote;
    if (!note || this.inTrash) return;
    await this.#task(async () => {
      if (!(await this.host.confirmDelete(note))) return undefined;
      const session = this.#sessions.get(note.id);
      let file: string | undefined;
      if (session) {
        // Trash has to hold the newest text. A save still under way that found the note gone would put it into a new one.
        if (!(await session.flush()) && !(await session.idle())) throw session.problem;
        if (session.unsaved) {
          file = await this.host.rescue(session.note);
          if (!(await session.idle())) throw session.problem;
        }
      }
      // From here on nothing waits, so no save can start in between.
      const { id } = session ?? note;
      this.store.trash([id]);
      session?.discard();
      this.#sessions.delete(id);
      this.#deleted.push(id);
      this.#show();
      const moved = `Moved ${named(session?.note ?? note)} to Trash`;
      if (file !== undefined) return { kind: "files", text: `${moved}. Its last changes couldn't be saved, so they're in this file:`, files: [file] };
      if (session?.copied?.why === "changed") return { kind: "info", text: `${moved}. ${session.copied.from} has another program's changes and is still here.`, stays: true };
      return { kind: "done", text: `${moved}. ctrl+z brings it back.`, stays: true };
    });
  }
  /** Brings back the note deleted last, then the one before it. */
  async undoDelete(): Promise<void> {
    const id = this.#deleted.at(-1);
    if (id === undefined) return;
    await this.#task(async () => this.#restore(id, true));
  }
  /** Brings back the selected note in Trash, and stays there for the next one. */
  async restoreNote(): Promise<void> {
    const id = this.inTrash ? this.selectedNote?.id : undefined;
    if (id !== undefined) await this.#task(async () => this.#restore(id, false));
  }
  #restore(id: string, show: boolean): Message {
    try {
      this.store.restore([id]);
    } catch (error) {
      // Another program may have deleted it for good; otherwise the list and the undo are as they were.
      if (error instanceof QuillError && !this.store.get(id, { trashed: true })) this.#forget([id]), this.#show();
      throw error;
    }
    this.#forget([id]);
    this.#show(show ? id : undefined);
    const note = this.store.get(id);
    const place = note?.notebook ? `to ${note.notebook.path}` : "outside any notebook";
    return { kind: "done", text: `Restored ${note ? named(note) : id} ${place}`, stays: true };
  }
  #forget(ids: readonly string[]): void {
    const gone = new Set(ids);
    this.#deleted = this.#deleted.filter((id) => !gone.has(id));
  }

  /** Shows Trash in the list. */
  openTrash(): void {
    this.#chooseNotebook(this.notebooks.length + 1);
    this.focusOn("notes");
  }
  /** Deletes the selected note in Trash for good. */
  async deleteForever(): Promise<void> {
    const note = this.inTrash ? this.selectedNote : undefined;
    if (note) await this.#eraseAfter(`Delete "${note.title}" forever?`, [note]);
  }
  async emptyTrash(): Promise<void> {
    const notes = this.store.list({ trashed: true });
    await this.#eraseAfter(`Delete ${counted(notes.length)} in Trash forever?`, notes);
  }
  /** Only what the question was about goes, whatever is put in Trash meanwhile. */
  async #eraseAfter(question: string, notes: readonly NoteSummary[]): Promise<void> {
    await this.#task(async () => {
      if (!(await this.host.confirmForever(question))) return undefined;
      const ids = notes.map(({ id }) => id);
      try {
        return { kind: "done", text: `Deleted ${counted(await deleteForever(this.store, ids))} forever` };
      } finally {
        this.#forget(ids);
        this.#show();
      }
    });
  }
  /** Notes whose 30 days were over have been removed. */
  trashCleaned(): void {
    if (this.#busy) return;
    if (this.inTrash) this.#show(this.selectedNote?.id);
    else this.trashed = this.store.count({ trashed: true });
    this.#changed();
  }

  /** Copies the whole text, however much is on screen, or the title when there's no text. */
  async copyNote(): Promise<void> {
    const id = this.selectedNote?.id;
    if (id === undefined) return;
    await this.#task(async () => {
      // As it is here, on disk or not: copying is a way to keep text that can't be saved.
      const note = this.#read(id);
      if (note instanceof QuillError) throw note;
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
        const several = failed.length > 1;
        return {
          kind: "error",
          text: `${several ? `${failed.length} notes aren't saved` : "Not saved"}: ${failed[0]!.problem?.message ?? ""}`,
          hint: `Press ctrl+c again to quit and keep your text in ${several ? "files" : "a file"}.`,
        };
      }
      const rescued = await this.#rescue(failed);
      if (rescued.failure !== undefined) {
        return { kind: "error", text: `Writing your text to a file failed: ${reason(rescued.failure)}`, hint: "quill stays open. Copy the text somewhere safe, or free some disk space." };
      }
      files = rescued.files;
      return undefined;
    });
    if (files) this.host.quit(files);
  }

  /** Says where text is that couldn't be saved at an earlier time. */
  remindOf(files: readonly string[]): void {
    if (files.length === 0) return;
    const text = files.length === 1 ? "Unsaved changes are in this file until you delete it:" : `Unsaved changes are in these ${files.length} files until you delete them:`;
    this.say({ kind: "files", text, files });
  }

  say(message: Message | undefined): void {
    clearTimeout(this.#messageTimer);
    this.message = message;
    // A problem stays until the next key, so it can be read.
    if (message && (message.kind === "done" || message.kind === "info") && !message.stays) this.#messageTimer = setTimeout(() => this.say(undefined), MESSAGE_MS);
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
      else this.say({ kind: "error", text: `Something went wrong: ${reason(error)}`, hint: "Check the note before you try again." });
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
      return this.store.get(id, { trashed: this.inTrash }) ?? new QuillError(`The note ${id} was deleted by another program.`, "Press q, then run quill again to refresh the list.");
    } catch (error) {
      if (error instanceof QuillError) return error;
      throw error;
    }
  }

  #load(): void {
    const chosen = this.notebooks[this.notebook - 1]?.seq;
    const { inTrash } = this;
    this.all = this.store.list();
    this.notebooks = this.store.notebooks();
    this.notebook = this.notebooks.findIndex((notebook) => notebook.seq === chosen) + 1;
    this.trashed = this.store.count({ trashed: true });
    if (inTrash) this.notebook = this.notebooks.length + 1;
    this.#filter();
    this.#select(this.selected);
  }
  #filter(): void {
    // Read when it's shown, not at the start. The date that matters here is when each was deleted.
    if (this.inTrash) return void (this.#inNotebook = this.store.list({ trashed: true }).map((note) => ({ ...note, updatedAt: note.trashedAt ?? note.updatedAt })));
    const index = this.notebook - 1;
    const notebook = this.notebooks[index];
    if (!notebook) return void (this.#inNotebook = this.all);
    // The ones inside it follow it, each at a greater depth.
    let end = index + 1;
    while (this.notebooks[end] && this.notebooks[end]!.depth > notebook.depth) end++;
    const inside = new Set(this.notebooks.slice(index, end).map(({ seq }) => seq));
    this.#inNotebook = this.all.filter((note) => note.notebook !== null && inside.has(note.notebook.seq));
  }
  #chooseNotebook(index: number): void {
    this.notebook = index;
    if (this.inTrash && this.search) {
      // A search is over the other notes.
      this.#stopSearch?.();
      this.#stopSearch = this.search = this.#hitNotes = undefined;
    }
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
    this.notebooksTop = scrollTop(this.notebooksTop, this.notebook, rows, this.notebooks.length + 2);
    this.scroll = Math.min(this.scroll, this.maxScroll);
  }
}

/** Says where the text went after another program got to the note first. */
export const copiedText = ({ from, why }: NonNullable<EditSession["copied"]>, id: string) => ({
  text: `Another program ${why} ${from} while you were editing.`,
  hint: `Your text is in a new note, ${id}.${why === "changed" ? ` ${from} has the other version.` : ""}`,
});

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));
const named = (note: NoteSummary) => `${note.id}  ${truncate(note.title, MAX_TITLE)}`;
