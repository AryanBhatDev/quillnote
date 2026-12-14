import { Section } from "../section";
import { NotesView } from "./notes-view";

const keys = [
  ["↑ ↓  j k", "Move through notes; the preview follows"],
  ["/", "Search title, body and tags by approximate match"],
  ["n", "Write a short note without leaving the list"],
  ["e", "Open the selected note in $EDITOR, then come back"],
  ["d", "Delete it, after a question that names the note"],
  ["y", "Copy the whole note to the clipboard"],
  ["J K", "Scroll a note that's longer than the screen"],
] as const;

/** 02 / The notes view: the TUI, working, and its keys. */
export function NotesSection() {
  return (
    <Section
      id="notes-view"
      eyebrow="02 / The notes view"
      title="Run quill with nothing after it."
      quiet="A list, a preview and every key on one line."
      lead={
        <>
          Try it here: click the list, then use <kbd className="font-mono text-text-2">↑</kbd>{" "}
          <kbd className="font-mono text-text-2">↓</kbd> or <kbd className="font-mono text-text-2">/</kbd> to search.
        </>
      }
    >
      <NotesView />
      <dl className="mt-8 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-5">
        {keys.map(([key, action]) => (
          <div key={key} className="flex flex-col gap-1.5 border-t border-line-1 py-4">
            <dt className="font-mono text-mono-sm text-text-1">{key}</dt>
            <dd className="text-body-m text-text-3">{action}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
