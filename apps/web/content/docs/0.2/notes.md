# Notes, ids and tags

You think of something while you work in a terminal. Opening another app breaks your train of thought, and a scratch file gets lost. quillnote saves the thought from the prompt you're already at, and finds it again later.

<!-- run: quill config --dir ~/Notes -->

## A note

A note has a title and a body. The title is one line. The body is Markdown, and it can be empty.

```console
$ quill new "Buy milk"
  ✓ Saved k3f9a2  Buy milk
```

The words after `quill new` become the title. Longer text can come from [a pipe](scripting.md#piped-text) or [your editor](editing.md).

A title can have up to 200 characters.

## Ids

Two notes can have the same title, so a title can't say which note you mean. Every note gets an id for that: six letters and digits, such as `k3f9a2`. An id never changes.

You rarely need all six characters. The start of an id is enough when only one note matches it.

```console
$ quill show k3f
  Buy milk
  k3f9a2 · edited 2026-12-21 22:37
```

If several notes match, quill lists them and changes nothing. Then you type one more character.

## Tags

A growing list needs groups. A tag is a word you attach to a note, and a note can have several.

```console
$ quill new "Call mum" -t family,phone
  ✓ Saved p8z8z6  Call mum
$ quill list --tag family
  p8z8z6  Call mum  2026-12-21 22:37
```

Tags are saved in lower case, and repeats are dropped. A tag can have up to 32 characters. To change a note's tags later, [open it in your editor](editing.md#title-and-tags).

> Put the text before `-t`. Every word after `-t` is read as a tag, so `quill new -t home Buy milk` finds no text to save.

## Delete a note

`quill rm` deletes one note and asks first. Version 0.2 has no trash and no undo, so a deleted note is gone unless you have [a backup](back-up-notes.md).

## Next

Notes have to be saved somewhere. [Where notes live](storage.md) covers the folder and the file.
