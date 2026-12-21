# Configuration and files

quillnote has two settings: the [notes folder and the format](storage.md). `quill config` changes both.

## The config file

The settings are saved in `~/.config/note/config.json`. If `XDG_CONFIG_HOME` is set, the file is `note/config.json` inside that folder. `quill config` prints the path.

```json
{
  "dir": "/home/you/Notes",
  "format": "json"
}
```

| Field | Value |
| --- | --- |
| `dir` | The notes folder. A full path, or one that starts with `~/` |
| `format` | `"json"` or `"sqlite"`. If it's missing, `"json"` is used |

## Environment variables

### `NOTE_DIR`

The notes folder [for one run](storage.md#another-folder-for-one-run). It takes priority over the config file. A relative path starts from the folder you're in.

### `VISUAL`

The command that [opens your editor](editing.md#which-editor-opens). It can include options, as in `code --wait`.

### `EDITOR`

The editor to use when `VISUAL` isn't set. It can include options too.

### `NO_COLOR`

Set it to any value to print [without colour](scripting.md#without-a-terminal). An empty value has no effect.

### `XDG_CONFIG_HOME`

The folder that holds the [config file](#the-config-file)'s `note` folder. The default is `~/.config`.

## Files in the notes folder

| File | What it is |
| --- | --- |
| `notes.json` | Your notes, when the format is JSON |
| `notes.db` | Your notes, when the format is SQLite |
| `notes.json.bak`, `notes.db.bak` | The old file from `quill migrate`. Later ones end in `.bak.2`, `.bak.3` and so on |

quill never deletes a `.bak` file. Delete one yourself when you no longer need it.

### `notes.json`

```json
{
  "version": 1,
  "notes": [
    {
      "id": "k3f9a2",
      "title": "Buy milk",
      "body": "2 litres",
      "tags": ["home"],
      "createdAt": "2026-12-21T22:37:14.159Z",
      "updatedAt": "2026-12-21T22:37:14.159Z"
    }
  ]
}
```

`version` is the version of the file format, not of quillnote. The [fields of a note](output.md#notes-as-json) are the same as in `--json` output.

### `notes.db`

A SQLite database with one table, `notes`. Its columns are `id`, `title`, `body`, `tags`, `created_at` and `updated_at`. `tags` holds a JSON array as text.
