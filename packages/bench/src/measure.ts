import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { loadavg, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { bodyMark, COMMON_WORD, generator, noteAt, RARE_WORD, rareNotes, writeCollection } from "./collection.ts";
import { type Stats, stats } from "./stats.ts";
import { fill, type Target } from "./target.ts";
import { type Pressed, type Screen, Terminal } from "./terminal.ts";
import type { Usage } from "./usage.ts";

export interface Options {
  count: number;
  /** Launches timed for startup. */
  launches: number;
  /** Key presses in each direction for list movement. */
  moves: number;
  /** Times each kind of note is opened. */
  opens: number;
  /** Characters typed in each typing scenario. */
  typed: number;
  /** Folder that keeps generated collections between runs. */
  work: string;
  columns?: number;
  rows?: number;
  /** Milliseconds to wait for an expected change before failing. */
  timeout?: number;
}

export interface Scenario {
  name: string;
  /** Key sent to expected change on screen. */
  ms: Stats;
  /** The slowest key, each at its best. Says more than the best time when the keys ask for different work. */
  slowestKey: number;
  /** Key sent to the last output that followed. */
  settled: Stats;
  cpuPerKey: number;
  instructionsPerKey?: number;
}

export interface Result {
  target: string;
  count: number;
  startup: {
    ms: Stats;
    /** The first launch on its own: the program's files may not be in the system's cache yet. */
    first: number;
    firstKey: Stats;
    cpu: Stats;
  };
  scenarios: Scenario[];
  memory: { ready: Usage; end: Usage; peakRss: number };
  /** The program's own times for the same keys, when it reports them. */
  inside?: Stats;
  /** 1, 5 and 15 minute load averages. */
  load: { before: number[]; after: number[] };
}

/** Runs every scenario against `target` in a private home folder, so no real notes or settings are touched. */
export async function measure(target: Target, options: Options): Promise<Result> {
  const { count, columns = 120, rows = 40, timeout = 60_000 } = options;
  const home = await mkdtemp(join(tmpdir(), "quill-bench-"));
  const notes = join(home, "notes");
  const before = loadavg();
  const trace = join(home, "trace.json");
  let terminal: Terminal | undefined;
  try {
    await mkdir(notes);
    await cp(await collection(options.work, count, target), join(notes, target.collection === "json" ? "notes.json" : "notes.db"));
    const { command, env, files, prepare, keys } = fill(target, { home, notes });
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(home, path)), { recursive: true });
      await writeFile(join(home, path), text);
    }
    const environment = {
      PATH: process.env.PATH ?? "",
      HOME: home,
      XDG_CONFIG_HOME: join(home, ".config"),
      XDG_DATA_HOME: join(home, ".local/share"),
      XDG_CACHE_HOME: join(home, ".cache"),
      TMPDIR: process.env.TMPDIR ?? "/tmp",
      TERM: "xterm-256color",
      COLORTERM: "truecolor",
      LANG: "en_US.UTF-8",
      TZ: "UTC",
      ...env,
    };
    if (prepare) {
      const done = Bun.spawnSync(prepare, { env: environment, cwd: home });
      if (!done.success) throw new Error(`${target.name}: prepare failed.\n${done.stderr.toString()}${done.stdout.toString()}`);
    }
    const launch = (extra: Record<string, string> = {}) =>
      new Terminal(command, { env: { ...environment, ...extra }, cwd: home, columns, rows, timeout });
    const showsNote = (index: number) => (screen: Screen) => screen.some((row) => row.includes(bodyMark(index)));
    const usable = (screen: Screen) => screen.some((row) => row.includes(noteAt(0, count).title)) && showsNote(0)(screen);

    const starts: number[] = [];
    const firstKeys: number[] = [];
    const startCpu: number[] = [];
    for (let i = 0; i < options.launches; i++) {
      terminal = launch();
      starts.push((await terminal.until("the first note", usable)) - terminal.started);
      startCpu.push(terminal.usage().cpu);
      firstKeys.push((await terminal.press("the first key after startup", keys.down, showsNote(1))).visible);
      await terminal.close(keys.quit);
      terminal = undefined;
    }

    const app = (terminal = launch({ QUILL_BENCH_TRACE: trace }));
    await app.until("the first note", usable);
    await app.quiet(500);
    const ready = app.usage();

    // Gaps between keys vary, so they never line up with a program's frame timer.
    const random = generator(33);
    const pause = () => Bun.sleep(10 + random() * 30);
    const scenarios: Scenario[] = [];
    const run = async (name: string, presses: (press: (...args: Parameters<Terminal["press"]>) => Promise<void>) => Promise<void>) => {
      const pressed: Pressed[] = [];
      const best = new Map<string, number>();
      let cpu = 0;
      let instructions = 0;
      await presses(async (what, sent, done) => {
        await pause();
        const start = app.usage();
        const press = await app.press(`${name}: ${what}`, sent, done);
        const end = app.usage();
        pressed.push(press);
        best.set(what, Math.min(press.visible, best.get(what) ?? Infinity));
        cpu += end.cpu - start.cpu;
        instructions += (end.instructions ?? 0) - (start.instructions ?? 0);
      });
      scenarios.push({
        name,
        ms: stats(pressed.map((p) => p.visible)),
        slowestKey: Math.max(...best.values()),
        settled: stats(pressed.map((p) => p.settled)),
        cpuPerKey: cpu / pressed.length,
        ...(instructions ? { instructionsPerKey: instructions / pressed.length } : {}),
      });
    };

    await run("move", async (press) => {
      for (let i = 1; i <= options.moves; i++) await press(`note ${i}`, keys.down, showsNote(i));
      for (let i = options.moves - 1; i >= 0; i--) await press(`note ${i}`, keys.up, showsNote(i));
    });
    const toFirst = () => app.send("the first note", keys.first, showsNote(0));
    const toLast = () => app.send("the last note", keys.last, showsNote(count - 1));
    await run("jump to a 100 KB note", async (press) => {
      for (let i = 0; i < options.opens; i++) {
        await press("the last note", keys.last, showsNote(count - 1));
        await toFirst();
      }
    });

    const { edit, typing } = keys;
    const shows = (text: string) => (screen: Screen) => screen.some((row) => row.includes(text));
    const hides = (text: string) => (screen: Screen) => !shows(text)(screen);
    if (edit) {
      const close = () => app.send("the editor to close", edit.close, hides(edit.shows));
      const opened = (index: number) => (screen: Screen) => shows(edit.shows)(screen) && showsNote(index)(screen);
      await run("open to edit", async (press) => {
        for (let i = 1; i <= options.opens; i++) {
          await app.send(`note ${i}`, keys.down, showsNote(i));
          await press(`note ${i}`, edit.open, opened(i));
          await close();
        }
      });
      await run("open a 100 KB note to edit", async (press) => {
        await toLast();
        for (let i = 0; i < options.opens; i++) {
          await press("the last note", edit.open, opened(count - 1));
          await close();
        }
      });
      for (const [name, go] of [["type", toFirst], ["type in a 100 KB note", toLast]] as const) {
        await go();
        await app.send("the editor", edit.open, shows(edit.shows));
        if (typing.start) await app.sendBlind(typing.start);
        await typeInto(name, () => app.sendBlind(typing.nextLine ?? ""));
        await close();
      }
    } else if (typing.open !== undefined && typing.shows !== undefined && typing.close !== undefined) {
      const { open, close, shows: field } = typing;
      const reopen = async () => {
        await app.send("the text field to close", close, hides(field));
        await app.send("the text field", open, shows(field));
      };
      await toFirst();
      await app.send("the text field", open, shows(field));
      await typeInto("type", reopen);
      await app.send("the text field to close", close, hides(field));
    }
    await toFirst();

    async function typeInto(name: string, nextLine: () => Promise<void>) {
      await run(name, async (press) => {
        const typist = generator(2_026);
        let line = "";
        for (let i = 0; i < options.typed; i++) {
          if (line.length === 24) {
            line = "";
            await nextLine();
          }
          const key = "abcdefghijklmnopqrstuvwxyz"[Math.floor(typist() * 26)]!;
          line += key;
          const typed = line;
          const before = occurrences(app.screen(), typed);
          await press(`"${typed}"`, key, (screen) => occurrences(screen, typed) > before);
        }
      });
    }

    // Every key searches again, so each is timed: from one letter that matches nearly everything to one rare word.
    const far = noteAt(Math.floor(count * 0.7), count).title;
    const queries = [
      { query: RARE_WORD, finds: noteAt(rareNotes(count)[0]!, count).title },
      { query: far.slice(-5), finds: far },
      { query: `${COMMON_WORD} and` },
    ];
    const { open: openSearch, close: closeSearch, shows: searching, prompt } = keys.search;
    await run("search", async (press) => {
      // Repeated for a better worst time, unless one round already takes this long, as it does with 0.2.
      const enough = Date.now() + 5_000;
      for (let i = 0; i < queries.length * 5 && (i < queries.length || Date.now() < enough); i++) {
        const { query, finds } = queries[i % queries.length]!;
        await app.send("the search box", openSearch, shows(searching));
        for (let end = 1; end <= query.length; end++) {
          const typed = prompt + query.slice(0, end);
          await press(`"${typed}"`, query[end - 1]!, (screen) => {
            const field = screen.findIndex((row) => row.includes(typed.trimEnd()));
            if (field < 0) return false;
            return end < query.length || !finds || screen.some((row, i) => i !== field && row.includes(finds));
          });
        }
        await app.send("the search to close", closeSearch, hides(searching));
        await toFirst();
      }
    });

    await app.quiet(500);
    const end = app.usage();
    // On Linux the total for an ended process also counts the harness it was started from, so ask before it quits.
    const closed = await app.close(keys.quit);
    const peakRss = end.peakRss ?? closed;
    terminal = undefined;
    const inside = await readFile(trace, "utf8").then(
      (text) => stats((JSON.parse(text) as { keys: number[] }).keys),
      () => undefined,
    );
    return {
      target: target.name,
      count,
      startup: { ms: stats(starts), first: starts[0]!, firstKey: stats(firstKeys), cpu: stats(startCpu) },
      scenarios,
      memory: { ready, end, peakRss },
      ...(inside ? { inside } : {}),
      load: { before, after: loadavg() },
    };
  } finally {
    await terminal?.close(target.keys.quit);
    await rm(home, { recursive: true, force: true });
  }
}

function occurrences(screen: Screen, text: string): number {
  return screen.reduce((sum, row) => sum + row.split(text).length - 1, 0);
}

/** The collection's file, generated the first time it's needed. */
async function collection(work: string, count: number, target: Target): Promise<string> {
  const dir = join(work, "collections", String(count));
  const path = join(dir, target.collection === "json" ? "notes.json" : "notes.db");
  if (await Bun.file(path).exists()) return path;
  return writeCollection(dir, count, target.collection);
}

/** The same key timing for `cat`, which does no work: the least any program could show here. */
export async function floor(keys = 200): Promise<Stats> {
  const terminal = new Terminal(["/bin/sh", "-c", "stty raw -echo; printf ready; exec cat"], {
    env: { PATH: process.env.PATH ?? "", TERM: "xterm-256color" },
    cwd: tmpdir(),
    columns: 120,
    rows: 40,
    timeout: 5_000,
  });
  const random = generator(33);
  const times: number[] = [];
  await terminal.until("cat", (screen) => screen[0] === "ready");
  for (let i = 0; i < keys; i++) {
    await Bun.sleep(10 + random() * 30);
    times.push((await terminal.press("cat", `\r${i} `, (screen) => screen[0]!.startsWith(`${i} `))).visible);
  }
  await terminal.close("");
  return stats(times);
}
