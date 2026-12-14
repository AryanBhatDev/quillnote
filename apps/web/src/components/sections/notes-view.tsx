"use client";

import { type KeyboardEvent, useId, useMemo, useRef, useState } from "react";
import { KeyHints, TerminalFrame } from "../terminal-frame";

interface DemoNote {
  id: string;
  title: string;
  updated: string;
  tags: string[];
  body: string;
}

/** Example notes for the preview. They live only on this page. */
export const demoNotes: DemoNote[] = [
  { id: "k3f9a2", title: "Groceries for Sunday", updated: "2026-12-14 09:12", tags: ["home"], body: "- milk\n- eggs\n- bread\n- coffee beans" },
  { id: "m6mgvl", title: "Standup: ship search", updated: "2026-12-14 08:40", tags: ["work"], body: "Search is merged.\nNext: the release README and npm pack check." },
  { id: "r26uze", title: "Book club: chapter 4", updated: "2026-12-12 21:05", tags: ["reading"], body: "The narrator lies about the letter.\nBring the page numbers." },
  { id: "p0x7c1", title: "Postgres connection limits", updated: "2026-12-11 16:30", tags: ["work", "db"], body: "max_connections is 100 on the small plan.\nUse the pooler for the workers." },
  { id: "a9d2qe", title: "Gift ideas", updated: "2026-12-09 19:47", tags: ["home"], body: "- a fountain pen\n- the blue scarf from the market" },
  { id: "w4h8tb", title: "Trip to Lisbon", updated: "2026-12-02 11:15", tags: ["travel"], body: "Tram 28 early, before the queue.\nPastéis in Belém." },
];

interface Hit {
  note: DemoNote;
  /** Letter positions matched in the title. */
  marks: number[];
  score: number;
}

/**
 * The same idea as quill's search: the query's letters in order, anywhere in
 * the title, tags or body, with contiguous runs and word starts ranked higher.
 */
function search(notes: DemoNote[], query: string): Hit[] {
  const q = query.trim().toLowerCase();
  if (!q) return notes.map((note) => ({ note, marks: [], score: 0 }));
  const hits: Hit[] = [];
  for (const note of notes) {
    const title = match(note.title, q);
    const rest = title ?? match(`${note.tags.join(" ")} ${note.body}`, q);
    if (rest) hits.push({ note, marks: title?.marks ?? [], score: rest.score + (title ? 10 : 0) });
  }
  return hits.sort((a, b) => b.score - a.score);
}

function match(text: string, q: string): { marks: number[]; score: number } | undefined {
  const lower = text.toLowerCase();
  const marks: number[] = [];
  let score = 0;
  let from = 0;
  for (const ch of q) {
    const at = lower.indexOf(ch, from);
    if (at < 0) return undefined;
    if (marks.length && at === marks[marks.length - 1]! + 1) score += 3;
    if (at === 0 || /\W/.test(lower[at - 1]!)) score += 2;
    marks.push(at);
    from = at + 1;
  }
  return { marks, score };
}

function Marked({ text, marks }: { text: string; marks: number[] }) {
  if (!marks.length) return <>{text}</>;
  const set = new Set(marks);
  return (
    <>
      {Array.from(text).map((ch, i) =>
        set.has(i) ? (
          <span key={i} className="text-accent-text underline underline-offset-2">
            {ch}
          </span>
        ) : (
          ch
        ),
      )}
    </>
  );
}

/**
 * The notes view, working: the list, the preview and the keys footer, drawn
 * like the TUI. Click the list, then ↑↓ / j k move and / searches. Nothing
 * animates: keys used constantly respond instantly (§7.1).
 */
export function NotesView() {
  const [selected, setSelected] = useState(0);
  const [query, setQuery] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const uid = useId();

  const hits = useMemo(() => search(demoNotes, query ?? ""), [query]);
  const current = hits[Math.min(selected, hits.length - 1)];

  function move(by: number) {
    setSelected((s) => Math.max(0, Math.min(hits.length - 1, s + by)));
  }

  function clearSearch() {
    const keep = current?.note.id;
    setQuery(null);
    setTyping(false);
    setSelected(Math.max(0, demoNotes.findIndex((n) => n.id === keep)));
    listRef.current?.focus();
  }

  function onListKey(event: KeyboardEvent) {
    const actions: Record<string, () => void> = {
      ArrowDown: () => move(1),
      j: () => move(1),
      ArrowUp: () => move(-1),
      k: () => move(-1),
      Home: () => setSelected(0),
      g: () => setSelected(0),
      End: () => setSelected(hits.length - 1),
      G: () => setSelected(hits.length - 1),
      "/": () => {
        setQuery((q) => q ?? "");
        setTyping(true);
        requestAnimationFrame(() => inputRef.current?.focus());
      },
      Escape: () => (query !== null ? clearSearch() : undefined),
    };
    const action = actions[event.key];
    if (action && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      action();
    }
  }

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      clearSearch();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (!query?.trim()) clearSearch();
      else {
        setTyping(false);
        listRef.current?.focus();
      }
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
    }
  }

  const optionId = (id: string) => `${uid}-note-${id}`;

  return (
    <TerminalFrame title="~ quill" bodyClassName="flex flex-col">
      <div className="flex min-h-80 flex-col gap-6 px-5 pt-5 md:flex-row md:gap-8">
        <div
          ref={listRef}
          role="listbox"
          tabIndex={0}
          aria-label="Example notes"
          aria-activedescendant={current ? optionId(current.note.id) : undefined}
          onKeyDown={onListKey}
          className="-mx-2 flex shrink-0 flex-col rounded-md px-2 py-1 outline-offset-4 md:w-72"
        >
          {hits.map((hit, i) => {
            const focused = hit === current;
            return (
              <div
                key={hit.note.id}
                id={optionId(hit.note.id)}
                role="option"
                aria-selected={focused}
                onClick={() => {
                  setSelected(i);
                  listRef.current?.focus();
                }}
                className={`cursor-default truncate whitespace-pre pointer-coarse:py-3 ${focused ? "font-medium text-text-1" : "text-text-2"}`}
              >
                <span aria-hidden className={focused ? "text-accent" : ""}>
                  {focused ? "› " : "  "}
                </span>
                <Marked text={hit.note.title} marks={hit.marks} />
              </div>
            );
          })}
        </div>

        <div className="min-w-0 flex-1 pb-5" aria-live="polite">
          {current ? (
            <>
              <p className="truncate text-text-1">{current.note.title}</p>
              <p className="truncate text-text-3">
                {[current.note.id, current.note.updated, ...current.note.tags.map((t) => `#${t}`)].join(" · ")}
              </p>
              <p className="mt-5 whitespace-pre-wrap">{current.note.body}</p>
            </>
          ) : (
            <p className="whitespace-pre-wrap">
              No notes match &quot;{query?.trim()}&quot;. <span className="text-text-3">Esc clears the search.</span>
            </p>
          )}
        </div>
      </div>

      <div className="flex min-h-12 flex-wrap items-center gap-x-2 px-5 pb-4">
        {query !== null ? (
          <>
            <span aria-hidden>/</span>
            {typing ? (
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelected(0);
                }}
                onKeyDown={onSearchKey}
                onBlur={() => query.trim() === "" && setTyping(false)}
                aria-label="Search the example notes"
                spellCheck={false}
                autoComplete="off"
                className="w-40 min-w-0 bg-transparent text-text-1 caret-accent outline-none"
              />
            ) : (
              <span className="text-text-1">{query}</span>
            )}
            <KeyHints
              keys={[
                ["↑↓", "move"],
                [typing ? "enter" : "esc", typing ? "done" : "clear"],
                ...(typing ? ([["esc", "clear"]] as const) : []),
              ]}
            />
          </>
        ) : (
          <KeyHints
            keys={[
              ["n", "new"],
              ["e", "edit"],
              ["d", "delete"],
              ["/", "search"],
              ["q", "quit"],
            ]}
          />
        )}
      </div>
    </TerminalFrame>
  );
}
