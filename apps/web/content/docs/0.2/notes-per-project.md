# Keep separate notes for a project

You will give a project its own notes, apart from your everyday ones. It relies on [using another folder for one run](storage.md#another-folder-for-one-run).

## Point quill at the project

Set `NOTE_DIR` before the command. The folder is created with the first note.

<!-- run: quill config --dir ~/Notes -->
<!-- run: mkdir -p project && cd project -->

```console
$ NOTE_DIR=./notes quill new "Decided on SQLite"
  ✓ Saved c5v0nz  Decided on SQLite
$ NOTE_DIR=./notes quill list
  c5v0nz  Decided on SQLite  2026-12-21 22:37
```

A relative path such as `./notes` starts from the folder you're in, so run the command from the project's own folder.

## Make a shorter command

An alias saves typing. Use a full path, so that it works from anywhere. Add it to your shell's startup file, such as `~/.zshrc` or `~/.bashrc`.

```bash
alias api-notes='NOTE_DIR="$HOME/code/api/notes" quill'
```

Then `api-notes` opens that project's notes view, and `api-notes list` prints its list.

## What the folders share

`NOTE_DIR` changes the folder only. The format still comes from your [config file](configuration.md#the-config-file), and it applies to every folder.

If you [change the format](change-format.md) later, quill converts your main folder. Until you convert the project's folder as well, its notes look missing. [Convert a second folder](change-format.md#convert-a-second-folder) shows how.
