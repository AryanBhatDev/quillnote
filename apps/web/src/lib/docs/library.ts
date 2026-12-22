import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lexer, type Token, type Tokens } from "marked";
import type { SearchEntry } from "./search";
import { HOME, type NavGroup, pageHref, type VersionInfo } from "./versions";

/**
 * The docs, read from Markdown at build time. Each version is a folder in
 * content/docs, named after the version, with a nav.json that orders its pages.
 * A page's title is its `#` heading and its description the paragraph after it.
 *
 * Pages link to each other as `page.md#anchor`, which also works on GitHub.
 * A link to a page or heading that doesn't exist fails the build.
 */

export interface Heading {
  depth: number;
  text: string;
  id: string;
}

export interface DocPage {
  slug: string;
  title: string;
  description: string;
  /** Everything after the title. */
  tokens: Token[];
  headings: Heading[];
}

export interface DocVersion extends VersionInfo {
  pages: DocPage[];
}

const CONTENT = join(process.cwd(), "content/docs");
/** Test-only versions. Never part of a normal build; scripts/deploy-site.sh refuses to upload one. */
const FIXTURES = join(process.cwd(), "e2e/fixtures/docs");

/** Newest first, by number: 10.0 comes before 9.1. */
const newestFirst = (a: string, b: string) => b.localeCompare(a, "en", { numeric: true });

let loaded: DocVersion[] | undefined;

/** Every version of the docs, newest first. The newest is the latest. */
export function docVersions(): DocVersion[] {
  if (loaded && process.env.NODE_ENV === "production") return loaded;
  const roots = process.env.DOCS_FIXTURE === "1" ? [CONTENT, FIXTURES] : [CONTENT];
  const folders = roots.flatMap((root) =>
    readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => ({ id: entry.name, folder: join(root, entry.name) })),
  );
  folders.sort((a, b) => newestFirst(a.id, b.id));
  loaded = folders.map(({ id, folder }, i) => readVersion(id, folder, i === 0));
  return loaded;
}

export function docVersion(id: string): DocVersion {
  const version = docVersions().find((v) => v.id === id);
  if (!version) throw new Error(`There are no docs for version ${id}.`);
  return version;
}

export function latestVersion(): DocVersion {
  const [latest] = docVersions();
  if (!latest) throw new Error("content/docs has no versions.");
  return latest;
}

export function docPage(version: DocVersion, slug: string): DocPage {
  const page = version.pages.find((p) => p.slug === slug);
  if (!page) throw new Error(`Version ${version.id} has no page "${slug}".`);
  return page;
}

/** A version without its page contents, for client components. */
export const versionInfo = ({ id, latest, groups }: DocVersion): VersionInfo => ({ id, latest, groups });

function readVersion(id: string, folder: string, latest: boolean): DocVersion {
  const nav = JSON.parse(readFileSync(join(folder, "nav.json"), "utf8")) as { title: string; pages: string[] }[];
  const slugs = nav.flatMap((group) => group.pages);
  const unlisted = readdirSync(folder).filter((f) => f.endsWith(".md") && !slugs.includes(f.slice(0, -3)));
  if (unlisted.length) throw new Error(`${folder}/nav.json doesn't list ${unlisted.join(", ")}.`);

  const pages = slugs.map((slug) => readPage(slug, join(folder, `${slug}.md`)));
  const title = new Map(pages.map((page) => [page.slug, page.title]));
  const groups: NavGroup[] = nav.map((group) => ({
    title: group.title,
    pages: group.pages.map((slug) => ({ slug, title: slug === HOME ? "Overview" : title.get(slug)! })),
  }));
  return { id, latest, groups, pages };
}

function readPage(slug: string, file: string): DocPage {
  if (!existsSync(file)) throw new Error(`${file} is in nav.json but doesn't exist.`);
  const all = lexer(readFileSync(file, "utf8"));
  const [first, ...tokens] = all;
  const intro = tokens.find((token) => token.type === "paragraph");
  if (first?.type !== "heading" || first.depth !== 1 || !intro) {
    throw new Error(`${file} should start with a # title and a paragraph.`);
  }
  const headings = tokens
    .filter((token): token is Tokens.Heading => token.type === "heading")
    .map((token) => ({ depth: token.depth, text: plainText([token]), id: headingId(token) }));
  const repeated = headings.find((h, i) => headings.findIndex((other) => other.id === h.id) !== i);
  if (repeated) throw new Error(`${file} has two headings with the anchor #${repeated.id}.`);
  return { slug, title: plainText([first]), description: plainText([intro]), tokens, headings };
}

/** A heading's anchor: its words in lower case, joined with dashes. `NOTE_DIR` keeps its underscore. */
export const headingId = (heading: Tokens.Heading): string =>
  plainText([heading])
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}_]+/gu, "-")
    .replace(/^-|-$/g, "");

/** The words in some Markdown, without its markup. Tables give their rows, not their column titles. */
export function plainText(tokens: readonly Token[]): string {
  return tokens
    .map((token) => {
      if (token.type === "html" || token.type === "space") return "";
      if (token.type === "table") {
        const table = token as Tokens.Table;
        return table.rows.map((row) => row.map((cell) => plainText(cell.tokens)).join(" ")).join("\n");
      }
      if (token.type === "list") return (token as Tokens.List).items.map((item) => plainText(item.tokens)).join("\n");
      const children = "tokens" in token ? token.tokens : undefined;
      if (children?.length) return plainText(children);
      return "text" in token ? String(token.text) : "";
    })
    .join("")
    .trimEnd();
}

/**
 * The address for a link written in a page: `commands.md#quill-new`,
 * `#a-heading-here` or a full https URL. Throws when nothing is there.
 */
export function resolveLink(version: DocVersion, page: DocPage, href: string): string {
  if (href.startsWith("https://")) return href;
  const [file = "", anchor] = href.split("#");
  const target = file === "" ? page : version.pages.find((p) => `${p.slug}.md` === file);
  if (!target || (anchor !== undefined && !target.headings.some((h) => h.id === anchor))) {
    throw new Error(`Broken link in the ${version.id} docs: ${page.slug}.md links to ${href}.`);
  }
  return file === "" ? `#${anchor}` : pageHref(version.id, target.slug, anchor);
}

/**
 * The reference entry a piece of inline code names, so every mention can link
 * to it: a heading written as code in the Reference group. `quill rm --yes`
 * names the entry `quill rm`.
 */
export function referenceEntry(version: DocVersion, code: string): { page: DocPage; id: string } | undefined {
  const reference = version.groups.find((group) => group.title === "Reference");
  for (const { slug } of reference?.pages ?? []) {
    const page = docPage(version, slug);
    for (const token of page.tokens) {
      if (token.type !== "heading") continue;
      const heading = token as Tokens.Heading;
      if (heading.tokens.length !== 1 || heading.tokens[0]?.type !== "codespan") continue;
      const name = heading.text.replaceAll("`", "");
      // `quill` alone is in nearly every sentence; linking it each time would only be noise.
      if (name === "quill") continue;
      if (code === name || code.startsWith(`${name} `)) return { page, id: headingId(heading) };
    }
  }
  return undefined;
}

/** What search looks through: one entry for each page's introduction and one for each heading. */
export function searchIndex(version: DocVersion): SearchEntry[] {
  return version.pages.flatMap((page) => {
    const entries: SearchEntry[] = [];
    const add = (heading: string | undefined, anchor: string | undefined, tokens: Token[]) => {
      const text = tokens.map((token) => plainText([token])).filter(Boolean).join(" ");
      entries.push({
        href: pageHref(version.id, page.slug, anchor),
        page: page.title,
        ...(heading ? { heading } : {}),
        text: text.replace(/\s+/g, " "),
      });
    };
    let heading: Tokens.Heading | undefined;
    let section: Token[] = [];
    const flush = () => add(heading && plainText([heading]), heading && headingId(heading), section);
    for (const token of page.tokens) {
      if (token.type === "heading") {
        flush();
        heading = token as Tokens.Heading;
        section = [];
      } else section.push(token);
    }
    flush();
    return entries;
  });
}
