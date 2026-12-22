import { type KeyBinding, type KeyEvent, type OptimizedBuffer, type PasteEvent, RGBA, TextareaRenderable } from "@opentui/core";

// ctrl+z and the rest of our own keys are in commands.ts.
/** Keys for moving, selecting and deleting that differ from OpenTUI's, which come from Emacs. */
const KEYS: KeyBinding[] = [
  { name: "home", action: "visual-line-home" },
  { name: "end", action: "visual-line-end" },
  { name: "home", shift: true, action: "select-visual-line-home" },
  { name: "end", shift: true, action: "select-visual-line-end" },
  { name: "home", ctrl: true, action: "buffer-home" },
  { name: "end", ctrl: true, action: "buffer-end" },
  { name: "home", ctrl: true, shift: true, action: "select-buffer-home" },
  { name: "end", ctrl: true, shift: true, action: "select-buffer-end" },
  { name: "right", ctrl: true, shift: true, action: "select-word-forward" },
  { name: "left", ctrl: true, shift: true, action: "select-word-backward" },
];
const INDENT = "  ";
/** OpenTUI wraps the cursor's whole line again on each key. By words that's 10 ms at 1 MB, five times as long as by letters. */
const LONG_LINE = 200_000;
/** How to wrap `text`. */
export const wrapFor = (text: string): "word" | "char" => {
  for (let from = 0; text.length - from > LONG_LINE; ) {
    const end = text.indexOf("\n", from);
    if (end < 0 || end - from > LONG_LINE) return "char";
    from = end + 1;
  }
  return "word";
};

/** What an edit was, to decide whether it joins the one before it. Undefined never joins. */
type Kind = "word" | "space" | "backspace" | "delete" | undefined;

type NoteAreaOptions = ConstructorParameters<typeof TextareaRenderable>[1] & { singleLine?: boolean };

/**
 * OpenTUI's text area, which owns the note's text, plus what it lacks: undo in
 * steps of a word or a run of deletions, where it goes one character at a time.
 */
export class NoteArea extends TextareaRenderable {
  /** Called after each edit, undo and redo, sometimes twice. */
  onEdit: (() => void) | undefined;
  /** Called for Up on the first row, where there's nowhere to go. */
  onTop: (() => void) | undefined;
  /** Called when text becomes selected, or no longer is. */
  onSelection: (() => void) | undefined;
  #selecting = false;
  /** For a title: no new lines. */
  readonly #singleLine: boolean;
  /** How many of OpenTUI's undo points make up each of our steps. */
  readonly #undo: number[] = [];
  readonly #redo: number[] = [];
  #last: Kind;
  /** Set by undo and redo, which a key can lead to, so they don't count as edits of their own. */
  #stepped = false;
  /** Every edit goes through #edit or #step. Before the first one, OpenTUI only reports the text it was given. */
  #touched = false;

  constructor(context: ConstructorParameters<typeof TextareaRenderable>[0], { singleLine = false, ...options }: NoteAreaOptions) {
    // The cursor is between two characters, so a selection ends before the one after it.
    super(context, { ...options, keyBindings: KEYS, selectionOccupancy: "boundary", cursorStyle: { style: "line", blinking: true } });
    this.#singleLine = singleLine;
    // Comes a moment after the edit. It's never wrong, so no edit can go unsaved.
    this.editBuffer.on("content-changed", () => void (this.#touched && this.onEdit?.()));
  }

  /** A title that doesn't fit ends, or begins, in "…". */
  protected override renderSelf(buffer: OptimizedBuffer): void {
    super.renderSelf(buffer);
    if (!this.#singleLine) return;
    const { offsetX } = this.editorView.getViewport();
    const more = (x: number) => buffer.setCell(this.x + x, this.y, "…", RGBA.defaultForeground(), RGBA.defaultBackground());
    if (offsetX > 0) more(0);
    if (this.editBuffer.getEOL().col - offsetX > this.width) more(this.width - 1);
  }

  override handleKeyPress(key: KeyEvent): boolean {
    const handled = this.#handle(key);
    this.#selected();
    return handled;
  }
  override selectAll(): boolean {
    const done = super.selectAll();
    this.#selected();
    return done;
  }
  #selected(): void {
    if (this.hasSelection() === this.#selecting) return;
    this.#selecting = !this.#selecting;
    this.onSelection?.();
  }
  #handle(key: KeyEvent): boolean {
    const plain = !key.ctrl && !key.meta && !key.option && !key.super && !key.hyper;
    if (this.#singleLine && plain && ["return", "kpenter", "linefeed", "tab"].includes(key.name)) return false;
    if (this.onTop && plain && key.name === "up" && !key.shift && !this.hasSelection() && this.visualCursor.visualRow === 0) return this.onTop(), true;
    if (plain && key.name === "tab" && !key.shift) return this.#edit(undefined, true, () => (this.insertText(INDENT), true));
    const types = plain && key.sequence !== "" && !/^[\0-\x1f\x7f]/.test(key.sequence);
    const newline = plain && ["return", "kpenter", "linefeed"].includes(key.name);
    // OpenTUI's own new line leaves the selected text where it is.
    if (newline && this.hasSelection()) return this.#edit(undefined, true, () => (this.insertText("\n"), true));
    const inserts = types || newline;
    // OpenTUI would only drop the selection, and need the key a second time.
    if ((key.name === "home" || key.name === "end") && !key.shift && this.hasSelection()) this.clearSelection();
    const kind = types ? (key.sequence === " " ? "space" : "word") : plain && (key.name === "backspace" || key.name === "delete") ? key.name : undefined;
    return this.#edit(kind, inserts, () => super.handleKeyPress(key));
  }
  override handlePaste(event: PasteEvent): void {
    if (this.#singleLine) return this.paste(new TextDecoder().decode(event.bytes));
    this.#edit(undefined, event.bytes.length > 0, () => super.handlePaste(event));
  }
  /** Puts `text` at the cursor, or in place of the selection, as one step. */
  paste(text: string): void {
    const lines = text.replace(/\r\n?/g, "\n");
    const clean = (this.#singleLine ? lines.trim().replace(/\s*\n\s*/g, " ") : lines).replace(/[\0-\x08\x0b-\x1f\x7f]/g, "");
    if (clean) this.#edit(undefined, true, () => this.insertText(clean));
  }
  cut(): string {
    const text = this.getSelectedText();
    if (text) this.#edit(undefined, false, () => this.deleteSelection());
    return text;
  }

  override undo(): boolean {
    return this.#step(this.#undo, this.#redo, () => super.undo());
  }
  override redo(): boolean {
    return this.#step(this.#redo, this.#undo, () => super.redo());
  }
  #step(from: number[], to: number[], one: () => boolean): boolean {
    this.#touched = true;
    // Even with nothing to undo or redo, what's typed next is a step of its own.
    this.#last = undefined;
    // Deleting a character without a width isn't noticed, and leaves a point over.
    const points = from.pop() ?? (from === this.#undo && this.editBuffer.canUndo() ? 1 : undefined);
    if (points === undefined) return false;
    for (let i = 0; i < points; i++) one();
    to.push(points);
    this.#stepped = true;
    this.onEdit?.();
    return true;
  }

  /**
   * Does `work`, and counts it if it was an edit. OpenTUI only says so later,
   * but `inserts` is known from the key, and any other edit removes text, which
   * changes how many lines there are or where the cursor's line ends.
   */
  #edit<T>(kind: Kind, inserts: boolean, work: () => T): T {
    this.#stepped = false;
    this.#touched = true;
    const { offset } = this.logicalCursor;
    const lines = this.lineCount;
    // OpenTUI undoes typing over a selection in two steps.
    const replaces = this.hasSelection();
    const points = inserts && replaces ? 2 : 1;
    const { row, col } = this.editBuffer.getEOL();
    const result = work();
    if (this.#stepped) return result;
    const after = this.editBuffer.getEOL();
    const edited = inserts ? result !== false : this.lineCount !== lines || (after.row === row && after.col !== col);
    if (!edited) {
      if (this.cursorOffset !== offset || this.hasSelection()) this.#last = undefined;
      return result;
    }
    if (after.col > LONG_LINE && this.wrapMode === "word") this.wrapMode = "char";
    const joins = !replaces && kind !== undefined && this.#undo.length > 0 && (kind === this.#last || (kind === "space" && this.#last === "word"));
    if (joins) this.#undo[this.#undo.length - 1]! += points;
    else this.#undo.push(points);
    this.#last = kind;
    this.#redo.length = 0;
    this.onEdit?.();
    return result;
  }
}
