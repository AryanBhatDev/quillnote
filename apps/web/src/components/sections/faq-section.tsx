import type { ReactNode } from "react";

const code = (text: string) => <code className="font-mono text-text-2">{text}</code>;

const questions: { q: string; a: ReactNode }[] = [
  {
    q: "What do I need to run it?",
    a: <>Node.js 22.13 or newer. Install with npm, pnpm or bun; you get two commands, {code("quill")} and {code("note")}, which are the same program.</>,
  },
  {
    q: "Does it sync between computers?",
    a: <>No. Your notes are one file in a folder you chose, so a sync tool or git repository you already use can carry that folder.</>,
  },
  {
    q: "Which editor opens on quill edit?",
    a: (
      <>
        {code("$VISUAL")}, then {code("$EDITOR")}, else {code("vi")}. The note opens as Markdown with its title and tags at the top, and quill
        saves only if something changed.
      </>
    ),
  },
  {
    q: "Where are my settings?",
    a: (
      <>
        In {code("~/.config/note/config.json")}, or under {code("$XDG_CONFIG_HOME")} when it's set. {code("quill config")} prints the path.
      </>
    ),
  },
  {
    q: "What happens to my notes if I uninstall?",
    a: <>They stay. {code("npm uninstall -g quillnote")} removes the program; the notes folder and the config file are yours to keep or delete.</>,
  },
];

/** 05 / Questions: heading on the left third, the answers on the right (DESIGN-DIRECTIONS §6.7). */
export function FaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-header py-section-y lg:px-6">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-4">
          <p className="font-mono text-eyebrow text-text-3">05 / Questions</p>
          <h2 id="faq-heading" className="mt-4 text-d2 text-balance text-text-1">
            Questions before you install. <span className="text-text-3">Short answers.</span>
          </h2>
        </div>
        <div className="flex flex-col lg:col-span-8">
          {questions.map(({ q, a }) => (
            <details key={q} className="faq-item border-t border-line-1 last:border-b">
              <summary className="pressable flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 text-lg text-text-1 hover:text-text-2">
                {q}
                <svg viewBox="0 0 16 16" aria-hidden className="faq-chevron size-4 shrink-0 fill-none stroke-text-3" strokeWidth={1.5}>
                  <path d="m4 6 4 4 4-4" />
                </svg>
              </summary>
              <p className="max-w-text pb-5 text-body-m text-text-3">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
