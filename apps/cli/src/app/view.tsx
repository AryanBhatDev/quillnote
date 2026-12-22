/** @jsxImportSource @opentui/react */
import { RGBA, type TextRenderable } from "@opentui/core";
import { extend, flushSync, useKeyboard, useRenderer, useTerminalDimensions } from "@opentui/react";
import { Component, Fragment, memo, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { QuillError } from "../errors.js";
import type { Hit } from "../fuzzy.js";
import type { Notebook, OpenNote } from "../store/notes.js";
import { displayWidth, formatDate, padEnd, SYMBOL, truncate } from "../ui/format.js";
import { type App, copiedText, type Message } from "./app.js";
import type { EditSession } from "./edit-session.js";
import { hints, press } from "./commands.js";
import { keyName } from "./keys.js";
import { GAP, type Layout, MARGIN, type Pane } from "./layout.js";
import { NoteArea, wrapFor } from "./note-area.js";
import { NotesList } from "./notes-list.js";
import { chunk, marked, styled, type Theme } from "./theme.js";

declare module "@opentui/react" {
  interface OpenTUIComponents {
    "note-area": typeof NoteArea;
  }
}
extend({ "note-area": NoteArea });

/** The whole screen: pane names over a rule, the panes, a rule, and the footer. The rule is heavy where the keys go. */
export function AppView({ app, theme, onReady, onError }: { app: App; theme: Theme; onReady(): void; onError(error: unknown): void }) {
  useSyncExternalStore(app.subscribe, app.version);
  const { width: columns, height: rows } = useTerminalDimensions();
  useLayoutEffect(() => app.resize(columns, rows), [app, columns, rows]);
  useKeyboard((event) => {
    try {
      const { context } = app;
      if (press(app, keyName(event))) event.preventDefault();
      // The next key may already be here, and has to find the text area there or gone.
      if (app.context !== context) flushSync(() => {});
    } catch (error) {
      // OpenTUI would only log it.
      onError(error);
    }
  });
  // After useKeyboard's own effect, so keys have somewhere to go.
  useEffect(onReady, [onReady]);
  const { layout, focus } = app;
  return (
    <box flexDirection="column" paddingLeft={MARGIN} width="100%" height="100%" overflow="hidden">
      <box flexDirection="row" height={1} flexShrink={0}>
        {layout.panes.map(({ pane, width }, i) => (
          <Fragment key={pane}>
            {i > 0 ? <Line height={1} theme={theme} /> : null}
            <PaneName name={NAMES[pane]} status={pane === "note" ? status(app) : ""} failed={app.session?.state === "failed"} position={position(app, pane)} focused={pane === focus} width={width} theme={theme} />
          </Fragment>
        ))}
      </box>
      <Rule layout={layout} heavy={focus} theme={theme} joint="┼" />
      <box flexDirection="row" height={layout.height} flexShrink={0} overflow="hidden">
        {layout.panes.map(({ pane, width }, i) => (
          <Fragment key={pane}>
            {i > 0 ? <Line height={layout.height} theme={theme} /> : null}
            <box width={width} height={layout.height} flexShrink={0} overflow="hidden">
              {pane === "notebooks" ? (
                <Notebooks notebooks={app.notebooks} total={app.all.length} selected={app.notebook} top={app.notebooksTop} focused={focus === pane} width={width} height={layout.height} theme={theme} />
              ) : pane === "notes" ? (
                app.listed.length > 0 ? (
                  <NotesList notes={app.listed} hits={app.search?.hits} top={app.top} selected={app.selected} focused={focus === pane} width={width} height={layout.height} theme={theme} />
                ) : (
                  <Empty lines={noNotes(app)} width={width} theme={theme} />
                )
              ) : app.editing ? (
                <NoteEditor key={editorKey(app.editing)} app={app} session={app.editing} details={app.editing.details} width={width} height={layout.height} theme={theme} />
              ) : app.opened ? (
                <NoteText app={app} opened={app.opened} hit={app.hit} scroll={app.scroll} width={width} height={layout.height} theme={theme} />
              ) : (
                <Empty lines={["No note to show.", "The note you select in the list opens here."]} width={width} theme={theme} />
              )}
            </box>
          </Fragment>
        ))}
      </box>
      <Rule layout={layout} theme={theme} joint="┴" />
      <Footer app={app} theme={theme} />
    </box>
  );
}

const NAMES: Record<Pane, string> = { notebooks: "Notebooks", notes: "Notes", note: "Note" };

const number = new Intl.NumberFormat("en-US");
const of = (at: number, count: number) => (count === 0 ? "0" : `${number.format(at)}/${number.format(count)}`);

/** Whether the note's text is on disk. Nothing, for a note that's only being read. */
function status({ session }: App): string {
  if (!session) return "";
  if (session.state === "failed") return "not saved";
  if (session.state === "pending") return "saving…";
  return session.copied ? "saved as a new note" : "saved";
}

/** A new text area for each edit, but not when a conflict gives the text another id. */
const keys = new WeakMap<EditSession, number>();
let nextKey = 0;
const editorKey = (session: EditSession) => keys.get(session) ?? (keys.set(session, ++nextKey), nextKey);

/** Where the pane is: which of how many, or for a note, the last line on screen. */
function position(app: App, pane: Pane): string {
  if (pane === "notebooks") return of(app.notebook + 1, app.notebooks.length + 1);
  if (pane === "notes") return of(app.selected + 1, app.listed.length);
  if (app.editing) return of(app.cursor.line, app.cursor.lines);
  return app.opened && app.noteLines > 0 ? of(Math.min(app.noteLines, app.scroll + app.noteRows), app.noteLines) : "";
}

const PaneName = memo(function PaneName({ name, status, failed, position, focused, width, theme }: { name: string; status: string; failed: boolean; position: string; focused: boolean; width: number; theme: Theme }) {
  const shown = truncate(name, Math.max(1, width - displayWidth(position) - 1));
  const state = status ? truncate(` · ${status}`, Math.max(0, width - displayWidth(shown) - displayWidth(position) - 1)) : "";
  const gap = " ".repeat(Math.max(0, width - displayWidth(shown + state) - displayWidth(position)));
  return <text width={width} height={1} wrapMode="none" content={styled(chunk(shown, focused ? theme.focus : theme.dim), chunk(state, failed ? theme.error : theme.dim), chunk(gap + position, focused ? theme.plain : theme.dim))} />;
});

/** The line between two panes. */
const Line = memo(function Line({ height, theme }: { height: number; theme: Theme }) {
  return <text width={GAP} height={height} content={styled(chunk(" │ \n".repeat(height).trimEnd() + " ", theme.dim))} />;
});

/** A line across the screen, joined to the ones between the panes. `heavy` is the focused pane, where it's marked. */
const Rule = memo(function Rule({ layout, heavy, theme, joint }: { layout: Layout; heavy?: Pane; theme: Theme; joint: string }) {
  return (
    <text
      width={layout.width}
      height={1}
      flexShrink={0}
      wrapMode="none"
      content={styled(
        ...layout.panes.flatMap(({ pane, width }, i) => [
          ...(i > 0 ? [chunk(`─${joint}─`, theme.dim)] : []),
          pane === heavy ? chunk("━".repeat(width), theme.focus) : chunk("─".repeat(width), theme.dim),
        ]),
      )}
    />
  );
});

interface NotebooksProps {
  notebooks: readonly Notebook[];
  total: number;
  selected: number;
  top: number;
  focused: boolean;
  width: number;
  height: number;
  theme: Theme;
}

const Notebooks = memo(function Notebooks({ notebooks, total, selected, top, focused, width, height, theme }: NotebooksProps) {
  const rows = [{ name: "All notes", depth: 0, count: total }, ...notebooks.map(({ name, depth, noteIds }) => ({ name, depth, count: noteIds.size }))];
  return (
    <box flexDirection="column" width={width}>
      {rows.slice(top, top + height).map(({ name, depth, count }, row) => {
        const isSelected = top + row === selected;
        const look = !isSelected ? theme.plain : focused ? theme.focus : theme.strong;
        const right = ` ${number.format(count)}`;
        const room = Math.max(1, width - 2 - displayWidth(right));
        // Deep notebooks keep enough room for a name.
        const left = truncate(`${"  ".repeat(Math.min(depth, Math.floor(room / 4)))}${name}`, room);
        return <text key={row} width={width} height={1} wrapMode="none" content={styled(chunk(isSelected ? "› " : "  ", look), chunk(padEnd(left, room), look), chunk(right, theme.dim))} />;
      })}
      {notebooks.length === 0 ? (
        <box paddingTop={1}>
          <Empty lines={["No notebooks yet.", "Press tab to go to your notes."]} width={width} theme={theme} />
        </box>
      ) : null}
    </box>
  );
});

/** What an empty pane is, then what to do. */
function Empty({ lines: [what, next], width, theme }: { lines: readonly [string, string]; width: number; theme: Theme }) {
  return <text width={width} wrapMode="word" content={styled(chunk(`${what}\n`, theme.plain), chunk(next, theme.dim))} />;
}

function noNotes({ search, all }: App): readonly [string, string] {
  if (search?.query.trim()) return search.done ? [`No notes match "${truncate(search.query.trim(), 40)}".`, "Press esc to clear the search."] : ["Searching…", "Press esc to stop."];
  if (all.length === 0) return ["No notes yet.", "Press n to write one."];
  return ["No notes in this notebook.", "Choose All notes to see the rest."];
}

interface NoteTextProps {
  app: App;
  opened: OpenNote | QuillError;
  hit: Hit | undefined;
  scroll: number;
  width: number;
  height: number;
  theme: Theme;
}

/** The note: a line of details, then its text, wrapped by OpenTUI. */
const NoteText = memo(function NoteText({ app, opened, hit, scroll, width, height, theme }: NoteTextProps) {
  const renderer = useRenderer();
  const text = useRef<TextRenderable>(null);
  const body = opened instanceof QuillError ? undefined : opened.body;
  // How the text wraps is known once it has been laid out, so the position in the header follows the drawing.
  useEffect(() => {
    const measure = () => {
      if (text.current) app.measured(body ? text.current.virtualLineCount : 0);
    };
    renderer.on("frame", measure);
    return () => void renderer.off("frame", measure);
  }, [app, renderer, body]);
  useLayoutEffect(() => {
    if (!text.current) return;
    text.current.scrollY = scroll;
    // Once it has a size, new text wraps at once, and the position can be in the same frame.
    if (text.current.width === width) app.measured(text.current.virtualLineCount);
  }, [app, scroll, opened, width]);

  if (opened instanceof QuillError) return <Empty lines={[opened.message, opened.hint]} width={width} theme={theme} />;
  return (
    <box flexDirection="column" width={width} height={height}>
      <Details note={opened} width={width} theme={theme} />
      <box height={1} flexShrink={0} />
      {body ? (
        <text ref={text} width={width} height={Math.max(1, height - 2)} wrapMode="word" content={hit?.body.length ? styled(...marked(body, hit.body, theme.plain, theme)) : body} />
      ) : (
        <text width={width} content={styled(chunk("No body yet. Press e to edit.", theme.dim))} />
      )}
    </box>
  );
});

/** The line over the text. When there isn't room for everything, the time goes first. */
function Details({ note: { id, updatedAt, tags }, width, theme }: { note: Omit<OpenNote, "body">; width: number; theme: Theme }) {
  const date = formatDate(updatedAt);
  const names = tags.map((tag) => `#${tag}`);
  const whole = [id, date, ...names].join(" · ");
  const details = displayWidth(whole) <= width ? whole : truncate([id, date.slice(0, 10), ...names].join(" · "), width);
  return <text width={width} height={1} flexShrink={0} wrapMode="none" content={styled(chunk(details, theme.dim))} />;
}

/** The note in the editor. The text area owns the text: nothing here reads it or draws again when it's typed in. */
const NoteEditor = memo(function NoteEditor({ app, session, details, width, height, theme }: { app: App; session: EditSession; details: Omit<OpenNote, "body">; width: number; height: number; theme: Theme }) {
  const area = useRef<NoteArea>(null);
  const title = useRef<NoteArea>(null);
  const [note] = useState(() => session.note);
  const [wrap] = useState(() => wrapFor(note.body));
  useLayoutEffect(() => {
    const mounted = area.current;
    if (!mounted || !title.current) return;
    app.attach(mounted, title.current);
    mounted.onTop = () => app.editField("title");
    mounted.onCursorChange = ({ line }) => app.cursorAt(line + 1, mounted.lineCount);
    app.cursorAt(1, mounted.lineCount);
    return () => app.detach(mounted);
  }, [app]);
  return (
    <box flexDirection="column" width={width} height={height}>
      <note-area ref={title} singleLine initialValue={note.title} placeholder={note.title} width={width} height={1} flexShrink={0} wrapMode="none" textColor={FOREGROUND} focusedTextColor={theme.focus.fg ?? FOREGROUND} backgroundColor="transparent" focusedBackgroundColor="transparent" />
      <Details note={details} width={width} theme={theme} />
      <note-area ref={area} initialValue={note.body} width={width} height={Math.max(1, height - 2)} wrapMode={wrap} textColor={FOREGROUND} focusedTextColor={FOREGROUND} backgroundColor="transparent" focusedBackgroundColor="transparent" />
    </box>
  );
});
/** The terminal's own text colour, so it can be read on a light background too. */
const FOREGROUND = RGBA.defaultForeground();

/** Two lines: what just happened, or the search and the keys that work now, with the notes folder where there's room. */
function Footer({ app, theme }: { app: App; theme: Theme }) {
  const { search, layout, location, editing } = app;
  // These stay while they're true.
  const message: Message | undefined =
    app.message ??
    (editing?.problem ? { kind: "error", text: `Not saved: ${editing.problem.message}`, hint: editing.problem.hint } : editing?.copied ? { kind: "error", ...copiedText(editing.copied, editing.id) } : undefined);
  const { width } = layout;
  // They rarely change, and measuring them takes longer than reading the note.
  const keys = JSON.stringify(hints(app));
  const lines = useMemo(() => wrapHints(JSON.parse(keys) as Hints, width, search ? 1 : 2), [keys, width, !search]);
  if (message) {
    const mark = message.kind === "done" ? chunk(`${SYMBOL.success} `, theme.done) : message.kind === "error" ? chunk(`${SYMBOL.failure} `, theme.error) : undefined;
    return (
      <box flexDirection="column" height={2} flexShrink={0}>
        <text width={width} height={1} wrapMode="none" content={styled(...(mark ? [mark] : []), chunk(truncate(message.text, width - 2), theme.plain))} />
        {message.kind === "error" ? <text width={width} height={1} wrapMode="none" content={styled(chunk(`  ${truncate(message.hint, width - 2)}`, theme.dim))} /> : null}
      </box>
    );
  }
  const last = lines.at(-1) ?? [];
  const room = width - displayWidth(last.map(([keys, word]) => `${keys} ${word}`).join(" · ")) - 3;
  const where = location && (lines.length < 2 && !search ? width : room) >= 8 ? truncate(location, lines.length < 2 && !search ? width : room) : "";
  return (
    <box flexDirection="column" height={2} flexShrink={0}>
      {search ? <SearchField app={app} query={search.query} typing={search.typing} done={search.done} width={width} theme={theme} /> : null}
      {lines.map((line, i) => {
        const atEnd = i === lines.length - 1 && where && (lines.length > 1 || search) ? " ".repeat(3 + room - displayWidth(where)) + where : "";
        return <HintLine key={i} hints={JSON.stringify(line)} end={atEnd} width={width} theme={theme} />;
      })}
      {lines.length < 2 && !search && where ? <text width={width} height={1} wrapMode="none" content={styled(chunk(where, theme.dim))} /> : null}
    </box>
  );
}

/** One line of keys. `hints` is JSON, so that a move, which rarely changes them, doesn't draw them again. */
const HintLine = memo(function HintLine({ hints, end, width, theme }: { hints: string; end: string; width: number; theme: Theme }) {
  const parts = (JSON.parse(hints) as Hints).flatMap(([keys, word], i) => [chunk(i > 0 ? " · " : "", theme.dim), chunk(keys, theme.plain), chunk(` ${word}`, theme.dim)]);
  return <text width={width} height={1} wrapMode="none" content={styled(...parts, ...(end ? [chunk(end, theme.dim)] : []))} />;
});

type Hints = ReadonlyArray<readonly [string, string]>;
/** The hints on at most `max` lines. Ones that don't fit are left out, but never the last, which is how to quit. */
function wrapHints(all: Hints, width: number, max: number): Hints[] {
  const size = (line: Hints) => displayWidth(line.map(([keys, word]) => `${keys} ${word}`).join(" · "));
  const quit = all.slice(-1);
  const lines: (readonly [string, string])[][] = [[]];
  for (const hint of all.slice(0, -1)) {
    const line = lines.at(-1)!;
    if (size([...line, hint, ...(lines.length === max ? quit : [])]) <= width) line.push(hint);
    else if (lines.length < max && line.length > 0 && size([hint, ...quit]) <= width) lines.push([hint]);
  }
  if (size([...lines.at(-1)!, ...quit]) <= width || lines.length === max) lines.at(-1)!.push(...quit);
  else lines.push([...quit]);
  return lines;
}

function SearchField({ app, query, typing, done, width, theme }: { app: App; query: string; typing: boolean; done: boolean; width: number; theme: Theme }) {
  const status = done || !query.trim() ? "" : " searching…";
  const room = Math.max(1, width - 2 - status.length);
  return (
    <box flexDirection="row" height={1} flexShrink={0}>
      <text width={2} height={1} content={styled(chunk("/ ", typing ? theme.focus : theme.dim))} />
      {typing ? (
        <input focused width={room} value={query} onInput={(value: string) => app.setQuery(value)} />
      ) : (
        <text width={room} height={1} wrapMode="none" content={truncate(query, room)} />
      )}
      {status ? <text width={status.length} height={1} content={styled(chunk(status, theme.dim))} /> : null}
    </box>
  );
}

/** Tells `onError` when drawing fails, instead of leaving a dead screen. */
export class Crash extends Component<{ onError(error: Error): void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error) {
    this.props.onError(error);
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
