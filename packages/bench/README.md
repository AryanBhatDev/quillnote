# Quillnote benchmark

Generates fixed note collections and measures a Quillnote program in a real pseudo-terminal: keypresses, search,
opening a note, startup, memory and program size. The program is an argument, described by a small JSON file in
`targets/`, so 0.2 and 1.0 builds are measured by the same code.

## Running it

It uses the Bun version pinned in this package (1.5.0), not the one on your PATH. From the repository root:

```sh
pnpm install
npm install --prefix packages/bench/.programs/quill-0.2 quillnote@0.2.0   # the baseline, as users get it

cd packages/bench
pnpm bench --target targets/quill-0.2-sqlite.json                 # 500, 5,000 and 10,000 notes
pnpm bench --target targets/quill-0.2-sqlite.json --count 500 --quick   # checks that it runs
pnpm generate --count 5000 --out /tmp/notes --format sqlite       # only the notes
./docker.sh arm64 musl results-linux --target <file>              # a Linux program, in a container
```

Results go to `results/report.md` and `results/results.json`. Each run uses its own home folder and never reads your
notes or settings. The load average is saved with every run.

A run refuses to start when the 1-minute load is over the number of fast cores less one (3 on an M4, which has 4), and
`--busy-ok` overrides that. The program and the harness take turns and need about one core. Above that load they can
be moved to a slow core or made to wait, which has made the same program over four times slower here. The report is
marked provisional if the check was overridden or the machine got busy later.

A full run takes about a minute per fast program: 20 launches, 200 list moves, 300 typed keys and up to 105 search
keys with 10,000 notes, and a third of that with fewer notes, because the limits apply to 10,000. Quillnote 0.2 takes
several minutes, since each search key can take seconds. A worst time from a few hundred keys can miss something that
happens once in a thousand.

To measure another program, copy a file from `targets/`. `src/target.ts` explains each field.

The notes are the same on every machine and in every version (a test pins their hash). Most have 0.3-4 KB of text,
every 50th about 20 KB, and the last 100 KB; 10,000 of them hold about 20 MB.

## What each number includes

Every time is taken from outside the program, on one monotonic clock.

| Metric | Starts | Ends |
|---|---|---|
| Work per keypress | just before the key's bytes are written to the terminal | the read that delivers the last byte needed for the expected change to be on screen |
| Search | the same, for each key typed into the search box, which searches again | the read after which the screen shows the full query and, on the last key, the expected note |
| Opening a note | the key that opens it | the note's own text is on screen |
| Startup to usable | just before the process is spawned | the first note is on screen, in the list and in the preview. The next key is then sent at once, and its time is reported as "first key" |
| Memory | - | resident memory (RSS) after startup, at the end of the session, and the highest point, which is what the limit applies to. macOS also reports its physical footprint |
| Program size | - | bytes of the files a user installs, and those bytes after `gzip -9` |

"On screen" means a terminal emulator that has been fed the program's output shows it. A frame is never assumed to be
right because bytes arrived.

Two more numbers explain the first one:

- **Floor**: the same measurement for `cat` in raw mode, which does no work. It is the cost of the pseudo-terminal,
  the scheduler and the harness, and is included in every time above. It is reported, never subtracted.
- **CPU per key**: processor time used by all of the program's threads during a scenario, divided by its keys. It is
  steadier than elapsed time on a busy machine, but still not immune to it.

A program can also report its own view: if it writes `{"keys":[ms, ...]}` to the file named by `QUILL_BENCH_TRACE`
when it exits, those times are reported as "inside".

## Expected cost, written before anything was measured

For 10,000 notes (about 22 MB of text), a 120x40 terminal and an Apple M4.

| Operation | What has to happen | Estimate |
|---|---|---|
| Move in the list | parse key 5 us; read one 2 KB note by primary key 20 us; set about 40 rows 40 us; wrap 2 KB 20 us; layout 50 us; diff 4,800 cells 50 us; write 2-5 KB 20 us | 0.2-0.3 ms with Core; 0.5-1 ms with React, which also reconciles about 80 elements |
| Type a character | insert in a rope or gap buffer 5 us; re-wrap one line; layout, diff and write as above, with a smaller write | 0.1-0.2 ms; the same with React if the editor owns its text |
| Type in a 100 KB note | the same, if only the changed line is wrapped again. Up to 1 ms if the whole note is | 0.2-1 ms |
| Search, rare word | FTS5 looks up a term in a B-tree and reads a few rows | 0.1-0.3 ms plus a frame |
| Search, one letter or a very common word | ranking has to score every match: 10,000 rows at 1-2 us each | 10-20 ms, over the limit unless ranking is capped |
| Open a typical note | one row by primary key, set the text, one frame | 0.3-0.5 ms |
| Open a 100 KB note | 25 overflow pages 50 us; copy to the native buffer and wrap 0.5-1 ms | 1-2 ms |
| Startup | exec and map a 70 MB program 10-15 ms; load 1.5 MB of JavaScript 5-20 ms; extract and link a 7 MB native library 5-10 ms; open the database and read titles 2-6 ms; first frame 5 ms | 30-55 ms |
| Memory | runtime 30-40 MB; native library and cells 10 MB; JavaScript 20 MB; 10,000 titles 2 MB; SQLite cache 2-8 MB | 70-90 MB |
| Program size | the Bun runtime 60 MB; the native library 7 MB; JavaScript 2 MB | about 70 MB, 25 MB compressed |

Quillnote 0.2 loads every body before its first frame and scores every note per query, so the estimate for 10,000
notes is 250-400 ms to start, 5-10 ms per key, 300-800 ms per search key and over 200 MB.
