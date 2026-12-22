import type { EditResult } from "../editor.js";
import { Cancelled, QuillError } from "../errors.js";
import type { NoteSummary } from "../note.js";
import type { Notebook, Notes, OpenNote } from "../store/notes.js";
import type { Hit } from "../store/search.js";
import type { Results, Searcher } from "../store/searcher.js";
import { MAX_TITLE, truncate } from "../ui/format.js";
import { clamp, type Layout, layoutFor, type Pane, PANES, scrollTop } from "./layout.js";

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
  search: Searcher["search"];
  quit(): void;
}

/** What the footer shows instead of the keys: an outcome, or a problem with what to do about it. One with a hint stays until the next key, so it can be read. */
export type Message = { kind: "done" | "info"; text: string; hint?: string } | { kind: "error"; text: string; hint: string };

export interface Search {
  query: string;
  /** Letters go to the query. Otherwise the search is on as a filter, and the keys are the list's. */
  typing: boolean;
  /** Undefined until the first matches are in. They stay until the next ones are, so the list doesn't flash. */
  hits?: readonly Hit[];
  /** There are more matches than `hits` has. */
  more?: boolean;
  /** The query that `hits` is for. */
  answered?: string;
  /** Why it couldn't be done. */
  error?: Results["error"];
  /** It's taking long enough to say so. */
  slow?: boolean;
}

/** How long a message about something that worked stays. */
const MESSAGE_MS = 1200;
/** A search that takes longer than this says that it's searching. Most take a few milliseconds. */
const SLOW_MS = 150;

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
  message: Message | undefined;

  /** The notes in the chosen notebook. */
  #inNotebook: readonly NoteSummary[] = [];
  #version = 0;
  readonly #listeners = new Set<() => void>();
  #stopSearch: (() => void) | undefined;
  #slowTimer: ReturnType<typeof setTimeout> | undefined;
  /** What the notes have to say, until the search field no longer needs its place. */
  #notice: string | undefined;
  #messageTimer: ReturnType<typeof setTimeout> | undefined;
  #draft: Draft | undefined;
  #busy = false;

  constructor(
    private readonly store: Notes,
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
    this.search = { query: "", ...this.search, typing: true };
    this.#changed();
  }
  setQuery(query: string): void {
    this.#cancelSearch();
    if (!query.trim()) {
      this.search = { query, typing: true };
      this.#hitNotes = undefined;
      this.#select(0);
      return this.#changed();
    }
    this.search = { ...this.search, query, typing: true };
    this.#runSearch();
    this.#changed();
  }
  /** Keeps the matches and gives the keys back to the list. */
  finishSearch(): void {
    if (!this.search?.query.trim()) return this.clearSearch();
    this.search = { ...this.search, typing: false };
    this.#sayNotice();
    this.#changed();
  }
  /** Shows every note again, with the same one selected. */
  clearSearch(): void {
    const id = this.selectedNote?.id;
    this.#cancelSearch();
    this.search = undefined;
    this.#hitNotes = undefined;
    this.#select(this.#indexOf(id) ?? 0);
    this.#sayNotice();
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

  async editNote(): Promise<void> {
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

  quit(): void {
    this.host.quit();
  }

  say(message: Message | undefined): void {
    clearTimeout(this.#messageTimer);
    this.message = message;
    // Anything with more to read stays until the next key.
    if (message && message.hint === undefined) this.#messageTimer = setTimeout(() => this.say(undefined), MESSAGE_MS);
    this.#changed();
  }

  close(): void {
    clearTimeout(this.#messageTimer);
    this.#cancelSearch();
    this.#listeners.clear();
  }

  #changed(): void {
    this.#version++;
    for (const listener of this.#listeners) listener();
  }

  /** Shows what the notes have to say, after what just happened. Not in place of the search field: the keys go there. */
  #sayNotice(): void {
    if (this.#notice === undefined || this.search?.typing) return;
    const [first, rest] = splitSentence(this.#notice);
    this.#notice = undefined;
    this.say({ kind: "info", text: first, hint: rest });
  }

  /** Runs something that takes a while, ignoring keys meanwhile, then says how it went. */
  async #task(work: () => Promise<Message | undefined>): Promise<void> {
    this.#busy = true;
    try {
      this.say(await work());
      this.#notice = this.store.notice() ?? this.#notice;
      this.#sayNotice();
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
    await this.#task(() => {
      const note = this.#read(id);
      if (note instanceof QuillError) throw note;
      return work(note);
    });
  }

  #read(id: string): OpenNote | QuillError {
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
    this.#cancelSearch();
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
    this.search = { ...this.search!, hits };
    this.#hitNotes = hits.map((hit) => hit.note);
    this.#select(this.#indexOf(id) ?? this.selected);
    this.#runSearch(id);
  }
  /** Searches for the query. If the note `id` is given and isn't among the matches, it's shown by ending the search. */
  #runSearch(id?: string): void {
    this.#cancelSearch();
    const query = this.search!.query;
    this.#slowTimer = setTimeout(() => {
      this.search = { ...this.search!, slow: true };
      this.#changed();
    }, SLOW_MS);
    this.#stopSearch = this.host.search(query, this.notebooks[this.notebook - 1]?.seq, ({ hits, more, error, notice }) => {
      this.#cancelSearch();
      this.#notice = notice ?? this.#notice;
      this.search = { query, typing: this.search!.typing, hits, more, answered: query, ...(error ? { error } : {}) };
      this.#hitNotes = hits.map((hit) => hit.note);
      if (id !== undefined && this.#indexOf(id) === undefined) {
        this.search = undefined;
        this.#hitNotes = undefined;
      }
      this.#select(this.#indexOf(id) ?? 0);
      this.#sayNotice();
      this.#changed();
    });
  }
  #cancelSearch(): void {
    clearTimeout(this.#slowTimer);
    this.#stopSearch?.();
    this.#stopSearch = undefined;
    if (this.search?.slow) this.search = { ...this.search, slow: false };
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

const named = (note: NoteSummary) => `${note.id}  ${truncate(note.title, MAX_TITLE)}`;

function splitSentence(text: string): [string, string] {
  const end = text.indexOf(". ") + 1;
  return end > 0 ? [text.slice(0, end), text.slice(end + 1)] : [text, ""];
}
