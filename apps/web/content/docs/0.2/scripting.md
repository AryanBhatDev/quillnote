# Scripts and pipes

A program that stops to ask a question will hang a script. Coloured output will confuse the next command in a pipe. quill checks whether it's connected to a terminal, and changes how it behaves when it isn't.

<!-- run: quill config --dir ~/Notes -->

## Without a terminal

- `quill` on its own prints the list instead of opening the [notes view](notes-view.md).
- Output has no colour.
- quill asks nothing. If something is missing, it stops with an error.

`quill rm` normally asks before it deletes, so a script has to agree in advance with `--yes`.

```console
$ quill new "Old note"
  ✓ Saved w7tq2d  Old note
$ quill rm w7tq2d
  ✗ quill rm needs --yes when it can't ask first.
    Run quill rm w7tq2d --yes to delete it.
$ quill rm w7tq2d --yes
  ✓ Deleted w7tq2d  Old note
```

## Piped text

`quill new` reads text from a pipe. With a title on the command line, the piped text becomes the body.

```console
$ printf 'Tests pass\nDocs are left\n' | quill new "Release"
  ✓ Saved r26uze  Release
$ quill show r26uze
  Release
  r26uze · edited 2026-12-21 22:37

  Tests pass
  Docs are left
```

With no title, the first line of the text becomes the title and the rest becomes the body.

quill waits until the pipe closes. Some tools start a program with a pipe that stays open and empty, and then `quill new` waits forever. Add `< /dev/null` to say there is no text.

## JSON

The printed list is for people, and long titles are cut to fit. Programs need the whole note. Add `--json` to `quill list`, `quill find`, `quill show` or `quill config`.

```console
$ quill list --json | jq -r '.[].title'
Release
```

[Output and exit codes](output.md#notes-as-json) lists the fields.

## Success and failure

quill exits with `0` when it worked and with another number when it didn't, so `&&` and `set -e` do what you expect. A search with no results still counts as success. [Exit codes](output.md#exit-codes) lists the numbers.

## Next

- [Save a command's output as a note](save-command-output.md)
- [Keep separate notes for a project](notes-per-project.md)
