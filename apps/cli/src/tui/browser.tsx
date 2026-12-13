import { Box, Text, useInput, useWindowSize } from "ink";
import { useReducer, useState } from "react";
import type { Note } from "../note.js";
import type { Store } from "../store/store.js";
import { formatDate, MAX_TITLE, truncate } from "../ui/format.js";
import { Accent, Dim, KeyHints, Pointer, TextField } from "../ui/kit/index.js";
import { DeleteQuestion, failure, type Feedback, Footer, NewNoteBox, type Task, taskKeys, useFeedback } from "./actions.js";
import type { Hit } from "./fuzzy.js";
import { commandFor, FOOTER_KEYS, SEARCH_KEYS, searchCommandFor } from "./keys.js";
import { type Layout, LIST_PREVIEW_GAP, layoutFor } from "./layout.js";
import { initialState, reduce, type Search, scrollTop, shown } from "./state.js";

export interface BrowserProps {
  notes: readonly Note[];
  /** Where n and d write (#19). */
  store: Store;
  /** Set when the browser comes back after the editor: what to restore and the outcome to show. */
  resume?: Resume | undefined;
  onQuit(): void;
  /** `e`: the browser closes so the editor can have the terminal, then `browse()` opens it again. */
  onEdit(note: Note, resume: Pick<Resume, "search">): void;
}

export interface Resume {
  /** The search that was on, kept as a filter. */
  search?: Search | undefined;
  /** The note to select (the one that was edited). */
  select: string;
  feedback: Feedback;
}

/**
 * The full-screen notes browser: the list (left, or on top when narrow), a
 * preview of the selected note, one blank line, then the keys footer.
 * Navigation redraws instantly; nothing here animates.
 */
export function Browser({ notes, store, resume, onQuit, onEdit }: BrowserProps) {
  const { columns, rows } = useWindowSize();
  const layout = layoutFor(columns, rows);
  const [state, dispatch] = useReducer(reduce, notes, (notes) =>
    resume
      ? reduce(
          { ...initialState(notes), ...(resume.search ? { search: { ...resume.search, typing: false } } : {}) },
          { type: "loaded", notes, select: resume.select, rows: layout.listRows },
        )
      : initialState(notes),
  );
  const [task, setTask] = useState<Task>();
  const [feedback, setFeedback, dismiss] = useFeedback(resume?.feedback);
  const { notes: listed, hits } = shown(state);
  const selected = listed[state.selected];

  /** Runs a store write: pending (a spinner only after 150ms), then re-list, select, and ✓ or ✗. */
  const write = async (pending: string, action: () => Promise<{ done: string; select?: string }>) => {
    setTask(undefined);
    setFeedback({ state: "pending", text: pending });
    try {
      const { done, select } = await action();
      dispatch({ type: "loaded", notes: await store.list(), rows: layout.listRows, ...(select ? { select } : {}) });
      setFeedback({ state: "success", text: done });
    } catch (error) {
      setFeedback(failure(error));
    }
  };

  useInput(
    (input, key) => {
      const command = state.search?.typing ? searchCommandFor(input, key) : commandFor(input, key);
      if (!command) return;
      dismiss();
      switch (command.type) {
        case "quit":
          return onQuit();
        case "move":
          return dispatch({ type: "move", by: command.by, rows: layout.listRows });
        case "page":
          return dispatch({ type: "move", by: command.direction * layout.listRows, rows: layout.listRows });
        case "search":
        case "search-done":
          return dispatch({ type: command.type });
        case "search-clear":
          return dispatch({ type: "search-clear", rows: layout.listRows });
        case "new":
          return setTask({ kind: "new" });
        case "delete":
          return selected && setTask({ kind: "delete", note: selected });
        case "edit":
          return selected && onEdit(selected, { search: state.search });
      }
    },
    { isActive: !task && feedback.state !== "pending" },
  );

  // Re-derived on every draw, so a resize keeps the selection on screen.
  const top = scrollTop(state.top, state.selected, layout.listRows, listed.length);

  return (
    <Box flexDirection="column" paddingLeft={2} paddingTop={1} rowGap={1} height={rows}>
      <Box flexGrow={1} flexDirection={layout.kind === "split" ? "row" : "column"} columnGap={LIST_PREVIEW_GAP} rowGap={1}>
        {task?.kind === "new" ? (
          <NewNoteBox
            title={task.title}
            onTitle={(title) => setTask({ kind: "new", title })}
            onCancel={() => setTask(undefined)}
            onSave={(draft) =>
              write("Saving…", async () => {
                const note = await store.create({ ...draft, tags: [] });
                return { done: `Saved ${note.id}  ${truncate(note.title, MAX_TITLE)}`, select: note.id };
              })
            }
          />
        ) : task?.kind === "delete" ? (
          <DeleteQuestion
            note={task.note}
            onAnswer={(yes) =>
              yes
                ? write("Deleting…", async () => {
                    await store.remove(task.note.id);
                    return { done: `Deleted ${task.note.id}  ${truncate(task.note.title, MAX_TITLE)}` };
                  })
                : setTask(undefined)
            }
          />
        ) : selected ? (
          <>
            <NoteList notes={listed} hits={hits} selected={state.selected} top={top} layout={layout} />
            <Preview note={selected} hit={hits?.[state.selected]} layout={layout} />
          </>
        ) : state.notes.length > 0 && state.search ? (
          <NoMatches query={state.search.query} width={layout.previewWidth + layout.listWidth} />
        ) : (
          <Empty />
        )}
      </Box>
      {state.search && !task && feedback.state === "idle" ? (
        <SearchFooter search={state.search} onChange={(query) => dispatch({ type: "query", query })} onDone={() => dispatch({ type: "search-done" })} />
      ) : (
        <Footer feedback={feedback} keys={task ? taskKeys(task) : FOOTER_KEYS} />
      )}
    </Box>
  );
}

/** Only the rows that fit are drawn, so 1,000 notes cost the same as 20. */
function NoteList({
  notes,
  hits,
  selected,
  top,
  layout,
}: {
  notes: readonly Note[];
  hits: readonly Hit[] | undefined;
  selected: number;
  top: number;
  layout: Layout;
}) {
  const visible = notes.slice(top, top + layout.listRows);
  // Side by side the list fills its column; stacked, it's only as tall as its rows, so the preview follows right after.
  const height = layout.kind === "split" ? layout.listRows : visible.length;
  return (
    <Box flexDirection="column" width={layout.listWidth} height={height} flexShrink={0}>
      {visible.map((note, i) => {
        const focused = top + i === selected;
        const title = <Marked text={note.title} width={layout.listWidth - 2} positions={hits?.[top + i]?.title} />;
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
function Preview({ note, hit, layout }: { note: Note; hit: Hit | undefined; layout: Layout }) {
  const meta = [note.id, formatDate(note.updatedAt), ...note.tags.map((tag) => `#${tag}`)].join(" · ");
  // Where each tag's letters sit in `meta`, so matched tag letters can be marked there.
  const tagStart = Array.from(`${note.id} · ${formatDate(note.updatedAt)} · #`).length;
  const metaPositions: number[] = [];
  let offset = tagStart;
  note.tags.forEach((tag, i) => {
    for (const p of hit?.tags[i] ?? []) metaPositions.push(offset + p);
    offset += Array.from(tag).length + Array.from(" · #").length;
  });
  return (
    <Box flexDirection="column" width={layout.previewWidth} flexGrow={1} overflow="hidden">
      {/* Title and metadata never give up their line; only the body is cut to fit. */}
      <Box flexShrink={0}>
        <Text wrap="truncate">
          <Marked text={note.title} width={layout.previewWidth} positions={hit?.title} />
        </Text>
      </Box>
      <Box flexShrink={0}>
        <Text wrap="truncate">
          <Dim>
            <Marked text={meta} width={layout.previewWidth} positions={metaPositions} />
          </Dim>
        </Text>
      </Box>
      {note.body ? (
        <Box marginTop={1} flexDirection="column" flexShrink={1} overflow="hidden">
          <Text wrap="wrap">
            <Marked text={note.body} positions={hit?.body} />
          </Text>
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

/**
 * Text with the letters a search matched underlined (and in the accent when
 * colour is on), so the marks survive NO_COLOR. With `width`, the text is cut
 * to fit first.
 */
function Marked({ text, positions, width }: { text: string; positions?: readonly number[] | undefined; width?: number }) {
  const cut = width === undefined ? text : truncate(text, width);
  if (!positions?.length) return <>{cut}</>;
  const chars = Array.from(cut);
  // A cut text ends in "…", which is never part of a match.
  const end = cut === text ? chars.length : chars.length - 1;
  const marked = new Set(positions.filter((p) => p < end));
  const runs: { text: string; marked: boolean }[] = [];
  chars.forEach((ch, i) => {
    const isMarked = marked.has(i);
    const last = runs.at(-1);
    if (last && last.marked === isMarked) last.text += ch;
    else runs.push({ text: ch, marked: isMarked });
  });
  return (
    <>
      {runs.map((run, i) =>
        run.marked ? (
          <Accent key={i}>
            <Text underline>{run.text}</Text>
          </Accent>
        ) : (
          run.text
        ),
      )}
    </>
  );
}

/** The footer while searching: the query (being typed, or kept as a filter), then the keys that apply. */
function SearchFooter({ search, onChange, onDone }: { search: Search; onChange(query: string): void; onDone(): void }) {
  // The footer is always one line; a very long query is cut rather than pushing the notes up.
  return (
    <Box height={1} overflow="hidden">
      <Text>/ </Text>
      {search.typing ? (
        <>
          <TextField initial={search.query} onChange={onChange} onSubmit={onDone} />
          <Text> </Text>
          <KeyHints keys={SEARCH_KEYS} />
        </>
      ) : (
        <>
          <Text>{search.query} </Text>
          <KeyHints keys={[["esc", "clear"], ...FOOTER_KEYS]} />
        </>
      )}
    </Box>
  );
}

/** A search with no matches says so in one line, with the way back. */
function NoMatches({ query, width }: { query: string; width: number }) {
  return (
    <Text wrap="truncate">
      No notes match "{truncate(query.trim(), Math.max(8, width - 40))}". <Dim>Esc clears the search.</Dim>
    </Text>
  );
}
