import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Tokens } from "marked";
import { afterAll, describe, expect, it, vi } from "vitest";
import { docPage, docVersion, plainText } from "../src/lib/docs/library";

/**
 * Checks the 0.2 docs against the published quillnote@0.2.0 package, installed
 * from npm under the name quillnote-0.2. The source in apps/cli moves on to
 * later versions, so it can't be the reference for these pages.
 *
 * - `console` blocks are run, a page at a time in a fresh home folder, and the
 *   output has to match. `<!-- run: … -->` comments run first-time setup that
 *   the page doesn't show; a note made there ends in `# <the id the page uses>`.
 * - `bash` blocks are shown but not run; the quill commands in them have to exist.
 */
const packageDir = join(process.cwd(), "node_modules/quillnote-0.2");
const version = docVersion("0.2");
// Each command starts Node, which is slow on a busy machine.
vi.setConfig({ testTimeout: 120_000 });

const sandbox = realpathSync(mkdtempSync(join(tmpdir(), "quillnote-docs-")));
mkdirSync(join(sandbox, "bin"));
for (const name of ["quill", "note"]) symlinkSync(realpathSync(join(packageDir, "dist/bin.mjs")), join(sandbox, "bin", name));
afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

/** A shell in its own home folder, with nothing from the developer's environment but PATH. */
function shell(name: string) {
  const home = join(sandbox, name);
  mkdirSync(home);
  const env = {
    HOME: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    TMPDIR: sandbox,
    PATH: `${join(sandbox, "bin")}:${process.env.PATH}`,
    TZ: "UTC",
    NODE_ENV: "production" as const,
  };
  let cwd = home;
  return {
    home,
    run(command: string) {
      const result = spawnSync("bash", ["-c", command], { cwd, env, encoding: "utf8", input: "" });
      return { output: result.stdout + result.stderr, code: result.status };
    },
    /** Hidden setup may change the folder and PATH for the commands after it. */
    setup(command: string) {
      const script = `set -e\n${command}\nprintf '\\n%s\\n%s' "$PWD" "$PATH"`;
      const lines = execFileSync("bash", ["-c", script], { cwd, env, encoding: "utf8", input: "" }).split("\n");
      env.PATH = lines.pop()!;
      cwd = lines.pop()!;
      return lines.join("\n");
    },
  };
}

/** What quill prints for `--help` and `--version`, kept so each is only run once. */
const printed = new Map<string, string>();
function quill(...args: string[]): string {
  const key = args.join(" ");
  const home = join(sandbox, "help");
  const text =
    printed.get(key) ??
    execFileSync(process.execPath, [join(packageDir, "dist/bin.mjs"), ...args], {
      env: { HOME: home, XDG_CONFIG_HOME: home, NOTE_DIR: home, NODE_ENV: "production" },
      encoding: "utf8",
      input: "",
    });
  printed.set(key, text);
  return text;
}

/** Dates differ on every run; only their shape is compared. */
const maskDates = (text: string) =>
  text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "<timestamp>").replace(/\d{4}-\d\d-\d\d \d\d:\d\d/g, "<date>");

const savedIds = (text: string) => [...text.matchAll(/✓ Saved ([0-9a-z]{6})/g)].map((m) => m[1]!);

/** Every `$ command` in a console block, with the output shown under it. */
function sessions(text: string): { command: string; output: string }[] {
  return text
    .split(/^\$ /m)
    .slice(1)
    .map((part) => {
      const [command = "", ...output] = part.split("\n");
      return { command, output: output.join("\n").trimEnd() };
    });
}

it("the reference package is the published 0.2.0", () => {
  const { version: installed } = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8")) as { version: string };
  expect(installed).toBe("0.2.0");
  expect(quill("--version").trim()).toBe("0.2.0");
});

describe("examples print what the docs say", () => {
  const pages = version.pages.filter((p) => p.tokens.some((t) => t.type === "code" && t.lang === "console"));

  it("finds the examples", () => expect(pages.length).toBeGreaterThan(8));

  it.each(pages.map((p) => [p.slug, p] as const))("%s", (slug, page) => {
    const sh = shell(slug);
    /** Ids in the docs → the ones this run got. */
    const ids = new Map<string, string>();
    const real = (command: string) =>
      command.replace(/\b[0-9a-z]{3,6}\b/g, (word) => {
        for (const [shown, actual] of ids) if (shown.startsWith(word)) return actual;
        return word;
      });
    for (const token of page.tokens) {
      if (token.type === "html") {
        const setup = /^<!-- run: (.+) -->$/gm;
        for (const [, command] of token.raw.matchAll(setup)) {
          const [id] = savedIds(sh.setup(command!));
          const shown = / # ([0-9a-z]{6})$/.exec(command!)?.[1];
          if (id && shown) ids.set(shown, id);
        }
        continue;
      }
      if (token.type !== "code" || token.lang !== "console") continue;
      for (const { command, output } of sessions(token.text)) {
        const result = sh.run(real(command));
        savedIds(output).forEach((id, i) => ids.set(id, savedIds(result.output)[i] ?? id));
        let actual = result.output.replaceAll(sh.home, "/home/you");
        for (const [id, actualId] of ids) actual = actual.replaceAll(actualId, id);
        expect(maskDates(actual.trimEnd()), `$ ${command}`).toBe(maskDates(output));
      }
    }
  });
});

describe("the reference covers the whole package", () => {
  const commands = [...quill("--help").matchAll(/^ {4}([a-z]+)(?: [[<]\w+[\]>])? {2,}/gm)].map((m) => m[1]!);
  const reference = docPage(version, "commands");

  /** A command's section as text, options with their backslashes gone. */
  const section = (heading: string) => {
    const from = reference.tokens.findIndex((t) => t.type === "heading" && plainText([t]) === heading);
    const rest = reference.tokens.slice(from + 1);
    const to = rest.findIndex((t) => t.type === "heading");
    return from < 0 ? undefined : rest.slice(0, to < 0 ? undefined : to);
  };

  it("has one entry for each command, and none for anything else", () => {
    const entries = reference.headings.map((h) => h.text).filter((text) => text.startsWith("quill "));
    expect(entries.sort()).toEqual(commands.map((name) => `quill ${name}`).sort());
    expect(commands).toHaveLength(8);
  });

  it.each(commands)("quill %s lists exactly the options it has", (name) => {
    const flags = (text: string) => [...new Set(text.match(/(?<![\w-])--?[a-z]+/g) ?? [])].sort();
    const help = quill(name, "--help").split("Examples")[0]!;
    const table = section(`quill ${name}`)?.find((t): t is Tokens.Table => t.type === "table");
    const documented = (table?.rows ?? []).map((row) => plainText(row[0]!.tokens)).join(" ");
    expect(flags(documented)).toEqual(flags(help));
  });

  it("documents every environment variable the package reads for itself", () => {
    const source = readFileSync(join(packageDir, "dist/bin.mjs"), "utf8");
    const read = new Set([...source.matchAll(/\benv\.([A-Z_]+)\b/g)].map((m) => m[1]!));
    // Set by the system, not by people: home folders, the temp folder, the display server.
    for (const system of ["HOME", "USERPROFILE", "TMPDIR", "WAYLAND_DISPLAY", "DISPLAY"]) read.delete(system);
    const entries = docPage(version, "configuration").headings.map((h) => h.text).filter((text) => /^[A-Z_]+$/.test(text));
    expect(entries.sort()).toEqual([...read].sort());
  });

  it("documents every key the package listens for", () => {
    const source = readFileSync(join(packageDir, "dist/bin.mjs"), "utf8");
    // Ctrl+C and Ctrl+U are bound as "c" and "u"; "Y" and "N" answer a question like "y" and "n".
    const names: Record<string, string> = { c: "Ctrl+C", u: "Ctrl+U", Y: "y", N: "n" };
    const bound = [...source.matchAll(/input === "(.)"/g)].map((m) => names[m[1]!] ?? m[1]!);
    const text = plainText(docPage(version, "keys").tokens);
    expect(bound.length).toBeGreaterThan(8);
    for (const key of bound) expect(text, `the key ${key}`).toMatch(new RegExp(`(^|\\s)${key.replace(/[/+]/g, "\\$&")}(\\s|,|$)`, "m"));
  });

  it("every command shown but not run exists, with the options shown", () => {
    const shown = version.pages.flatMap((page) =>
      page.tokens.flatMap((t) => (t.type === "code" && t.lang === "bash" ? [...t.text.matchAll(/\bquill ([a-z]+)([^|\n#]*)/g)] : [])),
    );
    expect(shown.length).toBeGreaterThan(5);
    for (const [line, name, rest] of shown) {
      expect(commands, line).toContain(name);
      for (const flag of rest!.replace(/"[^"]*"/g, "").match(/(?<!\S)--?[a-z]+/g) ?? []) expect(quill(name!, "--help"), line).toContain(flag);
    }
  });
});

describe("the sections link to each other", () => {
  const group = (title: string) => version.groups.find((g) => g.title === title)!.pages.map((p) => docPage(version, p.slug));

  it("every command and variable in the reference links to the page that explains it", () => {
    const learnAndGuides = [...group("Learn"), ...group("Guides")].map((p) => `${p.slug}.md`);
    for (const page of group("Reference")) {
      const unlinked: string[] = [];
      let entry: string | undefined;
      let linked = true;
      const close = () => {
        if (entry && !linked) unlinked.push(entry);
      };
      for (const token of page.tokens) {
        if (token.type === "heading") {
          close();
          const text = plainText([token]);
          entry = /^quill|^[A-Z_]+$/.test(text) ? text : undefined;
          linked = false;
        } else if (learnAndGuides.some((file) => token.raw.includes(`](${file}`))) linked = true;
      }
      close();
      // EDITOR and XDG_CONFIG_HOME are explained by the entry just above them.
      expect(unlinked.filter((name) => !["EDITOR", "XDG_CONFIG_HOME"].includes(name)), page.slug).toEqual([]);
    }
  });
});
