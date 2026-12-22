import { Box, Text, useInput, useWindowSize } from "ink";
import { type ReactNode, useMemo, useReducer, useState } from "react";
import type { Copied } from "../clipboard.js";
import type { NoteSummary } from "../note.js";
import type { Notes, OpenNote } from "../store/notes.js";
import { QuillError } from "../errors.js";
import { displayWidth, formatDate, MAX_TITLE, timeAgo, truncate, wrapLines } from "../ui/format.js";
import { Accent, Dim, KeyHints, Pointer, TextField, useColorOn } from "../ui/kit/index.js";
import { DeleteQuestion, failure, type Draft, type Feedback, Footer, NewNoteBox, type Task, taskKeys, useFeedback } from "./actions.js";
import { type Hit, search as fuzzySearch } from "../fuzzy.js";
import { commandFor, FOOTER_KEYS, SEARCH_KEYS, searchCommandFor } from "./keys.js";
import { type Layout, layoutFor } from "./layout.js";
import { initialState, reduce, type Search, scrollTop, shown } from "./state.js";

export interface BrowserProps {
  notes: readonly NoteSummary[];
  /** Where the text comes from, and where n and d write. */
  store: Notes;
  /** The notes folder as the header shows it (`~/notes`), when known. */
  location?: string | undefined;
  /** `y`: puts text on the clipboard. */
  copy(text: string): Promise<Copied>;
  /** Set when the browser comes back after the editor: what to restore and the outcome to show. */
  resume?: Resume | undefined;
  onQuit(): void;
  /** `e`: the browser closes so the editor can have the terminal, then `browse()` opens it again. */
  onEdit(note: OpenNote, resume: Pick<Resume, "search">): void;
}

export interface Resume {
  /** The search that was on, kept as a filter. */
  search?: Search | undefined;
  /** The note to select (the one that was edited). */
  select: string;
  feedback: Feedback;
}

/**
 * The full-screen notes browser, drawn like the hero scene (public/cli.riv):
 * the notes folder over a rule, the list (left, or on top when narrow) with
 * each note's age, a vertical line, the preview of the selected note, a rule,
 * then the keys footer. Navigation redraws instantly; nothing here animates.
 */
export function Browser({ notes, store, location, copy, resume, onQuit, onEdit }: BrowserProps) {
  const { columns, rows } = useWindowSize();
  const layout = layoutFor(columns, rows);
  const [state, dispatch] = useReducer(reduce, notes, (notes) => {
    const initial = initialState(notes, (query) => fuzzySearch(store.each(), query));
    return resume
      ? reduce(
          { ...initial, ...(resume.search ? { search: { ...resume.search, typing: false } } : {}) },
          { type: "loaded", notes, select: resume.select, rows: layout.listRows },
        )
      : initial;
  });
  const [task, setTask] = useState<Task>();
  // A new note that couldn't be saved. The next `n` starts from it, so what was typed isn't lost.
  const [draft, setDraft] = useState<Draft>();
  const [feedback, setFeedback, dismiss] = useFeedback(resume?.feedback);
  const { notes: listed, hits } = shown(state);
  const selected = listed[state.selected];
  // Only the selected note's text is in memory. It's read again after a write, which gives a new list.
  const opened = useMemo(() => open(store, selected), [store, selected?.id, state.notes]);
  // Side by side the list fills its column; stacked, it's only as tall as its rows, and the preview gets the rest.
  const listShown = Math.min(layout.listRows, listed.length);
  const previewRows = layout.kind === "split" ? layout.previewRows : Math.max(1, layout.bodyRows - listShown - 1);
  const body = selected ? previewBody(textOf(opened), layout.previewWidth, previewRows) : undefined;
  const maxScroll = body?.maxScroll ?? 0;

  /** Runs a store write: pending (a spinner only after 150ms), then re-list, select, and ✓ or ✗. */
  const write = async (pending: string, action: () => Promise<{ done: string; select?: string }>) => {
    setTask(undefined);
    setFeedback({ state: "pending", text: pending });
    try {
      const { done, select } = await action();
      dispatch({ type: "loaded", notes: store.list(), rows: layout.listRows, ...(select ? { select } : {}) });
      setFeedback({ state: "success", text: done });
    } catch (error) {
      setFeedback(failure(error));
    }
  };

  /** `y`: the note's body (or its title, when it has none), whole, however much of it is on screen. */
  const copyNote = async (note: OpenNote) => {
    try {
      await copy(note.body || note.title);
      setFeedback({ state: "success", text: `Copied ${note.id}  ${truncate(note.title, MAX_TITLE)}` });
    } catch (error) {
      setFeedback(failure(error));
    }
  };

  /** Does `action` on the selected note as it is now, or says why its text can't be read. */
  const withText = (action: (note: OpenNote) => unknown) => {
    const current = open(store, selected);
    if (current && "error" in current) setFeedback(failure(current.error));
    else if (current) action(current);
  };

  // Always listening, because Ink gives the keyboard back to the terminal while nothing is: a key
  // typed as a question closes would be shown on the screen and lost.
  useInput(() => {});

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
        case "scroll":
          return dispatch({ type: "scroll", by: command.by, max: maxScroll });
        case "copy":
          return withText(copyNote);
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
          return withText((note) => onEdit(note, { search: state.search }));
      }
    },
    { isActive: !task && feedback.state !== "pending" },
  );

  // Re-derived on every draw, so a resize keeps the selection on screen.
  const top = scrollTop(state.top, state.selected, layout.listRows, listed.length);

  const scroll = Math.min(state.scroll, maxScroll);

  return (
    <Box flexDirection="column" paddingLeft={2} height={rows}>
      <Header location={location} count={state.notes.length} width={layout.width} />
      <Rule width={layout.width} />
      <Box height={layout.bodyRows} flexShrink={1} flexDirection="column" overflow="hidden">
        {task?.kind === "new" ? (
          <NewNoteBox
            title={task.title}
            draft={draft}
            onTitle={(title) => setTask({ kind: "new", title })}
            onCancel={() => {
              setTask(undefined);
              setDraft(undefined);
            }}
            onSave={(typed) =>
              write("Saving…", async () => {
                setDraft(typed);
                const note = store.create({ ...typed, tags: [] });
                setDraft(undefined);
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
                    store.remove(task.note.id);
                    return { done: `Deleted ${task.note.id}  ${truncate(task.note.title, MAX_TITLE)}` };
                  })
                : setTask(undefined)
            }
          />
        ) : selected && body ? (
          layout.kind === "split" ? (
            <Box flexDirection="row" columnGap={1}>
              <NoteList notes={listed} hits={hits} selected={state.selected} top={top} layout={layout} />
              <Divided rows={layout.bodyRows}>
                <Preview note={selected} hit={hits?.[state.selected]} width={layout.previewWidth} body={body} scroll={scroll} />
              </Divided>
            </Box>
          ) : (
            <Box flexDirection="column">
              <NoteList notes={listed} hits={hits} selected={state.selected} top={top} layout={layout} />
              <Rule width={layout.width} />
              <Preview note={selected} hit={hits?.[state.selected]} width={layout.previewWidth} body={body} scroll={scroll} />
            </Box>
          )
        ) : state.notes.length > 0 && state.search ? (
          <NoMatches query={state.search.query} width={layout.width} />
        ) : (
          <Empty />
        )}
      </Box>
      <Rule width={layout.width} />
      {state.search && !task && feedback.state === "idle" ? (
        <SearchFooter search={state.search} onChange={(query) => dispatch({ type: "query", query })} onDone={() => dispatch({ type: "search-done" })} />
      ) : (
        <Footer feedback={feedback} keys={task ? taskKeys(task) : footerKeys(layout.width)} />
      )}
    </Box>
  );
}

/** A note with its text, or why it can't be read: it's damaged, or another program just deleted it. */
type Opened = OpenNote | { error: unknown };

function open(store: Notes, selected: NoteSummary | undefined): Opened | undefined {
  if (!selected) return undefined;
  try {
    const note = store.get(selected.id);
    return note ?? { error: new QuillError(`The note ${selected.id} was deleted by another program.`, "Press q, then run quill again to refresh the list.") };
  } catch (error) {
    return { error };
  }
}

/** What the preview shows as the note's text. */
function textOf(opened: Opened | undefined): string {
  if (!opened) return "";
  if (!("error" in opened)) return opened.body;
  return opened.error instanceof QuillError ? `${opened.error.message}\n${opened.error.hint}` : String(opened.error);
}

/** The footer's keys, without `y copy` when they'd wrap (a long note's scroll line names it too). */
function footerKeys(width: number): ReadonlyArray<readonly [string, string]> {
  const fits = (keys: ReadonlyArray<readonly [string, string]>) => displayWidth(keys.map(([k, a]) => `${k} ${a}`).join(" · ")) <= width;
  return fits(FOOTER_KEYS) ? FOOTER_KEYS : FOOTER_KEYS.filter(([key]) => key !== "y");
}

/** The top line: where the notes live, and how many there are. */
function Header({ location, count, width }: { location: string | undefined; count: number; width: number }) {
  const right = `${count} ${count === 1 ? "note" : "notes"}`;
  const left = truncate(location ?? "quill", Math.max(1, width - displayWidth(right) - 2));
  return (
    <Box width={width} justifyContent="space-between" flexShrink={0}>
      <Dim>{left}</Dim>
      <Dim>{right}</Dim>
    </Box>
  );
}

/** A dim horizontal line across the content. */
function Rule({ width }: { width: number }) {
  return (
    <Box flexShrink={0}>
      <Dim>{"─".repeat(width)}</Dim>
    </Box>
  );
}

/** The vertical line between the list and the preview, the full height of the notes area. */
function Divided({ rows, children }: { rows: number; children: ReactNode }) {
  const color = useColorOn();
  return (
    <Box
      height={rows}
      flexGrow={1}
      borderStyle="single"
      borderTop={false}
      borderRight={false}
      borderBottom={false}
      borderDimColor={color}
      paddingLeft={2}
      overflow="hidden"
    >
      {children}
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
  notes: readonly NoteSummary[];
  hits: readonly Hit[] | undefined;
  selected: number;
  top: number;
  layout: Layout;
}) {
  const visible = notes.slice(top, top + layout.listRows);
  // Side by side the list fills its column; stacked, it's only as tall as its rows, so the preview follows right after.
  const height = layout.kind === "split" ? layout.listRows : visible.length;
  const now = Date.now();
  const ages = visible.map((note) => timeAgo(note.updatedAt, now));
  // Each note's age sits at the right edge of the list, as in the hero scene; dropped when the list is too narrow for it.
  const ageWidth = Math.max(0, ...ages.map(displayWidth));
  const showAges = ageWidth > 0 && layout.listWidth - 2 - ageWidth - 2 >= 8;
  const titleWidth = showAges ? layout.listWidth - 2 - ageWidth - 2 : layout.listWidth - 2;
  return (
    <Box flexDirection="column" width={layout.listWidth} height={height} flexShrink={0}>
      {visible.map((note, i) => {
        const focused = top + i === selected;
        const cut = truncate(note.title, titleWidth);
        const title = <Marked text={note.title} width={titleWidth} positions={hits?.[top + i]?.title} />;
        const age = ages[i] ?? "";
        return (
          <Text key={note.id} wrap="truncate">
            <Pointer focused={focused}>
              {focused ? <Text bold>{title}</Text> : title}
              {showAges ? (
                <>
                  {" ".repeat(Math.max(2, titleWidth - displayWidth(cut) + 2 + ageWidth - displayWidth(age)))}
                  {focused ? age : <Dim>{age}</Dim>}
                </>
              ) : null}
            </Pointer>
          </Text>
        );
      })}
    </Box>
  );
}

/** The preview's body, wrapped to its width, and how many lines fit under the title and metadata. */
interface PreviewBody {
  lines: ReturnType<typeof wrapLines>;
  /** Body lines on screen. When the body overflows, one row goes to the "J/K scroll" line. */
  fit: number;
  overflows: boolean;
  maxScroll: number;
}

function previewBody(text: string, width: number, rows: number): PreviewBody {
  const lines = text ? wrapLines(text, width) : [];
  const room = Math.max(0, rows - 3);
  const overflows = lines.length > room;
  const fit = overflows ? Math.max(1, room - 1) : lines.length;
  return { lines, fit, overflows, maxScroll: Math.max(0, lines.length - fit) };
}

/**
 * The selected note: title, dim metadata, a blank line, then the body. A body
 * longer than the screen scrolls with J/K (the terminal's own scrollback is
 * gone in a full-screen app), and y copies all of it.
 */
function Preview({ note, hit, width, body, scroll }: { note: NoteSummary; hit: Hit | undefined; width: number; body: PreviewBody; scroll: number }) {
  const meta = [note.id, formatDate(note.updatedAt), ...note.tags.map((tag) => `#${tag}`)].join(" · ");
  // Where each tag's letters sit in `meta`, so matched tag letters can be marked there.
  const tagStart = Array.from(`${note.id} · ${formatDate(note.updatedAt)} · #`).length;
  const metaPositions: number[] = [];
  let offset = tagStart;
  note.tags.forEach((tag, i) => {
    for (const p of hit?.tags[i] ?? []) metaPositions.push(offset + p);
    offset += Array.from(tag).length + Array.from(" · #").length;
  });
  const shown = body.lines.slice(scroll, scroll + body.fit);
  const below = body.lines.length - scroll - shown.length;
  return (
    <Box flexDirection="column" width={width} flexShrink={0}>
      <Text wrap="truncate">
        <Marked text={note.title} width={width} positions={hit?.title} />
      </Text>
      <Text wrap="truncate">
        <Dim>
          <Marked text={meta} width={width} positions={metaPositions} />
        </Dim>
      </Text>
      <Box marginTop={1} flexDirection="column">
        {body.lines.length === 0 ? (
          <Dim>No body yet. Press e to edit.</Dim>
        ) : (
          shown.map((line) => (
            <Text key={line.start} wrap="truncate">
              <Marked text={line.text} positions={linePositions(hit?.body, line.start, Array.from(line.text).length)} />
            </Text>
          ))
        )}
        {body.overflows ? (
          <Text wrap="truncate">
            <Dim>
              {scroll > 0 ? "↑ " : ""}
              {below > 0 ? `↓ ${below} more ${below === 1 ? "line" : "lines"}` : "end of note"} · J K scroll · y copy
            </Dim>
          </Text>
        ) : null}
      </Box>
    </Box>
  );
}

/** The body's match positions that fall on one wrapped line, relative to its start. */
function linePositions(positions: readonly number[] | undefined, start: number, length: number): number[] | undefined {
  if (!positions?.length) return undefined;
  return positions.filter((p) => p >= start && p < start + length).map((p) => p - start);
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
