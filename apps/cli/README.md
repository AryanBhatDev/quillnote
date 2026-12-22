# quillnote

Take notes from your terminal. Your notes live in a folder you choose, in a single file, `notes.db`. Nothing leaves your machine.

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

Run `quill`. The first time, it asks where to keep your notes and remembers the answer. Pick `~/Notes`, `~/Documents/notes` or the current folder, or type a path (folders autocomplete as you type). quill creates the folder if it doesn't exist.
To change it later, run `quill config --dir <folder>`.

## The notes view

Run `quill` with no arguments in a terminal to open your notebooks, your notes and the selected note side by side. In a terminal narrower than 76 columns, you see one of them at a time. The heavy line marks where your keys go, and the bottom lines show the keys that work there.

While the new view is being finished, `quill --classic` opens the older one.

| Key | Does |
| --- | --- |
| `Tab`, `←` `→` or `h` `l` | Go to another pane |
| `↑` `↓` or `j` `k` | Move through notebooks or notes, or scroll the note |
| `PgUp` `PgDn`, `g` `G` | Move a page, jump to the first or last note |
| `J` `K` or `Shift+↓` `Shift+↑` | Scroll a long note from any pane |
| `y` | Copy the selected note's text to the clipboard |
| `/` | Search titles, text and tags as you type, with typos allowed in titles. `Enter` to keep the matches, `Esc` to clear it |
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
quill find --ranked oat grcries      # the best matches, in any order and with typos in titles
quill show k3f9a2                     # print a whole note
quill edit k3f                        # open it in your editor
quill rm k3f9a2                       # delete, after asking
quill rm k3f9a2 --yes                 # delete without asking

quill config                          # where notes live
quill config --dir ~/Notes            # keep notes somewhere else
```

Every note has a short id like `k3f9a2`. Any prefix that matches only one note works, such as `k3f`. If a prefix matches more than one note, quill lists the matches and changes nothing.

`quill edit` opens `$VISUAL`, then `$EDITOR`, and falls back to `vi`. The note opens as Markdown with its title and tags at the top. quill saves it only if you change something.

Run `quill --help` or `quill <command> --help` to see every option.

## Storage

Your notes are in one SQLite database, `notes.db`, in your notes folder. While quill runs, and sometimes after, there are `notes.db-wal` and `notes.db-shm` files beside it. They belong to the database, so keep the three together.

For a copy as JSON, run `quill list --json > my-notes.json`.

Your settings are saved in `$XDG_CONFIG_HOME/note/config.json` (by default `~/.config/note/config.json`).

## Upgrading from 0.2

The first time you run quill in a terminal, it asks before it moves your 0.2 notes, from `notes.json` or the old `notes.db`, into the new database. Every id, title, text, tag and time is checked against the old file first. If you say no, nothing changes.

Scripts are never asked. Until the notes are moved, commands without a terminal fail with exit code `1`. To move them without a question, run `quill migrate --to sqlite`.

Your old file is kept as `notes.0.2-backup.json` or `notes.0.2-backup.db` in the same folder.

To go back to 0.2, close quill everywhere first. For example, with notes in `~/Notes`:

```bash
npm install -g quillnote@0.2
cd ~/Notes
# Only there after a crash, but then it has your newest notes.
test -e notes.new.db || mv -n notes.db-wal notes.new.db-wal 2>/dev/null
mv -n notes.db notes.new.db

# If your 0.2 notes were in notes.json:
cp -n notes.0.2-backup.json notes.json
quill config --format json

# If they were in notes.db:
cp -n notes.0.2-backup.db notes.db
```

If there are several backups, use the one quill named when it last moved your notes. 0.2 won't show notes you wrote in the new version. They're in `notes.new.db`. When you upgrade again, quill asks again and brings both together. If a note was changed on both sides, you get both versions. A note you deleted on only one side comes back.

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
