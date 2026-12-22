import Link from "next/link";
import { InstallBox } from "../install-box";

/** The one centred section: the install command again, then the footer. */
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
    <footer className="border-t border-line-1 py-8 lg:px-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-lg font-display text-text-1">quillnote</span>
          <span className="text-sm text-text-3">Notes for your terminal. MIT licensed.</span>
        </div>
        <Link href="/docs" className="hit-area pressable rounded-sm text-md text-text-2 hover:text-text-1">
          Read the docs
        </Link>
      </div>
    </footer>
  );
}
