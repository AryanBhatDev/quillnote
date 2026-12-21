import { describe, expect, it } from "vitest";
import { docVersion, searchIndex } from "../src/lib/docs/library";
import { search } from "../src/lib/docs/search";

const index = searchIndex(docVersion("0.2"));
const top = (query: string) => search(index, query)[0]?.href;

describe("searching the 0.2 docs", () => {
  it.each([
    ["quill new", "/docs/0.2/commands#quill-new"],
    ["NOTE_DIR", "/docs/0.2/configuration#note_dir"],
    ["exit codes", "/docs/0.2/output#exit-codes"],
    ["sqlite", "/docs/0.2/storage#json-or-sqlite"],
    ["tags", "/docs/0.2/notes#tags"],
    ["restore", "/docs/0.2/back-up-notes#restore-a-copy"],
  ])("%s finds %s first", (query, href) => {
    expect(top(query)).toBe(href);
  });

  it("finds sections for a question typed in full", () => {
    const hrefs = search(index, "how do I delete a note?").map((r) => r.href);
    expect(hrefs).toContain("/docs/0.2/notes#delete-a-note");
  });

  it("shows the text around the match", () => {
    const hit = search(index, "wl-clipboard")[0];
    expect(hit?.href).toBe("/docs/0.2/fix-a-problem#copying-does-nothing");
    expect(hit?.snippet).toContain("wl-clipboard");
  });

  it("finds nothing for text that isn't there, and treats symbols as plain text", () => {
    expect(search(index, "zebra")).toEqual([]);
    expect(search(index, "((")).toEqual([]);
    expect(search(index, "  ")).toEqual([]);
  });
});
