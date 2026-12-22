# quillnote

Take notes from your terminal. Your notes live in a folder you choose, in a single file: `notes.json` or `notes.db` (SQLite). Nothing leaves your machine.

## Install

Works on macOS 13 or newer and on Linux, on ARM and Intel/AMD processors. On Alpine Linux, install `libstdc++` first (`apk add libstdc++`).

**Windows:** set up [WSL](https://learn.microsoft.com/windows/wsl/install) and run one of these inside it. quill doesn't run on Windows itself: npm refuses to install it there, bun skips it, and pnpm installs it but it can't start.

```bash
npm install -g quillnote
# or
pnpm add -g quillnote
# or
bun add -g quillnote
```

This installs two commands, `quill` and `note`. They're the same program.

## First run

Run `quill`. The first time, it asks two questions and then remembers your answers:

1. **Where to keep notes.** Pick `~/Notes`, `~/Documents/notes` or the current folder, or type a path (folders autocomplete as you type). quill creates the folder if it doesn't exist.
2. **How to store them.** JSON (the default) is one readable file. SQLite is one `notes.db` file, which suits a large notebook.

To change either one later, run `quill config`.

## The notes view

Run `quill` with no arguments in a terminal to open the full-screen notes view, with your notes in a list and the selected one in a preview.

| Key | Does |
| --- | --- |
| `↑` `↓` or `j` `k` | Move through notes |
| `PgUp` `PgDn`, `g` `G` | Move a page, jump to the first or last note |
| `J` `K` or `Shift+↓` `Shift+↑` | Scroll a long note in the preview |
| `y` | Copy the selected note's text to the clipboard |
| `/` | Search: type to filter by approximate match, `Enter` to keep the filter, `Esc` to clear it |
| `n` | Write a short note: a title, then one line of body |
| `e` | Open the selected note in your editor |
| `d` | Delete the selected note (asks first) |
| `q` or `Ctrl+C` | Quit |

## Commands

The commands below also work in scripts and pipes.

```bash
quill new "Buy milk"                  # save a one-line note
quill new "Call mum" -t family,phone  # with tags
make 2>&1 | quill new "Build log"     # piped text becomes the body
pbpaste | quill new                   # its first line becomes the title

quill list                            # most recently edited first
quill list --tag work                 # only notes tagged work
quill find milk                       # notes with "milk" in the title, body or tags
quill show k3f9a2                     # print a whole note
quill edit k3f                        # open it in your editor
quill rm k3f9a2                       # delete, after asking
quill rm k3f9a2 --yes                 # delete without asking

quill config                          # where notes live, and in what format
quill config --dir ~/Notes            # keep notes somewhere else
quill migrate --to sqlite             # move your notes into notes.db
```

Every note has a short id like `k3f9a2`. Any prefix that matches only one note works, such as `k3f`. If a prefix matches more than one note, quill lists the matches and changes nothing.

`quill edit` opens `$VISUAL`, then `$EDITOR`, and falls back to `vi`. The note opens as Markdown with its title and tags at the top. quill saves it only if you change something.

Run `quill --help` or `quill <command> --help` to see every option.

## Storage

| Format | File | Notes |
| --- | --- | --- |
| JSON | `notes.json` | Plain text, easy to read, back up or keep in git |
| SQLite | `notes.db` | One database file |

`quill migrate --to json|sqlite` converts your notes from one format to the other. The old file is renamed to `.bak` and kept.

Your settings are saved in `$XDG_CONFIG_HOME/note/config.json` (by default `~/.config/note/config.json`).

## For scripts

- **`--json`**: `list`, `find`, `show` and `config` print JSON. Notes have the keys `id`, `title`, `body`, `tags`, `createdAt` and `updatedAt`.

  ```bash
  quill list --json | jq '.[].title'
  ```

- **`NOTE_DIR`**: uses another folder for one run, for example a notebook per project.

  ```bash
  NOTE_DIR=./notes quill new "Decided on SQLite"
  ```

- **`NO_COLOR`**: set it to any value for output without colour. Output is plain whenever stdout isn't a terminal.
- **No questions in scripts.** Without a terminal, quill never asks anything. If no folder is set up, it says to run `quill config --dir <folder>` or set `NOTE_DIR`, and `rm` needs `--yes`.
- **Piped input.** When stdin isn't a terminal, `quill new` reads the note's body from it. If your script leaves stdin open with nothing to send, add `< /dev/null`.
- **Exit codes**: `0` success, `1` error (for example, a note that doesn't exist), `2` wrong usage, `130` cancelled with `Ctrl+C`.

Errors take two lines: what went wrong, then how to fix it.

## License

MIT
