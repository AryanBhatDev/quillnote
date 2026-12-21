# Keys

Every key in quillnote 0.2. The keys can't be changed in this version.

## The list

These work in the [notes view](notes-view.md) whenever you aren't typing.

| Key | Does |
| --- | --- |
| `↓` or `j` | Next note |
| `↑` or `k` | Previous note |
| `PgDn`, `PgUp` | Move one screen of notes |
| `g` or `Home` | First note |
| `G` or `End` | Last note |
| `J` or `Shift+↓` | Scroll the preview down |
| `K` or `Shift+↑` | Scroll the preview up |
| `/` | Search, or change the current search |
| `Esc` | Clear the search |
| `n` | Write a new note |
| `e` | Edit the selected note |
| `y` | Copy the selected note's text |
| `d` | Delete the selected note |
| `q` or `Ctrl+C` | Quit |

## Searching

These work after you press `/`. Other keys go into the search.

| Key | Does |
| --- | --- |
| `↓`, `↑` | Move through the matches |
| `PgDn`, `PgUp` | Move one screen of matches |
| `Enter` | Keep the filter and stop typing |
| `Esc` | Clear the search |
| `Ctrl+C` | Quit |

## Typing in a field

These work in the search, in the form for a new note and in setup.

| Key | Does |
| --- | --- |
| `Backspace` | Delete the last character |
| `Ctrl+U` | Clear the field |

The cursor stays at the end of the text. For anything longer than a line, [use your editor](editing.md).

## Writing a note

These work after you press `n`.

| Key | Does |
| --- | --- |
| `Enter` | Go to the body, then save |
| `Esc` or `Ctrl+C` | Cancel. Nothing is saved |

The form that `quill new` opens uses `Enter` the same way. There, only `Ctrl+C` cancels.

## Deleting

These work after you press `d`, and when `quill rm` asks.

| Key | Does |
| --- | --- |
| `y` | Delete the note |
| `n`, `Esc` or `Ctrl+C` | Keep the note |
| `↑`, `↓` or `k`, `j`, then `Enter` | Choose an answer. **Cancel** is selected first |

## Setup

These work in the two questions on the first run.

| Key | Does |
| --- | --- |
| `↑`, `↓` or `k`, `j` | Move between choices |
| `↑`, `↓` | Move between suggested folders while you type one |
| `Enter` | Choose |
| `Tab` | Take the suggested folder |
| `Ctrl+C` | Quit. No settings are saved |
