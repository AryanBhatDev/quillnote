// Works out the extra S3 keys the static export needs. CloudFront and S3 look
// a page up by its exact key: `docs/0.2/keys.html` is only found at
// /docs/0.2/keys.html. Links use /docs/0.2/keys, so each page is also uploaded
// under that name, and under `docs/0.2/keys/` for people who type a slash.
//
//   node scripts/site-keys.mjs out    # prints: key, a tab, the file to upload
//
// scripts/deploy-site.sh uploads what this prints, and scripts/serve-export.mjs
// serves the same keys to the tests.
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** Every file in the export, as its S3 key. */
export const exportedKeys = (out) =>
  readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(out, join(entry.parentPath, entry.name)).split(sep).join("/"));

/** [key, file] for each page's clean addresses. The home page and the 404 page already have theirs. */
export const cleanKeys = (out) =>
  exportedKeys(out)
    .filter((key) => key.endsWith(".html") && !["index.html", "404.html", "_not-found.html"].includes(key))
    .flatMap((key) => {
      const clean = key.slice(0, -".html".length);
      return [
        [clean, key],
        [`${clean}/`, key],
      ];
    });

/** Stops a build made with the tests' fixture version from being uploaded. */
export function assertShippable(out, content = fileURLToPath(new URL("../content/docs/", import.meta.url))) {
  const versions = readdirSync(content, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  const built = exportedKeys(out).flatMap((key) => /^docs\/(\d[^/]*)\.html$/.exec(key)?.[1] ?? []);
  const extra = built.filter((name) => !versions.includes(name));
  if (extra.length) throw new Error(`The export has docs for ${extra.join(", ")}, which content/docs doesn't. Is DOCS_FIXTURE set?`);
  const missing = versions.filter((name) => !built.includes(name));
  if (missing.length) throw new Error(`The export has no docs for ${missing.join(", ")}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) {
    console.error("Usage: node scripts/site-keys.mjs <export folder>");
    process.exit(2);
  }
  assertShippable(out);
  for (const [key, file] of cleanKeys(out)) console.log(`${key}\t${join(out, file)}`);
}
