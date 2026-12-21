# Fix a problem

Find the message you see, or the thing that went wrong. Every quill error has two lines: what happened, then what to do.

## My notes are missing

quill is probably looking in another place. Run `quill config` and check two things.

- **Folder.** If it says `(from NOTE_DIR)`, that variable is set in your shell. Run `unset NOTE_DIR` to go back to your usual folder.
- **Format.** With `json`, quill reads only `notes.json`. With `sqlite`, it reads only `notes.db`. Look in the folder to see which file is there.

If the format is wrong for your file, set the right one:

```bash
quill config --format json
```

## “command not found: quill”

Your shell can't find the folder where npm puts global commands. Print where npm installs things:

```bash
npm prefix -g
```

On macOS and Linux the commands are in the `bin` folder inside it. Add that folder to your `PATH`, then open a new terminal.

## “No notes folder is set up yet.”

quill has no folder and no terminal to ask in. Choose one with `quill config --dir`, or set `NOTE_DIR` for one run.

## “Can't write to …”

quill isn't allowed to write in the notes folder. Fix the folder's permissions, or choose another with `quill config --dir`.

## “… isn't valid JSON.”

If the message names `notes.json`, the file was damaged or edited by hand. Copy it first, then fix it or [restore a backup](back-up-notes.md#restore-a-copy). quill won't change a file it can't read.

If the message names `config.json`, delete that file and run `quill config --dir` with your notes folder. Your notes aren't in that file.

## “… has an unknown format”

The config file's `format` must be `json` or `sqlite`. Open the file named in the message and correct it. The message also suggests `quill config --format json`, but in 0.2 that command stops with the same error.

## “… was written by a newer version of quill.”

The notes file was saved by a later version, which may store things that 0.2 doesn't understand. 0.2 leaves the file alone. Update quillnote to open it.

## “Couldn't start …” when editing

The editor in `VISUAL` or `EDITOR` isn't installed or isn't on your `PATH`. [Choose another editor](editing.md#which-editor-opens).

## The editor opens, but nothing is saved

The editor probably returned before you closed the file. [Make it wait](editing.md#which-editor-opens).

## quill new waits and does nothing

It's reading [piped text](scripting.md#piped-text) that never ends. Press `Ctrl+C`, then add `< /dev/null` to the command.

## Copying does nothing

quill found no clipboard tool, and your terminal ignored the request to copy. On Linux, install `wl-clipboard` for Wayland, or `xclip` or `xsel` for X11. In tmux, turn on its `set-clipboard` option.

## A title of digits changed

quill reads a title such as `1e3` or `0x10` as a number, and saves `1000` or `16`. Add a word to it, such as `"Error 0x10"`.

## Something else

Run the command again with `--debug` to see the details, then [report it on GitHub](https://github.com/AryanBhatDev/quillnote/issues). Check the details first, because they can include the path to your notes.
