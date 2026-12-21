# Back up notes or move them to another computer

You will copy your notes somewhere safe, or to a new home. Version 0.2 makes no backups of its own. All your notes are in [one file](storage.md), so copying that file is enough.

<!-- run: quill config --dir ~/Notes -->
<!-- run: quill new "Buy milk" # k3f9a2 -->

## Find the file

```console
$ quill config
  Folder  /home/you/Notes
  Format  json
  Config  /home/you/.config/note/config.json
```

The file is `notes.json` or `notes.db`, depending on the format.

## Copy it

Copy the file while no quill command is running.

```bash
cp ~/Notes/notes.json ~/Backups/notes-$(date +%F).json
```

A JSON file also works well in git, where each commit is a version you can return to.

```bash
cd ~/Notes
git init
git add notes.json
git commit -m "Notes"
```

## Restore a copy

Put the file back under its original name, `notes.json` or `notes.db`. This replaces every note in the folder.

```bash
cp ~/Backups/notes-2026-12-21.json ~/Notes/notes.json
```

## Move notes to another folder

`quill config --dir` doesn't move anything, so move the file yourself.

```console
$ mkdir -p ~/Documents/notes
$ mv ~/Notes/notes.json ~/Documents/notes/
$ quill config --dir ~/Documents/notes
  ✓ Notes folder set to /home/you/Documents/notes
$ quill list
  k3f9a2  Buy milk  2026-12-21 22:37
```

## Move to another computer

1. Copy the notes file to a folder on the new computer.
2. Install quillnote there.
3. Set the folder and the format together:

```bash
quill config --dir ~/Notes --format json
```

Use `--format sqlite` if your file is `notes.db`.

## Use a synced folder with care

The notes folder can be inside Dropbox, iCloud Drive or a similar service. quill doesn't merge changes. If two computers save at the same time, the service keeps one version or makes a second file beside it. Let it finish syncing before you switch computers.
