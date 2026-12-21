import { readFileSync } from "node:fs";
import type { Token } from "marked";
import { describe, expect, it } from "vitest";
import { docPage, docVersion, docVersions, latestVersion, referenceEntry, resolveLink } from "../src/lib/docs/library";
import { matchingHref, pageHref } from "../src/lib/docs/versions";

function links(tokens: readonly Token[]): string[] {
  return tokens.flatMap((token) => {
    const own = token.type === "link" ? [String(token.href)] : [];
    const nested = [
      ...("tokens" in token ? (token.tokens ?? []) : []),
      ...(token.type === "list" ? token.items : []),
      ...(token.type === "table" ? [...token.header, ...token.rows.flat()].flatMap((cell: { tokens: Token[] }) => cell.tokens) : []),
    ];
    return [...own, ...links(nested)];
  });
}

describe("versions", () => {
  it("0.2 is the only version that ships, and the latest", () => {
    expect(docVersions().map((v) => v.id)).toEqual(["0.2"]);
    expect(latestVersion().id).toBe("0.2");
  });

  it("the matching page is the same page, or the version's home page when it has none", () => {
    const version = docVersion("0.2");
    expect(matchingHref(version, "commands")).toBe("/docs/0.2/commands");
    expect(matchingHref(version, "themes")).toBe("/docs/0.2");
    expect(matchingHref(version, "index")).toBe("/docs/0.2");
  });
});

describe("links between pages", () => {
  const version = docVersion("0.2");
  const storage = docPage(version, "storage");

  it("become site addresses", () => {
    expect(resolveLink(version, storage, "commands.md#quill-new")).toBe("/docs/0.2/commands#quill-new");
    expect(resolveLink(version, storage, "index.md")).toBe("/docs/0.2");
    expect(resolveLink(version, storage, "#json-or-sqlite")).toBe("#json-or-sqlite");
  });

  it.each(["nowhere.md", "commands.md#quill-fly", "#nothing", "/docs/0.2/commands", "http://example.com"])("%s is refused", (href) => {
    expect(() => resolveLink(version, storage, href)).toThrow(/Broken link in the 0\.2 docs: storage\.md/);
  });

  it("all resolve", () => {
    let count = 0;
    for (const v of docVersions()) {
      for (const page of v.pages) {
        for (const href of links(page.tokens)) {
          resolveLink(v, page, href);
          count++;
        }
      }
    }
    expect(count).toBeGreaterThan(60);
  });

  it("inline code that names a command or variable finds its reference entry", () => {
    const entry = (code: string) => {
      const found = referenceEntry(version, code);
      return found && pageHref(version.id, found.page.slug, found.id);
    };
    expect(entry("quill rm --yes")).toBe("/docs/0.2/commands#quill-rm");
    expect(entry("NOTE_DIR")).toBe("/docs/0.2/configuration#note_dir");
    expect(entry("quill")).toBeUndefined();
    expect(entry("quill rmx")).toBeUndefined();
  });
});

it("published addresses never disappear", () => {
  // Every page and heading that has been published. If this fails because you added one, add it to the file.
  // If something moved or was renamed, keep the old address working: people have linked to it.
  const published = readFileSync("content/docs/urls.txt", "utf8").trim().split("\n");
  const current = docVersions().flatMap((v) =>
    v.pages.flatMap((p) => [pageHref(v.id, p.slug), ...p.headings.map((h) => pageHref(v.id, p.slug, h.id))]),
  );
  expect(published).toEqual(current);
});
