import type { ReactNode } from "react";

/**
 * A terminal window drawn in the site's tokens (direction.md, Anti-goals 1):
 * a --bg-1 window, a --line-2 hairline, radius 20, and a mono title row. No
 * traffic-light dots, no gradient backdrop.
 */
export function TerminalFrame({
  title,
  children,
  className = "",
  bodyClassName = "",
  scrolls = false,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** The body scrolls sideways on narrow screens: make it a labelled region the keyboard can reach and scroll. */
  scrolls?: boolean;
}) {
  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-2xl bg-bg-1 shadow-elev-frame ${className}`}>
      <div className="flex h-10 shrink-0 items-center border-b border-line-1 px-5 font-mono text-mono-xs text-text-3 select-none">
        {title}
      </div>
      <div
        className={`min-w-0 flex-1 font-mono text-mono-sm text-text-2 ${scrolls ? "overflow-x-auto rounded-b-2xl" : ""} ${bodyClassName}`}
        {...(scrolls ? { tabIndex: 0, role: "region", "aria-label": `${title} output` } : {})}
      >
        {children}
      </div>
    </div>
  );
}

/** A ✓ the way the CLI prints it: the glyph in --success, never colour alone. */
export function Check() {
  return <span className="text-success">✓</span>;
}

/** A ✗ the way the CLI prints it. */
export function Cross() {
  return <span className="text-danger">✗</span>;
}

/** Keys in the footer style the TUI uses: the key, then its action in --text-3. */
export function KeyHints({ keys }: { keys: ReadonlyArray<readonly [string, string]> }) {
  return (
    <span className="text-text-3">
      {keys.map(([key, action], i) => (
        <span key={key}>
          {i > 0 ? " · " : ""}
          <span className="text-text-2">{key}</span> {action}
        </span>
      ))}
    </span>
  );
}
