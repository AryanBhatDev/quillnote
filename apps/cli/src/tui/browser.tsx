import { Box, Text, useInput, useWindowSize } from "ink";
import { useReducer } from "react";
import type { Note } from "../note.js";
import { formatDate, truncate } from "../ui/format.js";
import { Dim, KeyHints, Pointer } from "../ui/kit/index.js";
import { commandFor, FOOTER_KEYS } from "./keys.js";
import { type Layout, LIST_PREVIEW_GAP, layoutFor } from "./layout.js";
import { initialState, reduce, scrollTop } from "./state.js";

export interface BrowserProps {
  notes: readonly Note[];
  onQuit(): void;
}

/**
 * The full-screen notes browser: the list (left, or on top when narrow), a
 * preview of the selected note, one blank line, then the keys footer.
 * Navigation redraws instantly; nothing here animates.
 */
export function Browser({ notes, onQuit }: BrowserProps) {
  const { columns, rows } = useWindowSize();
  const layout = layoutFor(columns, rows);
  const [state, dispatch] = useReducer(reduce, notes, initialState);

  useInput((input, key) => {
    const command = commandFor(input, key);
    if (!command) return;
    switch (command.type) {
      case "quit":
        return onQuit();
      case "move":
        return dispatch({ type: "move", by: command.by, rows: layout.listRows });
      case "page":
        return dispatch({ type: "move", by: command.direction * layout.listRows, rows: layout.listRows });
    }
  });

  const selected = state.notes[state.selected];
  // Re-derived on every draw, so a resize keeps the selection on screen.
  const top = scrollTop(state.top, state.selected, layout.listRows, state.notes.length);

  return (
    <Box flexDirection="column" paddingLeft={2} paddingTop={1} rowGap={1} height={rows}>
      <Box flexGrow={1} flexDirection={layout.kind === "split" ? "row" : "column"} columnGap={LIST_PREVIEW_GAP} rowGap={1}>
        {selected ? (
          <>
            <NoteList notes={state.notes} selected={state.selected} top={top} layout={layout} />
            <Preview note={selected} layout={layout} />
          </>
        ) : (
          <Empty />
        )}
      </Box>
      <KeyHints keys={FOOTER_KEYS} />
    </Box>
  );
}

/** Only the rows that fit are drawn, so 1,000 notes cost the same as 20. */
function NoteList({ notes, selected, top, layout }: { notes: readonly Note[]; selected: number; top: number; layout: Layout }) {
  const visible = notes.slice(top, top + layout.listRows);
  return (
    <Box flexDirection="column" width={layout.listWidth} height={layout.listRows} flexShrink={0}>
      {visible.map((note, i) => {
        const focused = top + i === selected;
        const title = truncate(note.title, layout.listWidth - 2);
        return (
          <Text key={note.id} wrap="truncate">
            <Pointer focused={focused}>{focused ? <Text bold>{title}</Text> : title}</Pointer>
          </Text>
        );
      })}
    </Box>
  );
}

/** The selected note: title, dim metadata, a blank line, then as much of the body as fits. */
function Preview({ note, layout }: { note: Note; layout: Layout }) {
  const meta = [note.id, formatDate(note.updatedAt), ...note.tags.map((tag) => `#${tag}`)].join(" · ");
  return (
    <Box flexDirection="column" width={layout.previewWidth} height={layout.previewRows} overflow="hidden">
      <Text wrap="truncate">{truncate(note.title, layout.previewWidth)}</Text>
      <Text wrap="truncate">
        <Dim>{truncate(meta, layout.previewWidth)}</Dim>
      </Text>
      {note.body ? (
        <Box marginTop={1} flexDirection="column" overflow="hidden">
          <Text wrap="wrap">{note.body}</Text>
        </Box>
      ) : null}
    </Box>
  );
}

/** An empty notebook teaches: what this is, then the key to press. */
function Empty() {
  return (
    <Box flexDirection="column">
      <Text>No notes yet.</Text>
      <Dim>Press n to write one, or run quill new "text".</Dim>
    </Box>
  );
}
