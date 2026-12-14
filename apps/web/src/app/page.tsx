import { HeroScene } from "@/components/hero-scene";
import { ArrowUpRightIcon, GitHubIcon } from "@/components/icons";
import { InstallBox } from "@/components/install-box";
import { Hairline } from "@/components/section";
import { SiteHeader } from "@/components/site-header";
import { ClosingSection, Footer, REPO_URL } from "@/components/sections/closing-section";
import { CommandsSection } from "@/components/sections/commands-section";
import { FaqSection } from "@/components/sections/faq-section";
import { NotesSection } from "@/components/sections/notes-section";
import { SetupSection } from "@/components/sections/setup-section";
import { StorageSection } from "@/components/sections/storage-section";

/**
 * The site: the hero fills the first screen exactly (the Rive scene takes
 * what the copy leaves), then one section per screen below it (ADR 0002).
 */
export default function Home() {
  return (
    <div className="w-full">
      <SiteHeader>
        <div className="hero-enter hero-enter-1 mx-auto flex h-header w-full max-w-page items-center justify-between lg:border-x lg:border-line-1 lg:px-6">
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
        </div>
      </SiteHeader>

      <div className="px-gutter">
        {/* Rails: 1px --line-1 at the container edges, the whole way down (desktop only). */}
        <div className="mx-auto w-full max-w-page lg:border-x lg:border-line-1">
          <main>
            <div className="hero-screen flex min-h-0 flex-col">
              <div className="hero-enter hero-enter-2 flex flex-col gap-6 pt-4 lg:flex-row lg:items-end lg:justify-between lg:gap-12 lg:px-6 lg:pt-8">
                <div className="flex min-w-0 flex-col gap-4">
                  <h1 className="max-w-headline text-d1 text-balance text-text-1">
                    Notes for your terminal.{" "}
                    <span className="text-text-3">Saved as JSON or SQLite in a folder you pick.</span>
                  </h1>
                  <p className="max-w-lead text-lead text-text-3">
                    Run <code className="font-mono whitespace-nowrap text-text-2">quill</code> for a keyboard-driven view to browse,
                    search and write notes, or script it with plain commands and{" "}
                    <code className="font-mono whitespace-nowrap text-text-2">--json</code> output.
                  </p>
                </div>
                <div className="flex shrink-0 flex-col lg:w-104">
                  <InstallBox note="MIT · Node 22.13+ · one file on your disk: notes.json or notes.db" />
                </div>
              </div>

              {/* The hairline under the copy block, running rail to rail with a + at each crossing. */}
              <div className="mt-6 lg:mt-8">
                <Hairline />
              </div>

              <div className="hero-enter hero-enter-3 flex min-h-0 flex-1 flex-col pt-6 pb-4 lg:px-6 lg:pt-8 lg:pb-8">
                <div className="scene-slot min-h-0 flex-1">
                  <HeroScene />
                </div>
              </div>
            </div>

            <Hairline />
            <SetupSection />
            <Hairline />
            <NotesSection />
            <Hairline />
            <CommandsSection />
            <Hairline />
            <StorageSection />
            <Hairline />
            <FaqSection />
            <Hairline />
            <ClosingSection />
          </main>
          <Footer />
        </div>
      </div>
    </div>
  );
}
