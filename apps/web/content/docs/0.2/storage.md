# Where notes live

Notes can outlive the app that made them. If you can't see where an app keeps them, you can't back them up or move them. quillnote keeps all your notes in one file, in a folder you choose, and sends nothing anywhere.

## The notes folder

The first time you run quill in a terminal, it asks for a folder and remembers it. `quill config` shows the choice.

<!-- run: quill config --dir ~/Notes -->

```console
$ quill config
  Folder  /home/you/Notes
  Format  json
  Config  /home/you/.config/note/config.json
```

`quill config --dir` chooses another folder. It changes where quill looks. It does not move the notes you already have, so [move the file](back-up-notes.md#move-notes-to-another-folder) as well.

## JSON or SQLite

quill can store notes in two formats. Every command and key works the same with both.

| Format | File | Choose it when |
| --- | --- | --- |
| JSON | `notes.json` | You want to read the file, compare versions of it or keep it in git |
| SQLite | `notes.db` | You have a large collection of notes |

With JSON, quill rewrites the whole file each time a note changes. With SQLite, it writes only the note that changed.

JSON is the default. [Changing the format](change-format.md) later keeps every note, and keeps the old file too.

## Another folder for one run

Sometimes one command needs a different folder, and your usual one should stay as it is. The `NOTE_DIR` environment variable does that.

```console
$ NOTE_DIR=~/work quill new "Ship search"
  ✓ Saved m6mgvl  Ship search
$ quill list
  No notes yet.
  Write your first with quill new "text".
```

The first command saved to `~/work`. The second read `~/Notes`, which is still empty.

## Which folder quill uses

quill takes the first of these that it finds:

1. The `NOTE_DIR` environment variable.
2. The folder in the [config file](configuration.md#the-config-file).
3. The answer to the setup questions, when it runs in a terminal.

Without a terminal it never asks. It stops with an error that says how to choose a folder.

## Next

With notes saved, [the notes view](notes-view.md) is the quickest way through them.
