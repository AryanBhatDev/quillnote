# Editing a note

A one-line form is fine for a reminder and too small for real writing. You already have an editor you know, so quillnote uses that one.

Run `quill edit` with a note's [id](notes.md#ids), or press `e` in the [notes view](notes-view.md).

## Which editor opens

quill tries `VISUAL` first, then `EDITOR`. If neither is set, it opens `vi`, or Notepad on Windows.

```bash
export EDITOR=nano
```

Some editors return to the terminal while the file is still open. quill would then see no change. Give those editors the option that makes them wait:

```bash
export EDITOR="code --wait"
```

## Title and tags

The note opens as a Markdown file. The title and tags are at the top, between two `---` lines, and the body is below them.

```text
---
title: Call mum
tags: family, phone
---

Ask about Sunday.
```

Change any of it. Keep both `---` lines, and put only `title:` and `tags:` between them.

## When it saves

quill saves after you save the file and close the editor. If nothing changed, it saves nothing and the note keeps its date.

<!-- run: quill config --dir ~/Notes -->
<!-- run: quill new "Call mum" # p8z8z6 -->

```console
$ EDITOR=true quill edit p8z
  No changes to p8z8z6; nothing saved.
```

If the editor fails, or quill can't read the lines at the top, the note stays as it was. The edits in that file are lost, because quill removes its temporary copy.

## Next

[Scripts and pipes](scripting.md) shows how quill behaves when nobody is at the keyboard.
