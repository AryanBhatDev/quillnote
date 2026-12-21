# Quick start

You will install quillnote, choose a folder for your notes and write the first one. It needs [Node.js](https://nodejs.org/en/download) 22.13 or newer.

## Install

```bash
npm install -g quillnote@0.2
```

With another package manager, run `pnpm add -g quillnote@0.2` or `bun add -g quillnote@0.2`.

This adds two commands, `quill` and `note`. They are the same program, and these docs use `quill`.

## Set up

Run `quill` on its own.

```bash
quill
```

The first run asks two questions. Move with the arrow keys and choose with `Enter`.

1. **Where should quill keep your notes?** Pick a [folder](storage.md#the-notes-folder), or choose **Another folder…** and type one. A folder that doesn't exist is created.
2. **How should quill store your notes?** Pick [JSON or SQLite](storage.md#json-or-sqlite). JSON is a good first choice, and you can change it later.

quill saves the answers and opens the [notes view](notes-view.md).

## Write a note

1. Press `n`.
2. Type a title and press `Enter`.
3. Type one line of body, or leave it empty, and press `Enter`.

The note appears in the list, with a preview of it alongside. The preview sits underneath in a narrow terminal.

```text
  ~/Notes                                                                                   1 note
  ────────────────────────────────────────────────────────────────────────────────────────────────
  › Buy milk                    just now │  Buy milk
                                         │  k3f9a2 · 2026-12-21 22:37
                                         │
                                         │  2 litres
  ────────────────────────────────────────────────────────────────────────────────────────────────
  n new · e edit · d delete · y copy · / search · q quit
```

Press `/` to search, `e` to open the note in your editor and `q` to quit. [Keys](keys.md) lists the rest.

## Next

- [Notes, ids and tags](notes.md) explains what you just made.
- [Quick start for scripts](quick-start-scripts.md) does the same with plain commands.
