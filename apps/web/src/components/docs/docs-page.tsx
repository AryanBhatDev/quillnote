import type { Metadata } from "next";
import Link from "next/link";
import { type DocPage, docVersions, type DocVersion, latestVersion, versionInfo } from "@/lib/docs/library";
import { hasPage, HOME, matchingHref, pageHref, type VersionInfo } from "@/lib/docs/versions";
import { ChevronIcon } from "../icons";
import { Footer } from "../sections/closing-section";
import { SiteHeader } from "../site-header";
import { Markdown } from "./markdown";
import { DocsSearch } from "./search-dialog";
import { VersionSwitcher } from "./version-switcher";

const SITE = "https://quillnote.littlelift.tech";

export function docsMetadata(version: DocVersion, page: DocPage): Metadata {
  return {
    title: page.slug === HOME ? `${page.title} docs` : `${page.title} · quillnote ${version.id} docs`,
    description: page.description,
    alternates: { canonical: `${SITE}${pageHref(version.id, page.slug)}` },
  };
}

/** A docs page: the page list on the left, the text, and "On this page" on wide screens. On phones both lists fold away. */
export function DocsPage({ version, page }: { version: DocVersion; page: DocPage }) {
  const latest = latestVersion();
  const sections = page.headings.filter((heading) => heading.depth === 2);
  return (
    <div className="w-full">
      <a
        href="#content"
        className="sr-only z-toast rounded-md bg-primary px-4 py-3 text-md text-on-primary focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to the text
      </a>
      <SiteHeader>
        <div className="mx-auto flex h-header w-full max-w-page items-center gap-4 lg:border-x lg:border-line-1 lg:px-6">
          <Link href="/" className="hit-area rounded-sm text-lg font-display text-text-1">
            quillnote
          </Link>
          <Link href="/docs" className="hit-area pressable rounded-sm text-md text-text-2 hover:text-text-1">
            Docs
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <DocsSearch key={version.id} version={version.id} />
            <VersionSwitcher key={`${version.id}/${page.slug}`} versions={docVersions().map(versionInfo)} current={version.id} slug={page.slug} />
          </div>
        </div>
      </SiteHeader>

      <div className="px-gutter">
        <div className="mx-auto w-full max-w-page lg:border-x lg:border-line-1">
          <div className="lg:flex">
            <nav aria-label={`${version.id} docs`} className="docs-rail hidden w-sidebar shrink-0 border-r border-line-1 px-3 py-8 lg:block">
              <PageList version={version} slug={page.slug} />
            </nav>

            <details key={page.slug} className="disclosure border-b border-line-1 lg:hidden">
              <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 text-md text-text-1">
                <span>
                  <span className="text-text-3">Pages: </span>
                  {page.slug === HOME ? "Overview" : page.title}
                </span>
                <ChevronIcon className="faq-chevron size-4 shrink-0 text-text-3" />
              </summary>
              <nav aria-label={`${version.id} docs`} className="pb-6">
                <PageList version={version} slug={page.slug} />
              </nav>
            </details>

            <main id="content" tabIndex={-1} className="flex min-w-0 flex-1 justify-center outline-none lg:px-10 xl:justify-between xl:gap-12">
              <article className="flex w-full max-w-text min-w-0 flex-col gap-4 py-8 lg:py-12">
                {version.id === latest.id ? null : <ArchiveNotice version={version} latest={latest} slug={page.slug} />}
                <h1 className="text-d2 text-balance text-text-1">{page.title}</h1>
                {sections.length > 2 && page.slug !== HOME ? (
                  <details key={page.slug} className="disclosure rounded-lg shadow-elev-1 xl:hidden">
                    <summary className="flex min-h-hit cursor-pointer items-center justify-between gap-4 rounded-lg px-4 text-md text-text-2">
                      On this page
                      <ChevronIcon className="faq-chevron size-4 shrink-0 text-text-3" />
                    </summary>
                    <SectionList sections={sections} className="px-4 pb-3" />
                  </details>
                ) : null}
                <Markdown version={version} page={page} />
                <Neighbours version={version} slug={page.slug} />
              </article>
              <aside className="docs-rail hidden w-52 shrink-0 py-12 xl:block">
                {sections.length > 1 ? (
                  <>
                    <p className="pb-2 text-sm text-text-3">On this page</p>
                    <SectionList sections={sections} />
                  </>
                ) : null}
              </aside>
            </main>
          </div>
          <Footer />
        </div>
      </div>
    </div>
  );
}

/** Every page of an archived version says so and leads to the same page in the latest one. */
function ArchiveNotice({ version, latest, slug }: { version: VersionInfo; latest: VersionInfo; slug: string }) {
  return (
    <div role="note" aria-label="Earlier version" className="mb-4 flex flex-col gap-1 rounded-lg bg-warning-tint px-4 py-3 text-body-m text-warning-ink">
      <p>These docs are for quillnote {version.id}, an earlier version.</p>
      <p>
        <Link href={matchingHref(latest, slug)} className="rounded-xs font-medium underline underline-offset-2">
          {hasPage(latest, slug) ? `Read this page for ${latest.id}, the latest version` : `Go to the docs for ${latest.id}, the latest version`}
        </Link>
      </p>
    </div>
  );
}

function PageList({ version, slug }: { version: VersionInfo; slug: string }) {
  return (
    <div className="flex flex-col gap-6">
      {version.groups.map((group) => (
        <div key={group.title}>
          <p className="px-3 pb-1 text-sm text-text-3">{group.title}</p>
          <ul>
            {group.pages.map((page) => (
              <li key={page.slug}>
                <Link
                  href={pageHref(version.id, page.slug)}
                  prefetch={false}
                  aria-current={page.slug === slug ? "page" : undefined}
                  className={`flex min-h-hit items-center rounded-md px-3 py-1.5 text-md lg:min-h-control ${
                    page.slug === slug ? "bg-bg-active text-text-1" : "text-text-2 hover:bg-bg-hover hover:text-text-1"
                  }`}
                >
                  {page.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function SectionList({ sections, className = "" }: { sections: { id: string; text: string }[]; className?: string }) {
  return (
    <ul className={className}>
      {sections.map((section) => (
        <li key={section.id}>
          <a href={`#${section.id}`} className="flex min-h-hit items-center rounded-sm py-1 text-md text-text-2 hover:text-text-1 xl:min-h-nav-row xl:text-sm">
            {section.text}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The pages before and after this one, in reading order. */
function Neighbours({ version, slug }: { version: VersionInfo; slug: string }) {
  const pages = version.groups.flatMap((group) => group.pages);
  const at = pages.findIndex((page) => page.slug === slug);
  const [previous, next] = [pages[at - 1], pages[at + 1]];
  const link = (page: { slug: string; title: string }, label: string, className: string) => (
    <Link href={pageHref(version.id, page.slug)} prefetch={false} className={`flex min-h-hit flex-col justify-center rounded-sm text-md text-text-1 hover:text-text-2 ${className}`}>
      <span className="text-sm text-text-3">{label}</span>
      {page.title}
    </Link>
  );
  return (
    <nav aria-label="Previous and next page" className="mt-8 flex justify-between gap-6 border-t border-line-1 pt-6">
      {previous ? link(previous, "Previous", "") : <span />}
      {next ? link(next, "Next", "text-right") : null}
    </nav>
  );
}
