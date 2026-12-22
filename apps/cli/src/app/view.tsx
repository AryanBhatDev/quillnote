/** @jsxImportSource @opentui/react */
import type { TextRenderable } from "@opentui/core";
import { useKeyboard, useRenderer, useTerminalDimensions } from "@opentui/react";
import { Component, Fragment, memo, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { QuillError } from "../errors.js";
import type { Notebook, OpenNote } from "../store/notes.js";
import type { Hit } from "../store/search.js";
import { type Excerpt, marker, parseQuery, type Range } from "../store/search-text.js";
import { displayWidth, formatDate, padEnd, SYMBOL, truncate } from "../ui/format.js";
import type { App } from "./app.js";
import { hints, press } from "./commands.js";
import { keyName } from "./keys.js";
import { GAP, type Layout, MARGIN, type Pane } from "./layout.js";
import { NotesList } from "./notes-list.js";
import { chunk, marked, styled, type Theme, within } from "./theme.js";

/** The whole screen: pane names over a rule, the panes, a rule, and the footer. The rule is heavy where the keys go. */
export function AppView({ app, theme, onReady, onError }: { app: App; theme: Theme; onReady(): void; onError(error: unknown): void }) {
  useSyncExternalStore(app.subscribe, app.version);
  const { width: columns, height: rows } = useTerminalDimensions();
  useLayoutEffect(() => app.resize(columns, rows), [app, columns, rows]);
  useKeyboard((event) => {
    try {
      if (press(app, keyName(event))) event.preventDefault();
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
            <PaneName name={NAMES[pane]} position={position(app, pane)} focused={pane === focus} width={width} theme={theme} />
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
              ) : app.opened ? (
                <NoteText app={app} opened={app.opened} hit={app.hit} query={app.search?.answered} scroll={app.scroll} width={width} height={layout.height} theme={theme} />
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

/** Where the pane is: which of how many, or for a note, the last line on screen. */
function position(app: App, pane: Pane): string {
  if (pane === "notebooks") return of(app.notebook + 1, app.notebooks.length + 1);
  if (pane === "notes") return of(app.selected + 1, app.listed.length) + (app.search?.more ? "+" : "");
  return app.opened && app.noteLines > 0 ? of(Math.min(app.noteLines, app.scroll + app.noteRows), app.noteLines) : "";
}

const PaneName = memo(function PaneName({ name, position, focused, width, theme }: { name: string; position: string; focused: boolean; width: number; theme: Theme }) {
  const shown = truncate(name, Math.max(1, width - displayWidth(position) - 1));
  const gap = " ".repeat(Math.max(0, width - displayWidth(shown) - displayWidth(position)));
  return <text width={width} height={1} wrapMode="none" content={styled(chunk(shown, focused ? theme.focus : theme.dim), chunk(gap + position, focused ? theme.plain : theme.dim))} />;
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
  if (search?.query.trim()) {
    if (search.error) return [search.error.message, search.error.hint];
    // Until the next answer is in, this is about the last one, unless that takes long.
    if (search.slow || search.answered === undefined) return ["Searching…", "Press esc to stop."];
    return [`No notes match "${truncate(search.answered.trim(), 40)}".`, "Press esc to clear the search."];
  }
  if (all.length === 0) return ["No notes yet.", "Press n to write one."];
  return ["No notes in this notebook.", "Choose All notes to see the rest."];
}

interface NoteTextProps {
  app: App;
  opened: OpenNote | QuillError;
  hit: Hit | undefined;
  /** The query that `hit` matches. */
  query: string | undefined;
  scroll: number;
  width: number;
  height: number;
  theme: Theme;
}

/** How much of a text has its matches marked, and how many of each term. Marking all of a 100 KB note would hold up the next key. */
const MARKED = 10_000;
const EACH = 200;

/** The part of the excerpt that fits in one line, with its first match in it. */
function excerptLine({ text, matches }: Excerpt, width: number, theme: Theme) {
  const label = "Match: ";
  const room = Math.max(1, width - label.length);
  const first = matches[0]?.[0] ?? 0;
  let from = 0;
  if (first > room / 3) {
    const space = text.indexOf(" ", first - Math.floor(room / 3));
    from = space >= 0 && space < first ? space + 1 : first;
  }
  const lead = from > 0 ? "…" : "";
  const whole = lead + text.slice(from);
  const cut = truncate(whole, room);
  const moved = matches.map(([start, end]): Range => [start - from + lead.length, end - from + lead.length]);
  return styled(chunk(label, theme.dim), ...marked(cut, within(moved, whole, cut), theme.dim, theme));
}

/** The note: a line of details, then its text, wrapped by OpenTUI. While searching, the line between them shows where the text matched. */
const NoteText = memo(function NoteText({ app, opened, hit, query, scroll, width, height, theme }: NoteTextProps) {
  const renderer = useRenderer();
  const text = useRef<TextRenderable>(null);
  const body = opened instanceof QuillError ? undefined : opened.body;
  const inText = hit?.match === "text" && hit.excerpt.matches.length > 0;
  const content = useMemo(
    () => (body && inText && query ? styled(...marked(body, marker(parseQuery(query)).text(body.slice(0, MARKED), EACH), theme.plain, theme)) : (body ?? "")),
    [body, inText, query, theme],
  );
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
  const date = formatDate(opened.updatedAt);
  const tags = opened.tags.map((tag) => `#${tag}`);
  const whole = [opened.id, date, ...tags].join(" · ");
  // When there isn't room for everything, the time goes first.
  const details = displayWidth(whole) <= width ? whole : truncate([opened.id, date.slice(0, 10), ...tags].join(" · "), width);
  return (
    <box flexDirection="column" width={width} height={height}>
      <text width={width} height={1} flexShrink={0} wrapMode="none" content={styled(chunk(details, theme.dim))} />
      {inText ? <text width={width} height={1} flexShrink={0} wrapMode="none" content={excerptLine(hit.excerpt, width, theme)} /> : <box height={1} flexShrink={0} />}
      {body ? (
        <text ref={text} width={width} height={Math.max(1, height - 2)} wrapMode="word" content={content} />
      ) : (
        <text width={width} content={styled(chunk("No body yet. Press e to edit.", theme.dim))} />
      )}
    </box>
  );
});

/** Two lines: what just happened, or the search and the keys that work now, with the notes folder where there's room. */
function Footer({ app, theme }: { app: App; theme: Theme }) {
  const { message, search, layout, location } = app;
  const { width } = layout;
  // They rarely change, and measuring them takes longer than reading the note.
  const keys = JSON.stringify(hints(app));
  const lines = useMemo(() => wrapHints(JSON.parse(keys) as Hints, width, search ? 1 : 2), [keys, width, !search]);
  if (message) {
    const mark = message.kind === "done" ? chunk(`${SYMBOL.success} `, theme.done) : message.kind === "error" ? chunk(`${SYMBOL.failure} `, theme.error) : undefined;
    return (
      <box flexDirection="column" height={2} flexShrink={0}>
        <text width={width} height={1} wrapMode="none" content={styled(...(mark ? [mark] : []), chunk(truncate(message.text, width - 2), theme.plain))} />
        {message.hint ? <text width={width} height={1} wrapMode="none" content={styled(chunk(`  ${truncate(message.hint, width - 2)}`, theme.dim))} /> : null}
      </box>
    );
  }
  const last = lines.at(-1) ?? [];
  const room = width - displayWidth(last.map(([keys, word]) => `${keys} ${word}`).join(" · ")) - 3;
  const where = location && (lines.length < 2 && !search ? width : room) >= 8 ? truncate(location, lines.length < 2 && !search ? width : room) : "";
  return (
    <box flexDirection="column" height={2} flexShrink={0}>
      {search ? <SearchField app={app} query={search.query} typing={search.typing} slow={search.slow ?? false} width={width} theme={theme} /> : null}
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

function SearchField({ app, query, typing, slow, width, theme }: { app: App; query: string; typing: boolean; slow: boolean; width: number; theme: Theme }) {
  const status = slow ? " searching…" : "";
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
