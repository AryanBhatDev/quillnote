import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Screen, Terminal } from "@quillnote/bench/terminal";

/**
 * What 0.2 did, checked on a real program: arguments and pipes, and keys in a
 * pseudo-terminal. The same list runs on the freshly compiled program (`pnpm
 * test`), on installed ones, and in Linux containers, so it uses no test runner.
 */
export interface Check {
  name: string;
  run(quill: Quill): Promise<void>;
}

interface Ran {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
}

const KEY = { enter: "\r", esc: "\x1b", down: "\x1b[B", ctrlC: "\x03" };
const has = (text: string) => (screen: Screen) => screen.some((row) => row.includes(text));

/** Waits for something to be on screen. `until` alone only looks when more output arrives, and it may all be there. */
async function see(terminal: Terminal, what: string, done: (screen: Screen) => boolean): Promise<void> {
  if (!done(terminal.screen())) await terminal.until(what, done);
}

/** One program with a private home folder. Nothing it does reaches the user's notes, settings or clipboard. */
class Quill {
  readonly #terminals: Terminal[] = [];
  readonly env: Record<string, string>;

  constructor(
    readonly program: string,
    readonly home: string,
  ) {
    this.env = {
      // Stand-ins for the clipboard tools come first.
      PATH: `${join(home, "bin")}:${process.env.PATH ?? ""}`,
      HOME: home,
      XDG_CONFIG_HOME: join(home, ".config"),
      TMPDIR: process.env.TMPDIR ?? "/tmp",
      TERM: "xterm-256color",
      LANG: "en_US.UTF-8",
      TZ: "UTC",
      DISPLAY: ":0",
    };
  }

  /** Runs a command with `stdin` piped in. Fails on an exit code other than `code`. */
  async run(args: string[], { stdin = "", env = {}, code = 0, cwd = this.home }: { stdin?: string; env?: Record<string, string>; code?: number; cwd?: string } = {}): Promise<Ran> {
    const child = spawn(this.program, args, { cwd, env: { ...this.env, ...env }, stdio: "pipe" });
    const result: Ran = { code: null, signal: null, stdout: "", stderr: "" };
    child.stdout.on("data", (chunk) => (result.stdout += chunk));
    child.stderr.on("data", (chunk) => (result.stderr += chunk));
    child.stdin.on("error", () => {});
    child.stdin.end(stdin);
    await new Promise<void>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", (exit, signal) => {
        Object.assign(result, { code: exit, signal });
        resolve();
      });
    });
    assert.equal(result.code, code, `quill ${args.join(" ")} exited with ${result.code ?? result.signal}\n${result.stdout}${result.stderr}`);
    return result;
  }

  async json(args: string[]): Promise<any> {
    return JSON.parse((await this.run([...args, "--json"])).stdout);
  }

  /** Opens the program in a pseudo-terminal. */
  open(args: string[] = [], { env = {}, cwd = this.home, columns = 100, rows = 30 }: { env?: Record<string, string>; cwd?: string; columns?: number; rows?: number } = {}): Terminal {
    const terminal = new Terminal([this.program, ...args], { env: { ...this.env, ...env }, cwd, columns, rows, timeout: 30_000 });
    this.#terminals.push(terminal);
    return terminal;
  }

  async script(name: string, text: string): Promise<string> {
    const path = join(this.home, "bin", name);
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, `#!/bin/sh\n${text}\n`);
    await chmod(path, 0o755);
    return path;
  }

  setUp(): Promise<Ran> {
    return this.run(["config", "--dir", join(this.home, "Notes")]);
  }

  async close(): Promise<void> {
    await Promise.all(this.#terminals.map((t) => t.close("")));
  }
}

const version = (process.env.QUILL_VERSION ?? "").trim();

export const checks: Check[] = [
  {
    name: "prints its version and help",
    async run(quill) {
      const { stdout } = await quill.run(["--version"]);
      assert.match(stdout, /^ {2}\d+\.\d+\.\d+\S*\n$/);
      if (version) assert.equal(stdout.trim(), version);
      assert.match((await quill.run(["--help"])).stdout, /quill: notes in your terminal/);
      assert.match((await quill.run(["new", "--help"])).stdout, /quill new/);
    },
  },
  {
    name: "saves, lists, finds, shows and deletes notes",
    async run(quill) {
      await quill.setUp();
      const quiet = async (...run: Parameters<Quill["run"]>) => {
        const result = await quill.run(...run);
        assert.equal(result.stderr, "");
        return result;
      };
      await quiet(["new", "Buy milk", "-t", "home,Errands"]);
      await quiet(["new", "Build log"], { stdin: "line one\nzwei – 二 🎉\n" });
      await quiet(["new"], { stdin: "First line\nthen the rest\n" });

      const notes = await quill.json(["list"]);
      assert.deepEqual(notes.map((n: { title: string }) => n.title).sort(), ["Build log", "Buy milk", "First line"]);
      assert.deepEqual(Object.keys(notes[0]).sort(), ["archivedAt", "body", "createdAt", "favorite", "id", "notebook", "pinned", "tags", "title", "updatedAt"]);
      assert.deepEqual((await quill.json(["list", "--tag", "home"]))[0].tags, ["home", "errands"]);
      const [log] = await quill.json(["find", "二"]);
      assert.equal(log.body, "line one\nzwei – 二 🎉");
      assert.match((await quiet(["show", log.id.slice(0, 5)])).stdout, /zwei – 二 🎉/);
      await quiet(["rm", log.id, "--yes"]);
      assert.equal((await quill.json(["list"])).length, 2);
    },
  },
  {
    name: "keeps every note when four programs save at once, starting with no database",
    async run(quill) {
      await quill.setUp();
      const titles = Array.from({ length: 4 }, (_, i) => `Writer ${i}`);
      await Promise.all(titles.map(async (title) => {
        for (let n = 0; n < 5; n++) await quill.run(["new", `${title} note ${n}`], { stdin: "text ".repeat(5_000) });
      }));
      const notes = await quill.json(["list"]);
      assert.equal(new Set(notes.map((n: { title: string }) => n.title)).size, 20);
      assert.ok(notes.every((n: { body: string }) => n.body.length === 24_999));
    },
  },
  {
    name: "leaves a database that opens, with every saved note, when it's killed while saving",
    async run(quill) {
      await quill.setUp();
      const saved: string[] = [];
      for (let round = 0; round < 12; round++) {
        const child = spawn(quill.program, ["new", `Round ${round}`], { env: quill.env, stdio: ["pipe", "pipe", "ignore"] });
        let out = "";
        child.stdout.on("data", (chunk) => (out += chunk));
        child.stdin.on("error", () => {});
        child.stdin.end("text ".repeat(200_000));
        const ended = new Promise((resolve) => child.on("close", resolve));
        // From before it has opened the database to after it has saved.
        await new Promise((resolve) => setTimeout(resolve, round * 25));
        child.kill("SIGKILL");
        await ended;
        const id = /Saved (\w{6})/.exec(out)?.[1];
        if (id) saved.push(id);
      }
      const notes = await quill.json(["list"]);
      const ids = notes.map((n: { id: string }) => n.id);
      for (const id of saved) assert.ok(ids.includes(id), `${id} was saved, then lost`);
      assert.ok(notes.every((n: { body: string }) => n.body.length === 999_999));
      await quill.run(["new", "Still works"]);
    },
  },
  {
    name: "says there's no JSON format any more, and what to do instead",
    async run(quill) {
      await quill.setUp();
      for (const args of [["migrate", "--to", "json"], ["config", "--format", "json"]]) {
        assert.match((await quill.run(args, { code: 1 })).stderr, /^ {2}✗ Notes are always kept in SQLite now, not JSON\.\n {4}\S.*\n$/);
      }
    },
  },
  {
    name: "gives scripts two-line errors and stable exit codes, and never asks",
    async run(quill) {
      assert.match((await quill.run(["list"], { code: 1 })).stderr, /^ {2}✗ No notes folder is set up yet\.\n {4}\S.*\n$/);
      await quill.setUp();
      await quill.run(["show", "zzzzzz"], { code: 1 });
      await quill.run(["nwe"], { code: 2 });
      await quill.run(["new", "Stays"]);
      const [note] = await quill.json(["list"]);
      await quill.run(["rm", note.id], { code: 2 });
      await quill.run(["new", "In another folder"], { env: { NOTE_DIR: "elsewhere" } });
      assert.ok((await readdir(join(quill.home, "elsewhere"))).includes("notes.db"));
    },
  },
  {
    name: "stops quietly when the reader has enough (quill list | head -1)",
    async run(quill) {
      const child = spawn(quill.program, ["--help"], { env: quill.env, stdio: ["ignore", "pipe", "pipe"] });
      child.stdout.destroy();
      let stderr = "";
      child.stderr.on("data", (chunk) => (stderr += chunk));
      const code = await new Promise((resolve) => child.on("close", resolve));
      assert.deepEqual({ code, stderr }, { code: 0, stderr: "" });
    },
  },
  {
    name: "ignores the settings of the project it runs in, and DEV=true",
    async run(quill) {
      await quill.setUp();
      const project = join(quill.home, "project");
      await mkdir(project);
      await writeFile(join(project, ".env"), "NOTE_DIR=/nonexistent/env\n");
      await writeFile(join(project, "bunfig.toml"), 'preload = ["./gone.ts"]\n');
      const { stderr } = await quill.run(["new", "Here"], { cwd: project, env: { DEV: "true" } });
      assert.equal(stderr, "");
      assert.equal((await quill.json(["list"])).length, 1);

      const t = quill.open([], { cwd: project, env: { DEV: "true" } });
      await see(t, "the note", has("Here"));
      await t.quiet(300);
      assert.ok(!t.screen().some((row) => /devtools/i.test(row)), t.screen().join("\n"));
      await t.sendBlind("q");
      assert.equal(await t.exit(), 0);
      assert.ok(!t.screen().some((row) => /devtools/i.test(row)), t.screen().join("\n"));
    },
  },
  {
    name: "sets up on first run, in a terminal",
    async run(quill) {
      const t = quill.open(["new", "Buy milk"]);
      await see(t, "the folder question", has("Where should quill keep your notes?"));
      await t.sendBlind(KEY.enter);
      await see(t, "the saved note", has("✓ Saved"));
      assert.equal(await t.exit(), 0);
      assert.deepEqual(JSON.parse(await readFile(join(quill.home, ".config/note/config.json"), "utf8")), { dir: join(quill.home, "Notes"), format: "sqlite" });
    },
  },
  {
    name: "Ctrl+C cancels setup with exit code 130 and saves nothing",
    async run(quill) {
      const t = quill.open(["list"]);
      await see(t, "the folder question", has("Where should quill keep your notes?"));
      await t.sendBlind(KEY.ctrlC);
      assert.equal(await t.exit(), 130);
      await assert.rejects(readdir(join(quill.home, ".config/note")));
    },
  },
  {
    name: "the notes view moves, searches, writes, copies and deletes",
    async run(quill) {
      const copied = join(quill.home, "copied");
      for (const tool of ["pbcopy", "xclip", "wl-copy"]) await quill.script(tool, `cat > '${copied}'`);
      await quill.setUp();
      for (const title of ["Alpha", "Beta", "Gamma"]) await quill.run(["new", title], { stdin: `about ${title}` });

      const t = quill.open();
      await see(t, "the newest note", has("about Gamma"));
      await t.send("the next note", "j", has("about Beta"));
      await t.send("the note after it", KEY.down, has("about Alpha"));
      await t.send("a copy", "y", has("Copied"));
      assert.equal(await readFile(copied, "utf8"), "about Alpha");

      await t.send("the search box", "/", has("enter done"));
      for (const key of "gam") await t.sendBlind(key);
      await see(t, "the match", has("about Gamma"));
      await t.send("the filter", KEY.enter, has("esc clear"));
      await t.send("every note", KEY.esc, has("Beta"));

      await t.send("a new note", "n", has("Title"));
      for (const key of "Delta") await t.sendBlind(key);
      await t.sendBlind(KEY.enter);
      await t.sendBlind("d1");
      await t.sendBlind(KEY.enter);
      await see(t, "the saved note", has("1/4"));
      await t.send("the question", "d", has("Delete"));
      await t.sendBlind("y");
      await see(t, "the deletion", has("1/3"));
      await t.sendBlind("q");
      assert.equal(await t.exit(), 0);
      assert.equal(t.fullScreen(), false);
      assert.deepEqual((await quill.json(["list"])).map((n: { title: string }) => n.title), ["Gamma", "Beta", "Alpha"]);
    },
  },
  {
    name: "a key pressed before the notes view is up still counts",
    async run(quill) {
      await quill.setUp();
      for (const title of ["Alpha", "Beta"]) await quill.run(["new", title], { stdin: `about ${title}` });
      const t = quill.open();
      await t.sendBlind("j", 1);
      await see(t, "the second note", has("about Alpha"));
      await t.sendBlind("q");
      assert.equal(await t.exit(), 0);
    },
  },
  {
    name: "the notes view follows the terminal's size",
    async run(quill) {
      await quill.setUp();
      await quill.run(["new", "Resized"], { stdin: "still here" });
      const t = quill.open([], { columns: 120, rows: 40 });
      await see(t, "the note", has("still here"));
      t.resize(80, 24);
      await see(t, "the footer at the new bottom", (screen) => has("still here")(screen) && screen.slice(-2).some((row) => row.includes("q quit")));
      await t.sendBlind("q");
      assert.equal(await t.exit(), 0);
    },
  },
  ...["edit", "view"].map(
    (from): Check => ({
      name: `an editor gets every key, and its changes are saved (${from === "edit" ? "quill edit" : "E in the notes view"})`,
      async run(quill) {
        await quill.setUp();
        await quill.run(["new", "Draft"], { stdin: "old text" });
        const [note] = await quill.json(["list"]);
        // Reads the keyboard one key at a time, as vi does. A key that went to quill instead would be missing.
        const editor = await quill.script(
          "typed-editor",
          `stty raw -echo\nprintf 'READY\\r\\n'\ntyped=$(dd bs=1 count=20 2>/dev/null)\nstty sane\nprintf -- '---\\ntitle: Edited\\ntags: done\\n---\\n\\n%s\\n' "$typed" > "$2"`,
        );
        const t = quill.open(from === "edit" ? ["edit", note.id] : [], { env: { EDITOR: `${editor} --wait` } });
        if (from === "view") {
          await see(t, "the note", has("old text"));
          await t.sendBlind("E");
        }
        await see(t, "the editor", has("READY"));
        const typed = "jqdn/e abcdefghij123";
        for (const key of typed) await t.sendBlind(key, 5);
        await see(t, "the outcome", has("Saved"));
        if (from === "view") {
          await see(t, "the new text", has(typed));
          await t.sendBlind("q");
        }
        assert.equal(await t.exit(), 0);
        const saved = await quill.json(["show", note.id]);
        assert.deepEqual([saved.title, saved.body, saved.tags, saved.createdAt], ["Edited", typed, ["done"], note.createdAt]);
      },
    }),
  ),
  {
    name: "what's typed in the editor is on disk after quitting",
    async run(quill) {
      await quill.setUp();
      await quill.run(["new", "Draft"], { stdin: "old text" });
      const t = quill.open();
      await see(t, "the note", has("old text"));
      await t.send("the editor", "e", has("esc done"));
      for (const key of "jq 日本 ") await t.sendBlind(key, 5);
      await see(t, "the save", has("Note · saved"));
      // Not saved yet when Ctrl+C comes.
      await t.sendBlind("last ", 0);
      await t.sendBlind(KEY.ctrlC);
      assert.equal(await t.exit(), 0);
      assert.equal((await quill.json(["list"]))[0].body, "jq 日本 last old text");
    },
  },
  {
    name: "closing the terminal while typing loses nothing",
    async run(quill) {
      await quill.setUp();
      await quill.run(["new", "Draft"], { stdin: "old text" });
      const t = quill.open();
      await see(t, "the note", has("old text"));
      await t.send("the editor", "e", has("esc done"));
      // On screen, so quill has read the keys, but too soon for a save.
      await t.send("the text", "typed ", has("typed old text"));
      await t.hangUp();
      assert.equal((await quill.json(["list"]))[0].body, "typed old text");
    },
  },
  {
    name: "killing it while typing loses at most the last moment",
    async run(quill) {
      await quill.setUp();
      await quill.run(["new", "Draft"]);
      const t = quill.open();
      await see(t, "the note", has("Draft"));
      await t.send("the editor", "e", has("esc done"));
      const typed: { text: string; at: number }[] = [];
      let text = "";
      // Never a pause long enough to save in.
      for (const start = Date.now(); Date.now() - start < 6_000; ) {
        text += "abcdefghij"[text.length % 10];
        await t.sendBlind(text.at(-1)!, 20);
        typed.push({ text, at: Date.now() });
      }
      const killed = Date.now();
      t.kill("SIGKILL");
      await t.exit();
      const { body } = (await quill.json(["list"]))[0];
      assert.ok(text.startsWith(body), `not a beginning of what was typed: ${body}`);
      const lost = killed - (typed.find((key) => key.text.length > body.length)?.at ?? killed);
      if (process.env.QUILL_SHOW) console.log(`lost ${lost} ms, ${text.length - body.length} of ${text.length} keys`);
      // 1.5 s, plus the save itself and a busy machine.
      assert.ok(lost < 3_500, `lost the last ${lost} ms`);
    },
  },
  {
    name: "signals reach the program itself",
    async run(quill) {
      await quill.setUp();
      await quill.run(["new", "Open"], { stdin: "on screen" });
      const t = quill.open();
      await see(t, "the note", has("on screen"));
      t.kill("SIGTERM");
      const code = await t.exit();
      assert.ok(code !== 0, `exited with ${code}`);
    },
  },
];

/** Runs one check in a new home folder, removed afterwards. */
export async function runCheck(check: Check, program: string): Promise<void> {
  const quill = new Quill(program, await mkdtemp(join(tmpdir(), "quill-check-")));
  try {
    await check.run(quill);
  } finally {
    await quill.close();
    await rm(quill.home, { recursive: true, force: true });
  }
}
