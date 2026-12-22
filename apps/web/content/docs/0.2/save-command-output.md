# Save a command's output as a note

You will keep the output of a build, a test run or any other command as the body of a note. It relies on [piped text](scripting.md#piped-text) and [tags](notes.md#tags).

<!-- run: quill config --dir ~/Notes -->
<!-- run: printf '#!/bin/sh\necho "2 warnings"\necho "see main.c" >&2\n' > make && chmod +x make && export PATH="$PWD:$PATH" -->

## Pipe the output

Give the note a title and pipe the command into it.

```console
$ make 2>&1 | quill new "Build log" -t ci
  ✓ Saved h4x8wd  Build log
```

`2>&1` includes error messages. Without it, only normal output is saved.

## Put the date in the title

Titles can repeat. A date tells several logs apart.

```bash
make 2>&1 | quill new "Build log $(date +%F)" -t ci
```

## Save the clipboard

With no title, the first line of the text becomes the title.

```bash
pbpaste | quill new                      # macOS
wl-paste | quill new                     # Linux with Wayland
xclip -selection clipboard -o | quill new  # Linux with X11
```

## Read the newest log

```console
$ quill show "$(quill list --tag ci --json | jq -r '.[0].id')"
  Build log
  h4x8wd · ci · edited 2026-12-21 22:37

  2 warnings
  see main.c
```

The newest note is always first in the list.
