import { QuillError } from "../errors.js";
import type { OpenNote } from "../store/notes.js";
import type { Saver } from "../store/saver.js";
import { typedTags } from "../tags.js";
import { lineEndings } from "./line-endings.js";

/** Saved: every key is on disk. Failed: the last try didn't work, and there's text that isn't on disk. */
export type SaveState = "saved" | "pending" | "failed";

/** A save starts when typing has paused this long. */
const PAUSE_MS = 300;
/** Or, when it never pauses, this long after the first key that isn't saved. */
const LONGEST_MS = 1500;
const RETRY_MS = 3000;
/** A save without an answer for this long counts as failed. Waiting for another program takes 5 s at most. */
const SLOW_MS = 10_000;

/**
 * One note being edited, until its text is on disk. The text area owns the
 * text: this only counts edits, and asks for the text when it's time to save.
 */
export class EditSession {
  state: SaveState = "saved";
  /** Why the last save failed. */
  problem: QuillError | undefined;
  /** Set when another program changed or deleted the note, so this text went into a new one. */
  copied: { from: string; why: "changed" | "deleted" } | undefined;

  #note: OpenNote;
  /** The text as last saved, so undoing back to it writes nothing. */
  #onDisk: string;
  #titleOnDisk: string;
  #tagsOnDisk: string;
  /** The tags it had when editing started. */
  readonly #firstTags: readonly string[];
  /** The title it had when editing started, which an empty one goes back to. */
  readonly #firstTitle: string;
  #read: (() => string) | undefined;
  #edits = 0;
  #saved = 0;
  #unsavedSince: number | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #saving: Promise<void> | undefined;
  /** Resolves when the save under way takes too long. It goes on: another one beside it could save the text twice. */
  #slow = Promise.withResolvers<void>();

  constructor(
    note: OpenNote,
    private readonly saver: Saver,
    private readonly onChange: (session: EditSession) => void,
  ) {
    this.#note = note;
    this.#onDisk = note.body;
    this.#firstTags = note.tags;
    this.#tagsOnDisk = note.tags.join();
    this.#titleOnDisk = this.#firstTitle = note.title;
  }

  get id(): string {
    return this.#note.id;
  }
  /** The note with the text as it is now. While it's in the text area this copies all of it. */
  get note(): OpenNote {
    if (this.#read && this.#edits > 0) this.#note = { ...this.#note, body: this.#read() };
    return this.#note;
  }
  /** The note's details, without copying its text. */
  get details(): Omit<OpenNote, "body"> {
    return this.#note;
  }

  /** The text is now in a text area, which `read` reads. */
  attach(read: () => string): void {
    const restore = lineEndings(this.#note.body);
    this.#read = () => restore(read());
  }
  /** Takes the text back, because the text area is going away. */
  detach(): void {
    void this.note;
    this.#read = undefined;
  }

  /** Call it on every edit. It does the same small work however long the note is. */
  edited(): void {
    this.#edits++;
    this.#schedule();
    if (this.state !== "saved") return;
    this.state = "pending";
    this.onChange(this);
  }

  /** The title was edited. */
  retitle(title: string): void {
    this.#note = { ...this.#note, title: title.trim() || this.#firstTitle };
    this.edited();
  }

  /** The tags were edited: all of them, as typed. */
  retag(text: string): void {
    this.#note = { ...this.#note, tags: typedTags(text, this.#firstTags) };
    this.edited();
  }

  /** Whether there's text that isn't on disk. */
  get unsaved(): boolean {
    return this.#edits > this.#saved;
  }

  /** Saves now. Resolves to whether everything is on disk, or to false when that takes too long. */
  async flush(): Promise<boolean> {
    if ((await this.idle()) && this.unsaved) {
      void this.#save();
      await this.idle();
    }
    return !this.unsaved;
  }

  /** Waits for a save that's under way, without starting one. False when it takes too long. */
  async idle(): Promise<boolean> {
    if (this.#saving) await Promise.race([this.#saving, this.#slow.promise]);
    return this.#saving === undefined;
  }

  /** Stops saving: the note was deleted, or its text is kept elsewhere. */
  discard(): void {
    clearTimeout(this.#timer);
    this.#saved = this.#edits;
  }

  #schedule(): void {
    const now = performance.now();
    this.#unsavedSince ??= now;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.#save(), Math.max(0, Math.min(PAUSE_MS, this.#unsavedSince + LONGEST_MS - now)));
  }

  /** One save at a time. Edits made meanwhile are saved after it. */
  #save(): Promise<void> {
    clearTimeout(this.#timer);
    return (this.#saving ??= this.#saveOnce().finally(() => (this.#saving = undefined)));
  }
  async #saveOnce(): Promise<void> {
    const edits = this.#edits;
    if (edits === this.#saved) return;
    this.#unsavedSince = undefined;
    const { id, revision, title, tags, body } = this.note;
    const slow = (this.#slow = Promise.withResolvers<void>());
    const timer = setTimeout(() => {
      this.#failed(new QuillError("Saving is taking very long.", "quill is still trying."));
      slow.resolve();
    }, SLOW_MS);
    try {
      // An edit that changed nothing, or was undone.
      if (body === this.#onDisk && title === this.#titleOnDisk && tags.join() === this.#tagsOnDisk) return this.#savedUpTo(edits);
      const { conflict, ...saved } = await this.saver.save({ id, revision }, { title, tags, body });
      this.#note = { ...this.#note, ...saved };
      if (conflict) this.copied = { from: id, why: conflict };
      this.#onDisk = body;
      this.#titleOnDisk = title;
      this.#tagsOnDisk = tags.join();
      this.#savedUpTo(edits);
    } catch (error) {
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => void this.#save(), RETRY_MS);
      this.#failed(error instanceof QuillError ? error : new QuillError(`Saving failed: ${String(error)}`, "quill keeps trying."));
    } finally {
      clearTimeout(timer);
    }
  }
  #failed(problem: QuillError): void {
    this.problem = problem;
    this.state = "failed";
    this.onChange(this);
  }
  #savedUpTo(edits: number): void {
    this.#saved = edits;
    this.problem = undefined;
    this.state = this.#edits === edits ? "saved" : "pending";
    if (this.state === "pending") this.#schedule();
    this.onChange(this);
  }
}
