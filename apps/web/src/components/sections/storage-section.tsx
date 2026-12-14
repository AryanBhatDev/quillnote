import { Section } from "../section";
import { TerminalFrame } from "../terminal-frame";

/** The 28px document glyph from the file tile (direction.md, The core activity). */
function FileGlyph() {
  return (
    <svg viewBox="0 0 28 28" aria-hidden className="size-7 fill-none stroke-text-2" strokeWidth={1.5}>
      <path d="M8 3.75h8.5L22 9.25v14a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4.75a1 1 0 0 1 1-1Z" />
      <path d="M16.25 3.75v5.5H22M10.5 14h7M10.5 18h7" />
    </svg>
  );
}

const formats = [
  {
    name: "JSON",
    file: "notes.json",
    summary: "One readable file. Open it in any editor, keep it in git, or let a sync tool you already use copy it.",
    code: `{
  "version": 1,
  "notes": [
    {
      "id": "k3f9a2",
      "title": "Groceries for Sunday",
      "body": "- milk\\n- eggs",
      "tags": ["home"],
      "createdAt": "2026-12-14T09:12:00.000Z",
      "updatedAt": "2026-12-14T09:12:00.000Z"
    }
  ]
}`,
  },
  {
    name: "SQLite",
    file: "notes.db",
    summary: "One database file that stays quick as a notebook grows. It uses Node's built-in node:sqlite, so nothing native is installed.",
    code: `CREATE TABLE notes (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  tags       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);`,
  },
] as const;

/** 04 / Storage: the two formats side by side in hairline columns, no boxes. */
export function StorageSection() {
  return (
    <Section
      id="storage"
      eyebrow="04 / Storage"
      title="One file in a folder you pick."
      quiet="JSON or SQLite, and you can switch."
      lead={
        <>
          quill never sends your notes anywhere. <code className="font-mono text-text-2">quill migrate --to sqlite</code> or{" "}
          <code className="font-mono text-text-2">--to json</code> moves every note and keeps the old file as a .bak.
        </>
      }
    >
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-2 lg:gap-0 lg:divide-x lg:divide-line-1">
        {formats.map((format, i) => (
          <div key={format.name} className={`flex min-w-0 flex-col gap-6 ${i === 0 ? "lg:pr-12" : "lg:pl-12"}`}>
            <div className="flex items-center gap-4">
              <div className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-bg-2 shadow-elev-1">
                <FileGlyph />
              </div>
              <div className="flex flex-col">
                <h3 className="text-d3 text-text-1">{format.name}</h3>
                <p className="font-mono text-mono-sm text-text-3">{format.file}</p>
              </div>
            </div>
            <p className="max-w-lead text-body-m text-text-3">{format.summary}</p>
            <TerminalFrame title={format.file} scrolls bodyClassName="px-5 py-5">
              <pre className="min-w-max">{format.code}</pre>
            </TerminalFrame>
          </div>
        ))}
      </div>
    </Section>
  );
}
