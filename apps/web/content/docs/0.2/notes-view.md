# The notes view

Printing a list, copying an id and printing one note is slow when you're looking around. The notes view shows the list and the selected note together, and each action is one key.

Run `quill` with nothing after it to open the view.

## The list and the preview

The list has your most recently edited note first, with how long ago you edited it. The preview shows the selected note's id, date, tags and body.

The two sit side by side in a terminal at least 76 columns wide. In a narrower one, the preview is below the list.

Move with the arrow keys or `j` and `k`. A long note is cut off at the bottom of the preview, and `J` and `K` scroll it.

## Search by a few letters

Press `/` and type. The list narrows as you type, with the best match at the top and the matching letters underlined.

This search is approximate. The letters must appear in order, but not next to each other, so `lisbn` finds “Trip to Lisbon”. It looks in titles, tags and bodies.

- `Enter` keeps the filter and gives the keys back to the list.
- `Esc` clears the search and shows every note.

`quill find` is different. It looks for the exact text, which is more predictable in a script.

## Act on a note

- `n` writes a new note: a title, then one line of body.
- `e` opens the selected note in [your editor](editing.md), then returns to the view.
- `y` copies the note's body to the clipboard. If the body is empty, it copies the title.
- `d` deletes the note after you confirm.

quill copies with your system's clipboard tool. Where there is none, such as over SSH, it asks the terminal to copy instead. Some terminals ignore that request, and quill can't tell when they do.

A note you write here has no tags. Press `e` to add them.

## Next

[Editing a note](editing.md) covers what happens after `e`. [Keys](keys.md) has the complete list.
