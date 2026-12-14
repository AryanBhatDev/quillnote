import { ArrowUpRightIcon, GitHubIcon } from "../icons";
import { InstallBox } from "../install-box";

export const REPO_URL = "https://github.com/AryanBhatDev/quillnote";

/** The one centred section (DESIGN-DIRECTIONS §6.8): the install command again, then the footer. */
export function ClosingSection() {
  return (
    <section aria-labelledby="install-heading" className="flex flex-col items-center py-section-y text-center lg:px-6">
      <h2 id="install-heading" className="max-w-headline text-d1 text-balance text-text-1">
        Install quillnote. <span className="text-text-3">Then run quill.</span>
      </h2>
      <div className="mt-10 w-full max-w-104 text-left">
        <InstallBox note="MIT · Node 22.13+ · your notes stay on your machine" />
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="flex flex-col gap-4 border-t border-line-1 py-8 sm:flex-row sm:items-center sm:justify-between lg:px-6">
      <div className="flex flex-col gap-1">
        <span className="text-lg font-display text-text-1">quillnote</span>
        <span className="text-sm text-text-3">Notes for your terminal. MIT licensed.</span>
      </div>
      <a
        href={REPO_URL}
        className="hit-area pressable -ml-3 flex h-control items-center gap-1.5 self-start rounded-full px-3 text-sm font-medium text-text-2 select-none hover:bg-bg-hover hover:text-text-1 sm:ml-0 sm:-mr-3 sm:self-auto"
      >
        <GitHubIcon className="size-4" />
        Source on GitHub
        <ArrowUpRightIcon className="size-3.5 text-text-3" />
      </a>
    </footer>
  );
}
