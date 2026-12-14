"use client";

import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";
import { Section } from "../section";
import { Check, Cross, TerminalFrame } from "../terminal-frame";

interface Example {
  label: string;
  what: string;
  command: string;
  output: ReactNode;
}

const dim = (text: string) => <span className="text-text-3">{text}</span>;

/** Each output is what quill printed for that command (with NO_COLOR, then given the ✓/✗ colours back). */
const examples: Example[] = [
  {
    label: "new",
    what: "Save a note, with tags",
    command: 'quill new "Groceries for Sunday" -t home,errands',
    output: (
      <>
        {"  "}
        <Check /> Saved hqnrv2  Groceries for Sunday
      </>
    ),
  },
  {
    label: "new from a pipe",
    what: "Piped text becomes the body",
    command: `printf -- "- milk\\n- eggs\\n" | quill new "Groceries list" -t home`,
    output: (
      <>
        {"  "}
        <Check /> Saved r26uze  Groceries list
      </>
    ),
  },
  {
    label: "list",
    what: "Most recently edited first",
    command: "quill list",
    output: (
      <>
        {"  m6mgvl  Standup: ship search  "}
        {dim("2026-12-14 13:00")}
        {"\n  r26uze  Groceries list        "}
        {dim("2026-12-14 13:00")}
        {"\n  hqnrv2  Groceries for Sunday  "}
        {dim("2026-12-14 13:00")}
      </>
    ),
  },
  {
    label: "find",
    what: "Text in the title, body or tags",
    command: "quill find groc",
    output: (
      <>
        {"  r26uze  Groceries list        "}
        {dim("2026-12-14 13:00")}
        {"\n  hqnrv2  Groceries for Sunday  "}
        {dim("2026-12-14 13:00")}
      </>
    ),
  },
  {
    label: "show",
    what: "A whole note, by any unique id prefix",
    command: "quill show r26",
    output: (
      <>
        {"  Groceries list\n  "}
        {dim("r26uze · home · edited 2026-12-14 13:00")}
        {"\n\n  - milk\n  - eggs"}
      </>
    ),
  },
  {
    label: "--json",
    what: "Output for jq and scripts",
    command: "quill show r26uze --json",
    output: `{
  "id": "r26uze",
  "title": "Groceries list",
  "body": "- milk\\n- eggs",
  "tags": [
    "home"
  ],
  "createdAt": "2026-12-14T07:30:38.424Z",
  "updatedAt": "2026-12-14T07:30:38.424Z"
}`,
  },
  {
    label: "migrate",
    what: "Move every note to SQLite, or back",
    command: "quill migrate --to sqlite",
    output: (
      <>
        {"  "}
        <Check /> Moved 3 notes to sqlite in ~/Notes/notes.db
        {"\n    "}
        {dim("The old file is kept as ~/Notes/notes.json.bak")}
      </>
    ),
  },
  {
    label: "an error",
    what: "What went wrong, then what to do",
    command: "quill show zzz",
    output: (
      <>
        {"  "}
        <Cross /> No note has the id &quot;zzz&quot;.{"\n    Run quill list to see note ids."}
      </>
    ),
  },
];

/**
 * 03 / Commands: a list on the left, the terminal on the right (the Stripe
 * docs split, DESIGN-DIRECTIONS §6.5). Choosing a row swaps the output
 * instantly; it never changes on a timer.
 */
export function CommandsSection() {
  const [selected, setSelected] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const uid = useId();
  const example = examples[selected]!;

  function onKeyDown(event: KeyboardEvent) {
    const last = examples.length - 1;
    const next = { ArrowDown: selected === last ? 0 : selected + 1, ArrowUp: selected === 0 ? last : selected - 1, Home: 0, End: last }[
      event.key
    ];
    if (next === undefined) return;
    event.preventDefault();
    setSelected(next);
    tabs.current[next]?.focus();
  }

  return (
    <Section
      id="commands"
      eyebrow="03 / Commands"
      title="Plain commands for scripts."
      quiet="Short ids, JSON output and errors that say what to do."
      lead="Every command works without the notes view, in a pipe or a CI job. NO_COLOR, or output that isn't a terminal, gives plain text."
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
        <div role="tablist" aria-orientation="vertical" aria-label="Commands" onKeyDown={onKeyDown} className="flex flex-col lg:col-span-4">
          {examples.map((ex, i) => {
            const active = i === selected;
            return (
              <button
                key={ex.label}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                id={`${uid}-tab-${i}`}
                role="tab"
                type="button"
                aria-selected={active}
                aria-controls={`${uid}-panel`}
                tabIndex={active ? 0 : -1}
                onClick={() => setSelected(i)}
                className={`pressable flex min-h-row items-center justify-between gap-4 border-t border-line-1 px-3 text-left last:border-b hover:bg-bg-hover ${
                  active ? "bg-accent-tint shadow-row-selected" : ""
                }`}
              >
                <span className={`font-mono text-mono-sm ${active ? "text-text-1" : "text-text-2"}`}>{ex.label}</span>
                <span className="truncate text-sm text-text-3">{ex.what}</span>
              </button>
            );
          })}
        </div>

        <div id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-tab-${selected}`} className="lg:col-span-8">
          <TerminalFrame title="~ zsh" className="h-full" scrolls bodyClassName="px-5 py-5">
            <pre className="min-w-max font-mono text-mono-sm">
              <span className="text-text-4 select-none">$ </span>
              <span className="text-text-1">{example.command}</span>
              {"\n"}
              {example.output}
            </pre>
          </TerminalFrame>
        </div>
      </div>
    </Section>
  );
}
