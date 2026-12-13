import { ArrowUpRightIcon, GitHubIcon } from "@/components/icons";
import { InstallBox } from "@/components/install-box";
import { ScenePlaceholder } from "@/components/scene-placeholder";

const REPO_URL = "https://github.com/AryanBhatDev/note-taking-cli-in-js";

/** A 5×5 `+` where the hairline crosses a rail (§3.6), the page's only ornament. */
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
 * The whole site: one 100dvh screen that never scrolls (ADR 0001,
 * docs/design/direction.md "The one-screen hero plan").
 */
export default function Home() {
  return (
    <div className="flex h-dvh w-full flex-col px-gutter">
      {/* Rails: 1px --line-1 at the container edges, from the top bar to the bottom (desktop only). */}
      <div className="mx-auto flex min-h-0 w-full max-w-page flex-1 flex-col lg:border-x lg:border-line-1">
        <header className="hero-enter hero-enter-1 flex h-header shrink-0 items-center justify-between lg:px-6">
          <span className="text-lg font-display text-text-1">quillnote</span>
          <a
            href={REPO_URL}
            aria-label="quillnote source on GitHub"
            className="hit-area pressable -mr-3 flex h-control items-center gap-1.5 rounded-full px-3 text-sm font-medium text-text-2 select-none hover:bg-bg-hover hover:text-text-1"
          >
            <GitHubIcon className="size-4" />
            GitHub
            <ArrowUpRightIcon className="size-3.5 text-text-3" />
          </a>
        </header>

        <main className="flex min-h-0 flex-1 flex-col">
          <div className="hero-enter hero-enter-2 flex flex-col gap-6 pt-4 lg:flex-row lg:items-end lg:justify-between lg:gap-12 lg:px-6 lg:pt-8">
            <div className="flex min-w-0 flex-col gap-4">
              <h1 className="max-w-headline text-d1 text-balance text-text-1">
                Notes for your terminal.{" "}
                <span className="text-text-3">Saved as JSON or SQLite in a folder you pick.</span>
              </h1>
              <p className="max-w-lead text-lead text-text-3">
                Run <code className="font-mono whitespace-nowrap text-text-2">quill</code> for a keyboard-driven view to browse, search
                and write notes, or script it with plain commands and{" "}
                <code className="font-mono whitespace-nowrap text-text-2">--json</code> output.
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-3 lg:w-104">
              <InstallBox />
              <p className="font-mono text-mono-xs text-balance text-text-3">
                MIT · Node 22.13+ · one file on your disk: notes.json or notes.db
              </p>
            </div>
          </div>

          {/* The hairline under the copy block, running rail to rail with a + at each crossing. */}
          <div aria-hidden className="relative mt-6 h-px shrink-0 bg-line-1 lg:mt-8">
            <Tick side="left" />
            <Tick side="right" />
          </div>

          <div className="hero-enter hero-enter-3 flex min-h-0 flex-1 flex-col pt-6 pb-4 lg:px-6 lg:pt-8 lg:pb-8">
            <div className="scene-slot min-h-0 flex-1">
              <ScenePlaceholder />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
