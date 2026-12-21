/**
 * What the docs' client components need to know about versions: ids, titles
 * and links, without the page contents. Safe to import in the browser.
 */

export interface NavGroup {
  title: string;
  pages: { slug: string; title: string }[];
}

export interface VersionInfo {
  /** `0.2`, as in the URL. */
  id: string;
  latest: boolean;
  groups: NavGroup[];
}

/** The page at `/docs/<version>` itself. */
export const HOME = "index";

/** A page's permanent address. Every version keeps its number in the URL, the latest one too. */
export function pageHref(version: string, slug: string = HOME, anchor?: string): string {
  return `/docs/${version}${slug === HOME ? "" : `/${slug}`}${anchor ? `#${anchor}` : ""}`;
}

export const hasPage = (version: VersionInfo, slug: string): boolean =>
  version.groups.some((group) => group.pages.some((page) => page.slug === slug));

/** Where a reader of `slug` lands in another version: the same page if it has one, else its home page. */
export const matchingHref = (version: VersionInfo, slug: string): string =>
  pageHref(version.id, hasPage(version, slug) ? slug : HOME);
