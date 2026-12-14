import type { ReactNode } from "react";

/** The hairline between sections, rail to rail, with a + where it crosses each rail (§3.6). */
export function Hairline() {
  return (
    <div aria-hidden className="relative h-px shrink-0 bg-line-1">
      <Tick side="left" />
      <Tick side="right" />
    </div>
  );
}

function Tick({ side }: { side: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 5 5"
      aria-hidden
      className={`absolute top-0 hidden size-1.25 -translate-y-1/2 stroke-text-4 lg:block ${
        side === "left" ? "left-0 -translate-x-1/2" : "right-0 translate-x-1/2"
      }`}
    >
      <path d="M2.5 0v5M0 2.5h5" strokeWidth={1} />
    </svg>
  );
}

/**
 * A section under the hero (DESIGN-DIRECTIONS §6, Section anatomy): a mono
 * eyebrow, 16px, the two-tone H2, 16px, the lead, then 48/64px to the content.
 */
export function Section({
  id,
  eyebrow,
  title,
  quiet,
  lead,
  children,
}: {
  id: string;
  eyebrow: string;
  /** The H2's first sentence, in --text-1. */
  title: string;
  /** The H2's second sentence, in --text-3. */
  quiet: string;
  lead?: ReactNode;
  children: ReactNode;
}) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className="scroll-mt-header py-section-y lg:px-6">
      <p className="font-mono text-eyebrow text-text-3">{eyebrow}</p>
      <h2 id={headingId} className="mt-4 max-w-headline text-d2 text-balance text-text-1">
        {title} <span className="text-text-3">{quiet}</span>
      </h2>
      {lead ? <p className="mt-4 max-w-lead text-lead text-text-3">{lead}</p> : null}
      <div className="mt-10 md:mt-12 xl:mt-16">{children}</div>
    </section>
  );
}
