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

Run `quill` with no arguments in a terminal to open your Library (lists, notebooks and tags), its notes and the selected note side by side. In a terminal narrower than 76 columns, you see one of them at a time. The heavy line marks where your keys go, and the bottom lines show the keys that work there.

While the new view is being finished, `quill --classic` opens the older one.

| Key | Does |
| --- | --- |
| `Tab`, `←` `→` or `h` `l` | Go to another pane |
| `↑` `↓` or `j` `k` | Move through the Library or the notes, or scroll the note |
| `PgUp` `PgDn`, `g` `G` | Move a page, jump to the first or last note |
| `J` `K` or `Shift+↓` `Shift+↑` | Scroll a long note from any pane |
| `y` | Copy the selected note's text to the clipboard |
| `Ctrl+K` or `:` | Find and run any command by typing part of its name, also while you edit. `Esc` takes you back to where you were |
| `Ctrl+P` | Go to a note in any notebook: type part of its title, its text or a tag. Works while you edit, too |
| `?` or `F1` | Help: what this screen is for, and every key. Type to search it. In the editor `?` is text, so use `F1` |
| `/` | Search the chosen list, notebook or tag as you type, with typos allowed in titles. From All notes, archived notes are found too. `Enter` to keep the matches, `Esc` to clear it |
| `n` | Write a short note: a title, then one line of body |
| `e`, or `Enter` on a note | Edit the selected note, right there (see below) |
| `E` | Open the selected note in your own editor |
| `d` | Delete the selected note (asks first) |
| `m` | Move the note to a notebook: type part of the notebook's name |
| `f` `p` `a` | Add the note to Favorites, pin it to the top of its lists, or archive it. The same key undoes it |
| `N` | New notebook, inside the chosen one |
| `Space` `R` `M` `D` in the Library | Fold or unfold, rename, move, or delete a notebook. Deleting one keeps its notes |
| `q` or `Ctrl+C` | Quit |

### Editing a note

There's no save key: quill saves a moment after you stop typing, and at least every second and a half while you go on. The top line says `saving…`, `saved` or `✗ not saved`.

| Key | Does |
| --- | --- |
| `Esc` | Stop editing |
| `Ctrl+T` | Go from the text to the title, then the tags, then back. `↑` on the first line goes to the title too |
| `Shift` with the arrows, `Home` or `End` | Select text. `Ctrl+A` selects all of it |
| `Ctrl+C` `Ctrl+X` `Ctrl+V` | Copy, cut and paste. With nothing selected, `Ctrl+C` saves and quits |
| `Ctrl+Z` `Ctrl+Y` | Undo and redo, a word at a time |
| `Ctrl+←` `Ctrl+→` | Move by a word |
| `Home` `End`, `Ctrl+Home` `Ctrl+End` | Go to the start or end of the line, or of the note |

**If another program changes or deletes the note while you're editing it,** neither text is lost. Yours goes into a new note, and quill tells you its id.

**A deleted note stays in Trash for 30 days,** with its notebook, tags, links and history. In the app, `Ctrl+Z` brings back the last one, and Trash is in the Library, under Archive: `r` restores a note there and `d` deletes it forever. In scripts, `quill trash delete <id>` and `quill trash empty` need `--yes`. So that a wrong clock can't empty Trash, at most a week counts between two times quill runs: if you use it rarely, notes stay longer.

**If a note can't be saved,** for example because the disk is full, quill says why and keeps trying. You can go on typing or look at other notes meanwhile. If you quit before it works, your text goes into a file named after the note, in a new `quill-unsaved-…` folder next to quill's settings (or in the temporary folder or your home folder, if that can't be written either). quill prints the path, and shows it each time you open your notes until you move or delete the file.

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
quill rm k3f9a2                       # move to Trash, after asking
quill rm k3f9a2 --yes                 # the same without asking
quill trash                           # list deleted notes
quill trash restore k3f9a2            # bring one back

quill notebook new Work               # create a notebook
quill notebook new Work/API           # and one inside it
quill new "Rate limits" -n Work/API   # save a note there
quill move k3f9a2 Work                # move a note; / takes it out of its notebook
quill tag k3f9a2 work/api             # tag a note; list --tag work finds it too
quill favorite k3f9a2                 # also pin and archive; --undo reverses each
quill list --notebook Work            # also --favorites, --pinned, --archived, --recent

quill config                          # where notes live
quill config --dir ~/Notes            # keep notes somewhere else
```

Every note has a short id like `k3f9a2`. Any prefix that matches only one note works, such as `k3f`. If a prefix matches more than one note, quill lists the matches and changes nothing.

`quill edit` opens `$VISUAL`, then `$EDITOR`, and falls back to `vi`. The note opens as Markdown with its title and tags at the top. quill saves it only if you change something.

Run `quill --help` or `quill <command> --help` to see every option.

## Storage

Your notes are in one SQLite database, `notes.db`, in your notes folder. While quill runs, and sometimes after, there are `notes.db-wal` and `notes.db-shm` files beside it. They belong to the database, so keep the three together.

For a copy as JSON, run `quill list --json > my-notes.json`. It includes archived notes, which `quill list` leaves out.

## Notebooks

A notebook can hold notes and other notebooks. Deleting one never deletes a note: `quill notebook rm Work` says how much Work holds, asks, and then moves its notes and the notebooks inside it one level up. If a name is taken there, the notebook that moves gets a number, such as `Notes 2`. Moving, pinning or archiving a note doesn't change its id or the time of its last edit.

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

If there are several backups, use the one quill named when it last moved your notes. 0.2 won't show notes you wrote in the new version. They're in `notes.new.db`. When you upgrade again, quill asks again and brings both together. If a note was changed on both sides, you get both versions. A note you deleted in 0.2 comes back. One you deleted in the new version stays in Trash, unless you edited it in 0.2 since.

## For scripts

- **`--json`**: `list`, `find`, `show` and `config` print JSON. Notes have the keys `id`, `title`, `body`, `tags`, `createdAt`, `updatedAt`, `notebook` (a path such as `Work/API`, or `null`), `favorite`, `pinned` and `archivedAt`. `quill notebook --json` and `quill tag --json` print names with their number of notes.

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
