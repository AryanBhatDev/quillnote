import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = { title: "Page not found · quillnote" };

export default function NotFound() {
  return (
    <div className="w-full">
      <SiteHeader>
        <div className="mx-auto flex h-header w-full max-w-page items-center lg:border-x lg:border-line-1 lg:px-6">
          <Link href="/" className="hit-area rounded-sm text-lg font-display text-text-1">
            quillnote
          </Link>
        </div>
      </SiteHeader>
      <div className="px-gutter">
        <main className="hero-screen mx-auto flex w-full max-w-page flex-col gap-4 py-section-y lg:border-x lg:border-line-1 lg:px-6">
          <h1 className="text-d1 text-balance text-text-1">There’s no page here.</h1>
          <p className="max-w-lead text-lead text-text-3">Check the address, or start from one of these pages.</p>
          <ul className="mt-2 flex gap-6 text-lead">
            <li>
              <Link href="/docs" className="hit-area rounded-xs text-accent-text underline underline-offset-2 hover:text-text-1">
                Docs
              </Link>
            </li>
            <li>
              <Link href="/" className="hit-area rounded-xs text-accent-text underline underline-offset-2 hover:text-text-1">
                Home page
              </Link>
            </li>
          </ul>
        </main>
      </div>
    </div>
  );
}
