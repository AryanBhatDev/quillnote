import { matchField } from "../fuzzy.js";
import type { App } from "./app.js";
import { type Command, COMMANDS, type Context, label, whyNot } from "./commands.js";
import { clamp, scrollTop } from "./layout.js";

export type OverlayKind = "palette" | "help";

/** A command in the list, with the keys to show for it and where they work, when that's not here. */
export interface CommandItem {
  command: Command;
  keys: string;
  place?: string;
  /** The letters of its name that matched. */
  matched?: readonly number[];
}
export type Item = CommandItem | { heading: string };

/** What each screen is called and what it's for. Help starts with it. */
const SCREENS: Record<Context, { name: string; about: string }> = {
  notebooks: { name: "the left pane", about: "Choose a list, a notebook or a tag to see its notes." },
  notes: { name: "the list of notes", about: "The note you select opens beside it." },
  preview: { name: "the note", about: "Read and scroll it here, or edit it." },
  search: { name: "a search", about: "The list shows what matches as you type." },
  editor: { name: "the editor", about: "It saves by itself. Shift with the arrows selects text." },
  title: { name: "the title", about: "It saves by itself. An empty title keeps the old one." },
  tags: { name: "the tags", about: "Separate them with commas. work/api is a tag inside work." },
  name: { name: "a name", about: "Type it, then press enter." },
  choose: { name: "a choice", about: "Type part of a name to find it." },
  confirm: { name: "a question", about: "Nothing happens until you answer." },
  palette: { name: "the commands", about: "Type part of a name to find a command." },
  help: { name: "help", about: "Type a word or a key to find it." },
};
/** Where keys work, in the order help lists them. */
const PLACES: readonly { name: string; contexts: readonly Context[] }[] = [
  { name: "in the panes", contexts: ["notebooks", "notes", "preview"] },
  { name: "while searching", contexts: ["search"] },
  { name: "while editing", contexts: ["editor", "title", "tags"] },
  { name: "in a question", contexts: ["name", "choose", "confirm"] },
  { name: "in commands and help", contexts: ["palette", "help"] },
];

/**
 * The palette or help: a query over the list of commands. It knows what's
 * shown and chosen; App owns it, and what's under it doesn't change.
 */
export class Overlay {
  query = "";
  items: readonly Item[] = [];
  /** Index into `items`, never a heading. */
  selected = 0;
  top = 0;
  /** Rows of the list on screen, as the drawing last had them. */
  rows = 1;

  constructor(
    readonly kind: OverlayKind,
    private readonly app: App,
  ) {
    this.setQuery("");
  }

  get chosen(): Command | undefined {
    const item = this.items[this.selected];
    return item && "command" in item ? item.command : undefined;
  }

  setQuery(query: string): void {
    this.query = query;
    const all = this.kind === "palette" ? paletteItems(this.app) : helpItems(this.app);
    this.items = query.trim() ? ranked(all, query, this.kind, this.app) : all;
    this.selected = Math.max(0, this.items.findIndex((item) => "command" in item));
    this.top = 0;
  }

  /** Moves by rows, over the headings. */
  move(by: number): void {
    const last = this.items.length - 1;
    const is = (index: number) => this.items[index] !== undefined && "command" in this.items[index];
    let next = clamp(this.selected + by, 0, last);
    const step = by < 0 ? -1 : 1;
    while (next >= 0 && next <= last && !is(next)) next += step;
    if (is(next)) this.selected = next;
    // Nothing but a heading is above the first one.
    else if (by < 0) this.selected = this.items.findIndex((item) => "command" in item);
  }

  /** The items that fit in `rows`, around the chosen one. */
  window(rows: number): { from: number; items: readonly Item[] } {
    this.rows = Math.max(1, rows);
    this.top = scrollTop(this.top, this.selected, this.rows, this.items.length);
    // The heading over the first command comes back with it.
    if (this.top === this.selected && this.top > 0 && this.rows > 1 && "heading" in this.items[this.top - 1]!) this.top--;
    return { from: this.top, items: this.items.slice(this.top, this.top + this.rows) };
  }
}

const labels = (keys: readonly string[]) => keys.map(label).join(" ");

/** Each command once: the last ones run, then what can be done now, then the rest. */
function paletteItems(app: App): CommandItem[] {
  const items = COMMANDS.map((command): CommandItem => {
    const here = command.keys[app.under];
    if (here) return { command, keys: labels(here) };
    const place = PLACES.find(({ contexts }) => contexts.some((context) => command.keys[context]));
    const context = place?.contexts.find((context) => command.keys[context]);
    return { command, keys: context ? labels(command.keys[context]!) : "", ...(place ? { place: place.name } : {}) };
  });
  const rank = ({ command }: CommandItem) => {
    const recent = app.recent.indexOf(command.id);
    return whyNot(command, app) ? Infinity : recent < 0 ? app.recent.length : recent;
  };
  // Subtracting would give NaN for two that can't be done.
  return items.sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) < rank(b) ? -1 : 1));
}

/** The keys that work here, then the ones that work elsewhere. */
function helpItems(app: App): Item[] {
  const seen = new Set<string>();
  const section = (heading: string, contexts: readonly Context[], place?: string): Item[] => {
    const items = COMMANDS.flatMap((command): CommandItem[] => {
      const keys = [...new Set(contexts.flatMap((context) => command.keys[context] ?? []))].filter((key) => !seen.has(`${command.id} ${key}`));
      for (const key of keys) seen.add(`${command.id} ${key}`);
      return keys.length > 0 ? [{ command, keys: labels(keys), ...(place ? { place } : {}) }] : [];
    });
    return items.length > 0 ? [{ heading }, ...items] : [];
  };
  const { name, about } = SCREENS[app.under];
  const keyless = COMMANDS.filter(({ keys }) => Object.keys(keys).length === 0).map((command): CommandItem => ({ command, keys: "" }));
  return [
    ...section(`Here: ${name}. ${about}`, [app.under]),
    ...PLACES.flatMap(({ name, contexts }) => section(`${contexts.includes(app.under) && contexts.length > 1 ? "Elsewhere " : ""}${name}`.replace(/^./, (letter) => letter.toUpperCase()), contexts, name)),
    ...(keyless.length > 0 ? [{ heading: "Only in the commands" }, ...keyless] : []),
  ];
}

const LETTER = 16;
/** Best first. A name counts more than a description, and what can't be done now or here comes after its equals. */
function ranked(all: readonly Item[], query: string, kind: OverlayKind, app: App): CommandItem[] {
  const terms = query.trim().split(/\s+/u);
  const found: { item: CommandItem; score: number }[] = [];
  for (const item of all) {
    if (!("command" in item)) continue;
    const { command } = item;
    const title = command.title.toLowerCase();
    const words = `${command.description} ${command.also ?? ""}`.toLowerCase().split(/[^\p{L}\p{N}+]+/u);
    const keys = item.keys.split(" ").filter(Boolean);
    const matched: number[] = [];
    let score = 0;
    for (const term of terms) {
      const lower = term.toLowerCase();
      const size = [...term].length;
      const name = matchField(term, command.title);
      // Letters strewn over the name match almost anything.
      const named = name && name.score > LETTER * size ? name.score + (title.startsWith(lower) ? 10 : 0) : 0;
      const symbol = size > 1 || !/[\p{L}\p{N}]/u.test(term);
      const keyed = keys.includes(term) || keys.some((key) => symbol && key.toLowerCase() === lower) ? (symbol || kind === "help" ? 1000 : LETTER) : size > 1 && keys.some((key) => key.toLowerCase().startsWith(lower)) ? LETTER : 0;
      const told = size > 1 && words.some((word) => word.startsWith(lower)) ? 10 * size : 0;
      const best = Math.max(named, keyed, told);
      if (best === 0) {
        score = 0;
        break;
      }
      if (best === named) matched.push(...name!.positions);
      score += best;
    }
    if (score === 0) continue;
    if (whyNot(command, app)) score -= 8;
    if (item.place) score -= 1;
    if (app.recent.includes(command.id)) score += 4;
    found.push({ item: { ...item, matched }, score });
  }
  return found.sort((a, b) => b.score - a.score || a.item.command.title.length - b.item.command.title.length).map(({ item }) => item);
}
