# Commands

Every command starts with `quill`. The `note` command is the same program, so `note list` works too.

<!-- run: quill config --dir ~/Notes -->

| Command | Does |
| --- | --- |
| `quill` | Open the notes view |
| `quill new` | Save a note |
| `quill list` | List notes |
| `quill find` | List notes containing some text |
| `quill show` | Print a whole note |
| `quill edit` | Open a note in your editor |
| `quill rm` | Delete a note |
| `quill config` | Show or change the folder and format |
| `quill migrate` | Convert notes to JSON or SQLite |

Where a command takes an `<id>`, the [start of an id](notes.md#ids) is enough if only one note matches. Capital letters are accepted.

## `quill`

Opens the [notes view](notes-view.md). Without a terminal, it does the same as `quill list`.

If no notes folder is set, it asks the [setup questions](keys.md#setup) first. Other commands that need notes do the same.

## `quill new`

```text
quill new [text] [-t <tags>]
```

Saves a [note](notes.md#a-note) and prints its id. The text becomes the title. If it has several lines, the first is the title and the rest is the body.

| Option | Does |
| --- | --- |
| `-t`, `--tags <tags>` | Adds tags, separated by commas. Can be repeated. Put it after the text |

- [Piped text](scripting.md#piped-text) becomes the body, or the whole note when there is no text on the command line.
- With no text in a terminal, it asks for a title and one line of body.
- To start a title with a dash, put `--` before it: `quill new -- "--force is risky"`.

## `quill list`

```text
quill list [--tag <tag>] [--json]
```

Prints each note's id, title and the date it was last edited, with the most recently edited first. Titles longer than 50 columns are cut.

| Option | Does |
| --- | --- |
| `--tag <tag>` | Lists only notes with this [tag](notes.md#tags). Takes one tag, and can't be repeated |
| `--json` | Prints an [array of whole notes](output.md#notes-as-json) |

## `quill find`

```text
quill find <text> [--json]
```

Lists notes that contain the text in the title, the body or a tag. It ignores capital letters. Several words are one phrase, so `quill find buy milk` looks for “buy milk”. The [search in the notes view](notes-view.md#search-by-a-few-letters) is approximate instead.

| Option | Does |
| --- | --- |
| `--json` | Prints an [array of whole notes](output.md#notes-as-json) |

## `quill show`

```text
quill show <id> [--json]
```

Prints one note: its title, its [id](notes.md#ids), tags and date, then its body.

| Option | Does |
| --- | --- |
| `--json` | Prints [one note as JSON](output.md#notes-as-json) |

## `quill edit`

```text
quill edit <id>
```

Opens a note in [your editor](editing.md), and saves it if you changed something.

## `quill rm`

```text
quill rm <id> [--yes]
```

[Deletes a note](notes.md#delete-a-note) after asking. This can't be undone.

| Option | Does |
| --- | --- |
| `-y`, `--yes` | Deletes without asking. Needed [without a terminal](scripting.md#without-a-terminal) |

## `quill config`

```text
quill config [--dir <path>] [--format json|sqlite] [--json]
```

With no options, shows the [folder, format and config file](storage.md#the-notes-folder) in use.

| Option | Does |
| --- | --- |
| `--dir <path>` | Keeps notes in this folder from now on. Creates it if it's missing. Doesn't move existing notes |
| `--format json\|sqlite` | Sets the format. If the folder already has notes in the current format, use `quill migrate` instead |
| `--json` | Prints the [settings as JSON](output.md#settings-as-json) |

## `quill migrate`

```text
quill migrate --to json|sqlite
```

[Converts every note](change-format.md) to the other format and switches the config to it. The old file is renamed to end in `.bak`.

| Option | Does |
| --- | --- |
| `--to json\|sqlite` | The format to convert to. Required |

## Options for every command

| Option | Does |
| --- | --- |
| `-h`, `--help` | Shows help for quill, or for a command: `quill new --help` |
| `-v`, `--version` | Prints the version. Works without a command, as in `quill --version` |
| `--debug` | Adds technical details to an error |
