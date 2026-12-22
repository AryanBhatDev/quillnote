# Output and exit codes

What quill prints and returns, for people who write [scripts](scripting.md).

<!-- run: quill config --dir ~/Notes -->

## Notes as JSON

`quill list --json` and `quill find --json` print an array of notes. `quill show --json` prints one note. The array is empty when nothing matches.

```console
$ printf '2 litres' | quill new "Buy milk" -t home
  ✓ Saved k3f9a2  Buy milk
$ quill show k3f9a2 --json
{
  "id": "k3f9a2",
  "title": "Buy milk",
  "body": "2 litres",
  "tags": [
    "home"
  ],
  "createdAt": "2026-12-21T22:37:14.159Z",
  "updatedAt": "2026-12-21T22:37:14.159Z"
}
```

| Field | Value |
| --- | --- |
| `id` | Six lower-case letters and digits |
| `title` | One line of text |
| `body` | Markdown, or an empty string |
| `tags` | An array of lower-case strings, which can be empty |
| `createdAt` | When the note was made, in UTC (ISO 8601) |
| `updatedAt` | When the note was last changed, in UTC (ISO 8601) |

## Settings as JSON

```console
$ quill config --json
{
  "dir": "/home/you/Notes",
  "format": "json",
  "source": "config",
  "configPath": "/home/you/.config/note/config.json"
}
```

| Field | Value |
| --- | --- |
| `dir` | The notes folder in use, or `null` if none is set |
| `format` | `"json"` or `"sqlite"` |
| `source` | `"config"` for the config file, `"env"` for `NOTE_DIR`, or `null` if no folder is set |
| `configPath` | Where the config file is, or would be |

## Exit codes

| Code | Means |
| --- | --- |
| `0` | It worked. A search with no matches and a delete you declined are included |
| `1` | It couldn't be done, such as a note that doesn't exist |
| `2` | The command was written wrongly, such as an unknown option |
| `130` | You pressed `Ctrl+C` at a question |

## Errors

Errors go to standard error, so they never mix with output you pipe. The first line says what happened and the second says what to do.

```console
$ quill show zzz
  ✗ No note has the id "zzz".
    Run quill list to see note ids.
```

## Dates and colour

Printed dates use your computer's time zone. JSON dates are in UTC.

Colour is used only when quill prints to a terminal. `NO_COLOR` turns it off there too.
