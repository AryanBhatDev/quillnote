# Change between JSON and SQLite

You will convert every note from one [format](storage.md#json-or-sqlite) to the other. Ids, titles, tags and dates stay the same, and the old file is kept.

<!-- run: quill config --dir ~/Notes -->
<!-- run: quill new "Buy milk" # k3f9a2 -->

## Convert

```console
$ quill migrate --to sqlite
  ✓ Moved 1 note to sqlite in /home/you/Notes/notes.db
    The old file is kept as /home/you/Notes/notes.json.bak
```

quill writes the new file, reads it back and compares it with your notes. It switches only if they match.

## Go back

```console
$ quill migrate --to json
  ✓ Moved 1 note to json in /home/you/Notes/notes.json
    The old file is kept as /home/you/Notes/notes.db.bak
```

This converts the notes you have now. The `.bak` files are earlier copies, and quill never reads them.

## Convert a second folder

`quill migrate` converts the folder in your config, and refuses to run with `NOTE_DIR`. The config holds one format for every folder. To convert another folder, make it your main one for a moment.

<!-- run: NOTE_DIR=~/work quill new "Ship search" -->

```console
$ quill config --dir ~/work
  ✓ Notes folder set to /home/you/work
$ quill migrate --to sqlite
  ✓ Moved 1 note to sqlite in /home/you/work/notes.db
    The old file is kept as /home/you/work/notes.json.bak
$ quill config --dir ~/Notes
  ✓ Notes folder set to /home/you/Notes
```

The format is now SQLite, so your main folder needs converting too. Its notes are still JSON, and quill would look for `notes.db`. Tell quill the folder is JSON, then convert it.

```console
$ quill config --format json
  ✓ Format set to json
$ quill migrate --to sqlite
  ✓ Moved 1 note to sqlite in /home/you/Notes/notes.db
    The old file is kept as /home/you/Notes/notes.json.bak.2
```
