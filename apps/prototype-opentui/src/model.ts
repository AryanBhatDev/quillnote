// PROTOTYPE, throwaway (#33). State and keys shared by the Core and React views, so only the drawing differs.
import type { KeyEvent } from "@opentui/core";
import { type Db, fuzzyTitles, type Row } from "./db.ts";
import { saved } from "./trace.ts";

export type Mode = "list" | "search" | "edit";

export class Model {
  mode: Mode = "list";
  query = "";
  selected = 0;
  top = 0;
  /** The rows on screen. */
  rows: Row[] = [];
  body = "";
  /** The whole note while editing. */
  draft = "";
  cursor = "1:1";
  dirty = false;
  readonly count: number;
  version = 0;
  /** The view's editor, read only when saving. */
  text: () => string = () => "";
  onChange: () => void = () => {};
  onQuit: () => void = () => {};
  #results: Row[] | undefined;
  #titles: Row[] | undefined;
  #saving: Timer | undefined;

  constructor(
    readonly db: Db,
    readonly height: number,
  ) {
    this.count = db.count();
    this.#load();
  }

  get total(): number {
    return this.#results?.length ?? this.count;
  }
  get current(): Row | undefined {
    return this.rows[this.selected - this.top];
  }

  /** Returns true when the key was used, so the editor shouldn't also get it. */
  key(event: KeyEvent): boolean {
    if (event.ctrl && event.name === "c") return this.quit();
    if (this.mode === "edit") {
      if (event.name !== "escape") return false;
      this.#save();
      this.mode = "list";
      this.body = this.current ? this.db.preview(this.current.id) : "";
      return this.#changed();
    }
    if (event.name === "down") return this.#move(this.selected + 1);
    if (event.name === "up") return this.#move(this.selected - 1);
    if (event.name === "escape") return this.#search(undefined);
    if (this.mode === "search") {
      if (event.name === "backspace") return this.#search(this.query.slice(0, -1));
      if (event.sequence.length === 1 && event.sequence >= " ") return this.#search(this.query + event.sequence);
      return true;
    }
    switch (event.sequence) {
      case "j":
        return this.#move(this.selected + 1);
      case "k":
        return this.#move(this.selected - 1);
      case "g":
        return this.#move(0);
      case "G":
        return this.#move(this.total - 1);
      case "/":
        this.#titles ??= this.db.titles();
        return this.#search("");
      case "q":
        return this.quit();
      case "\r":
        if (!this.current) return true;
        this.draft = this.db.body(this.current.id);
        this.mode = "edit";
        this.dirty = false;
        this.cursor = "1:1";
        return this.#changed();
    }
    return true;
  }

  /** Called by the view on every edit. Saving waits for a pause, outside the keypress. */
  edited(): void {
    this.dirty = true;
    clearTimeout(this.#saving);
    this.#saving = setTimeout(() => this.#save(), 500);
  }
  moved(line: number, column: number): void {
    this.cursor = `${line + 1}:${column + 1}`;
    this.#changed();
  }

  quit(): boolean {
    if (this.mode === "edit") this.#save();
    this.onQuit();
    return true;
  }

  #save(): void {
    clearTimeout(this.#saving);
    if (!this.dirty || !this.current) return;
    const start = performance.now();
    this.db.save(this.current.id, this.text());
    saved(performance.now() - start);
    this.dirty = false;
    this.#changed();
  }

  #search(query: string | undefined): boolean {
    this.mode = query === undefined ? "list" : "search";
    this.query = query ?? "";
    if (this.query.trim()) {
      const found = this.db.search(this.query);
      if (found.length < this.height) {
        const seen = new Set(found.map((row) => row.id));
        found.push(...fuzzyTitles(this.#titles ?? [], this.query, 50).filter((row) => !seen.has(row.id)));
      }
      this.#results = found;
    } else this.#results = undefined;
    this.selected = this.top = 0;
    this.#load();
    return this.#changed();
  }

  #move(to: number): boolean {
    const selected = Math.max(0, Math.min(this.total - 1, to));
    if (selected === this.selected) return true;
    this.selected = selected;
    if (selected < this.top) this.top = selected;
    else if (selected >= this.top + this.height) this.top = selected - this.height + 1;
    else {
      this.body = this.current ? this.db.preview(this.current.id) : "";
      return this.#changed();
    }
    this.#load();
    return this.#changed();
  }

  #load(): void {
    this.rows = this.#results?.slice(this.top, this.top + this.height) ?? this.db.page(this.top, this.height);
    this.body = this.current ? this.db.preview(this.current.id) : "";
  }

  #changed(): boolean {
    this.version++;
    this.onChange();
    return true;
  }

  footer(): string {
    if (this.mode === "edit") return `EDITING  ${this.cursor}  ${this.dirty ? "unsaved" : "saved"}  esc done`;
    if (this.mode === "search") return `/ ${this.query}  (${this.total})  esc clear`;
    return "enter edit · / search · q quit";
  }
}

export const line = (row: Row, width: number) => `${row.title.padEnd(width - 14).slice(0, width - 14)} ${row.updated.slice(0, 10)}`;
