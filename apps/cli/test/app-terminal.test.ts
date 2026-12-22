import { chmod, copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Terminal } from "@quillnote/bench/terminal";
import { describe, expect, it } from "vitest";
import { openNotes } from "../src/store/notes.js";
import { seed, tempDir } from "./helpers.js";

const src = join(import.meta.dirname, "../src/bin.ts");
const crash = join(import.meta.dirname, "fixtures/crash.ts");

/** quill in a real pseudo-terminal, started by a shell that records the terminal's settings before and after. */
async function start(program = src, { from02 = false } = {}) {
  const home = await tempDir();
  const dir = join(home, "notes");
  await mkdir(dir);
  const at = "2026-01-01T00:00:00.000Z";
  if (from02) await copyFile(join(import.meta.dirname, "fixtures/v0.2/notes.json"), join(dir, "notes.json"));
  else seed(dir, ["Alpha", "Beta"].map((title, i) => ({ id: `n0000${i}`, title, body: `about ${title}`, tags: [], createdAt: at, updatedAt: at })));
  const script = join(home, "start.sh");
  // The shell ignores the signals meant for quill, which gets its pid by replacing the inner one.
  await writeFile(script, `stty -g > before\nsh -c 'echo $$ > pid; exec "$0" "$@"' "$@"\necho $? > code\nstty -g > after\necho THE SHELL\nsleep 60\n`);
  const t = new Terminal(["sh", script, process.execPath, program], {
    env: { HOME: home, XDG_CONFIG_HOME: join(home, ".config"), NOTE_DIR: dir, PATH: process.env.PATH ?? "", TERM: "xterm-256color" },
    cwd: home,
    columns: 100,
    rows: 30,
    timeout: 20_000,
  });
  const first = from02 ? "Move your" : "q quit";
  await t.until(first, (screen) => screen.some((row) => row.includes(first)));
  expect(t.fullScreen()).toBe(!from02);
  const read = async (name: string) => (await readFile(join(home, name), "utf8")).trim();
  return {
    t,
    dir,
    home,
    pid: async () => Number(await read("pid")),
    signal: async (signal: NodeJS.Signals) => void process.kill(Number(await read("pid")), signal),
    /** Waits for the shell to have the terminal back, and checks that it's as it was. */
    async ended(): Promise<{ code: string; screen: string }> {
      if (!t.screen().includes("THE SHELL")) await t.until("the shell", (screen) => screen.includes("THE SHELL"));
      await t.quiet(100);
      const result = { code: await read("code"), screen: t.screen().join("\n").trim() };
      expect(t.fullScreen()).toBe(false);
      expect(await read("after")).toBe(await read("before"));
      t.kill("SIGKILL");
      return result;
    },
  };
}

it("ctrl+k and ? arrive in a real terminal, with what's typed right after them", async () => {
  const { t, dir, ended } = await start();
  await t.send("the text", "e\x0bstop\x0bKept ", (screen) => screen.some((row) => row.includes("Kept about")));
  await t.send("help", "\x0bstop editing\r?undo", (screen) => screen.some((row) => /ctrl\+z +Undo/.test(row)));
  await t.sendBlind("\x03");
  expect((await ended()).code).toBe("0");
  const store = openNotes(dir);
  expect([...store.each()].map(({ body }) => body)).toContainEqual(expect.stringMatching(/^Kept about/));
  store.close();
});

describe("the terminal is given back as it was", () => {
  it.each([["q", "q"], ["Ctrl+C", "\x03"]])("after quitting with %s", async (_, key) => {
    const { t, ended } = await start();
    await t.sendBlind(key);
    expect(await ended()).toEqual({ code: "0", screen: "THE SHELL" });
  });

  it("after a no to moving 0.2 notes", async () => {
    const { t, dir, ended } = await start(src, { from02: true });
    await t.sendBlind("n");
    const { code, screen } = await ended();
    expect(code).toBe("1");
    expect(screen).toContain("Your notes weren't moved, and nothing was changed.");
    expect(await readdir(dir)).toEqual(["notes.json"]);
  });

  it.each([["SIGTERM", "143"], ["SIGHUP", "129"], ["SIGINT", "130"]] as const)("after %s", async (signal, code) => {
    const quill = await start();
    await quill.signal(signal);
    expect((await quill.ended()).code).toBe(code);
  });

  it.each([["handling a key", "j"], ["a timer", "t"], ["a promise", "r"], ["drawing", "w"]])("after a crash in %s, with a two-line error", async (_, key) => {
    const { t, ended } = await start(crash);
    await t.sendBlind(key);
    const { code, screen } = await ended();
    expect(code).toBe("1");
    expect(screen).toBe("✗ Something went wrong: boom\n    Run the command again with --debug to see the details.\nTHE SHELL");
  });
});

describe("text typed just before quill ends is on disk", () => {
  const typed = async (program?: string) => {
    const quill = await start(program);
    await quill.t.send("the editor", "e", (screen) => screen.some((row) => row.includes("esc done")));
    await quill.t.sendBlind("typed ", 0);
    return quill;
  };
  const body = (dir: string) => {
    const store = openNotes(dir);
    try {
      return store.get("n00000")?.body;
    } finally {
      store.close();
    }
  };

  it.each([["a crash", "\x07", "1"], ["nobody reading the output (EPIPE)", "\x0e", "1"], ["a terminal that's gone (EIO)", "\x0f", "1"]])("after %s", async (_, key, code) => {
    const { t, dir, ended } = await typed(join(import.meta.dirname, "fixtures/crash-typing.ts"));
    await t.sendBlind(key, 0);
    expect((await ended()).code).toBe(code);
    expect(body(dir)).toBe("typed about Alpha");
  });

  it.each(["SIGTERM", "SIGHUP"] as const)("after %s", async (name) => {
    const { dir, signal, ended } = await typed();
    await signal(name);
    await ended();
    expect(body(dir)).toBe("typed about Alpha");
  });

  it("when it's the first text typed, and the hang-up came before quill had read it", async () => {
    const { t, dir, home, ended } = await start(join(import.meta.dirname, "fixtures/busy-hang-up.ts"));
    await t.send("the editor", "e", (screen) => screen.some((row) => row.includes("esc done")));
    await t.sendBlind("\x07", 0);
    await expect.poll(() => readdir(home)).toContain("busy");
    await t.sendBlind("typed ", 0);
    expect((await ended()).code).toBe("129");
    expect(body(dir)).toBe("typed about Alpha");
  });

  it("after a hang-up while a prompt has the terminal, in a file when the note couldn't be saved", async () => {
    const { t, dir, home, pid } = await typed();
    const files = (await readdir(dir)).map((name) => join(dir, name));
    for (const file of files) await chmod(file, 0o444);
    await chmod(dir, 0o555);
    try {
      await t.sendBlind("more ", 0);
      await t.until("the failure", (screen) => screen.some((row) => row.includes("not saved")));
      await t.send("the list", "\x1b", (screen) => screen.some((row) => row.includes("isn't saved")));
      await t.send("the prompt", "n", (screen) => !screen.some((row) => row.includes("Notebooks")));
      process.kill(await pid(), "SIGHUP");
      const config = join(home, ".config");
      const rescued = async () => (await readdir(config, { recursive: true }).catch(() => [])).filter((name) => name.endsWith("n00000.md"));
      await expect.poll(rescued, { timeout: 8000 }).toHaveLength(1);
      expect(await readFile(join(config, (await rescued())[0]!), "utf8")).toContain("typed more about Alpha");
    } finally {
      await chmod(dir, 0o755);
      t.kill("SIGKILL");
    }
  });
});

it("follows the terminal's size, and leaves nothing behind when it shrinks", async () => {
  const { t, ended } = await start();
  for (const [columns, rows] of [[120, 40], [80, 24], [40, 10], [100, 30]] as const) {
    t.resize(columns, rows);
    await t.until(`${columns}×${rows}`, (screen) => screen.length === rows && screen.slice(-2).some((row) => row.includes("q quit")) && screen[1]!.trimEnd().length === columns - 1);
    await t.quiet(100);
    expect(t.screen().filter((row) => row.includes("━"))).toHaveLength(1);
    expect(t.screen().filter((row) => row.includes("q quit"))).toHaveLength(1);
  }
  await t.sendBlind("q");
  await ended();
});
