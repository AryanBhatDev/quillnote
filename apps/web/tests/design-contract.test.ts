import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// DESIGN-DIRECTIONS.md §3 and §10: components use tokens only.
const roots = ["src/app", "src/components"];
const files = roots.flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => join(root, f)),
);

describe("components use tokens only", () => {
  it("finds the component files", () => {
    expect(files.length).toBeGreaterThan(3);
  });

  it.each(files)("%s has no arbitrary values, raw hex or transition-all", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source.match(/\b[\w:-]+-\[[^\]]+\]/g) ?? []).toEqual([]);
    expect(source.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
    expect(source.match(/transition-all|transition:\s*all/g) ?? []).toEqual([]);
  });
});
