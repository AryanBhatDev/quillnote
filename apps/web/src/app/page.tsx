/**
 * Placeholder for the one-screen install site (#22). The install box, GitHub
 * link and Rive scene land in later tickets; the type, colour and frame here
 * are the real tokens.
 */
export default function Home() {
  return (
    <div className="mx-auto flex h-dvh w-full max-w-page flex-col px-gutter">
      <header className="flex h-header shrink-0 items-center">
        <span className="text-lg font-display text-text-1">quillnote</span>
      </header>
      <main className="pt-8">
        <h1 className="max-w-headline text-d1 text-text-1">
          Notes for your terminal.{" "}
          <span className="text-text-3">Saved as JSON or SQLite in a folder you pick.</span>
        </h1>
        <p className="mt-4 max-w-lead text-lead text-text-3">
          Run <code className="font-mono text-text-2">quill</code> for a keyboard-driven view to browse, search and
          write notes, or script it with plain commands and <code className="font-mono text-text-2">--json</code>{" "}
          output.
        </p>
      </main>
    </div>
  );
}
