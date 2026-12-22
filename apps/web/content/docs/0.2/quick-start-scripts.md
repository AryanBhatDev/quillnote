# Quick start for scripts

You will save, find and read notes with plain commands. This way of using quillnote never opens a full-screen view and never asks a question.

## Install

```bash
npm install -g quillnote@0.2
```

It needs [Node.js](https://nodejs.org/en/download) 22.13 or newer.

## Choose a folder

```console
$ quill config --dir ~/Notes
  ✓ Notes folder set to /home/you/Notes
```

## Save a note

```console
$ quill new "Buy milk" -t home < /dev/null
  ✓ Saved k3f9a2  Buy milk
```

`k3f9a2` is the note's [id](notes.md#ids). Yours will be different. `< /dev/null` tells quill that [no piped text is coming](scripting.md#piped-text).

## Find it and read it

```console
$ quill find milk
  k3f9a2  Buy milk  2026-12-21 22:37
$ quill show k3f
  Buy milk
  k3f9a2 · home · edited 2026-12-21 22:37
```

## Read it from a program

`--json` prints the same notes as [JSON](output.md#notes-as-json).

```console
$ quill find milk --json | jq -r '.[].title'
Buy milk
```

[jq](https://jqlang.org) is a separate tool for reading JSON.

## Next

- [Scripts and pipes](scripting.md) explains how quill behaves without a terminal.
- [Commands](commands.md) lists every command and option.
