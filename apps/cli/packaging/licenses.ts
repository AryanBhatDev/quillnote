import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

/** The file in each platform package with the licences of everything compiled into the program. */
export const LICENSES = "THIRD_PARTY_LICENSES.md";

/** Files with a licence, and what one refers to: who wrote it, patents granted, and where an LGPL library's source is. */
const TEXTS = /^(licen[cs]e|copying|notice|authors|patents)|-source\.md$/i;

/** Licences of packages that leave theirs out of the npm package, from their repositories. */
const MISSING: Record<string, string> = {
  // https://github.com/facebook/yoga/blob/main/LICENSE
  "yoga-layout": `MIT License

Copyright (c) Facebook, Inc. and its affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`,
};

/**
 * The licences of the packages whose files went into the program, which mostly
 * have to go with every copy, and Bun's own page about itself and the
 * libraries linked into it. Fails for a package without a licence file, so
 * that a new dependency can't go out without one.
 *
 * @param inputs every file in the program, relative to the current folder
 */
export async function licenses(inputs: readonly string[]): Promise<string> {
  const folders = new Set(inputs.flatMap((path) => /^.*node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(path)?.[0] ?? []));
  const sections: string[] = [];
  for (const folder of folders) {
    const { name, version } = JSON.parse(await readFile(resolve(folder, "package.json"), "utf8")) as { name: string; version: string };
    const files = (await readdir(folder)).filter((file) => TEXTS.test(file)).sort();
    const missing = MISSING[name];
    if (!files.length && !missing) throw new Error(`${name}@${version} is part of the program and has no licence file. Find its licence before releasing.`);
    const texts = files.length ? await Promise.all(files.map((file) => readFile(resolve(folder, file), "utf8"))) : [missing!];
    sections.push(`## ${name} ${version}\n\n${texts.map((text) => text.trim()).join("\n\n")}\n`);
  }
  const bunTypes = dirname(Bun.resolveSync("bun-types/package.json", dirname(Bun.resolveSync("@types/bun/package.json", import.meta.dirname))));
  const bun = (await readFile(join(bunTypes, "docs/project/license.mdx"), "utf8")).replace(/^---\n.*?\n---\n/s, "");
  return [
    "# Licences of the software in this program\n",
    "Quillnote's own licence is in LICENSE. Its source, and how to build it with another version of Bun, is at https://github.com/AryanBhatDev/quillnote.\n",
    ...sections.sort(),
    `## Bun ${Bun.version}\n\n${bun.trim()}\n`,
  ].join("\n");
}
