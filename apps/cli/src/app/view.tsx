/** @jsxImportSource @opentui/react */
import { RGBA, type TextRenderable } from "@opentui/core";
import { extend, flushSync, useKeyboard, useRenderer, useTerminalDimensions } from "@opentui/react";
import { Component, Fragment, memo, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { QuillError } from "../errors.js";
import type { OpenNote } from "../store/notes.js";
import type { Hit } from "../store/search.js";
import { type Excerpt, marker, parseQuery, type Range } from "../store/search-text.js";
import { displayWidth, formatDate, padEnd, SYMBOL, truncate } from "../ui/format.js";
import { type App, type Message } from "./app.js";
import type { EditSession } from "./edit-session.js";
import { hints, press } from "./commands.js";
import { keyName } from "./keys.js";
import { GAP, type Layout, MARGIN, type Pane, scrollTop } from "./layout.js";
import { NoteArea, wrapFor } from "./note-area.js";
import { NotesList } from "./notes-list.js";
import { OverlayView } from "./overlay-view.js";
import { type PlaceLine, type PlaceRow, placesTop } from "./places.js";
import type { Prompt } from "./prompt.js";
import { chunk, marked, styled, type Theme, within } from "./theme.js";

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
  // Whole paths may need more lines, which the panes lend from their ends.
  const files = app.message?.kind === "files" && !app.prompt ? fileLines(app.message.files, layout.width - 2, layout.height + FOOTER - 2) : undefined;
  const options = app.prompt?.kind === "choose" ? Math.min(OPTIONS, layout.height - 3, Math.max(1, app.options.length)) : app.prompt?.kind === "confirm" ? 1 : 0;
  // A question with choices takes its lines from the panes.
  const footer = files ? Math.max(FOOTER, files.length + 1) : FOOTER + Math.max(0, options);
  const shown = Math.max(1, layout.height + FOOTER - footer);
  return (
    <box flexDirection="column" paddingLeft={MARGIN} width="100%" height="100%" overflow="hidden">
      <box flexDirection="row" height={1} flexShrink={0}>
        {layout.panes.map(({ pane, width }, i) => (
          <Fragment key={pane}>
            {i > 0 ? <Line height={1} theme={theme} /> : null}
            <PaneName name={NAMES[pane]} status={pane === "note" ? status(app) : pane === "notes" ? placeName(app, width) : ""} failed={app.session?.state === "failed"} position={position(app, pane)} focused={pane === focus} width={width} theme={theme} />
          </Fragment>
        ))}
      </box>
      <Rule layout={layout} heavy={focus} theme={theme} joint="┼" />
      <box flexDirection="row" height={layout.height + FOOTER - footer} flexShrink={0} overflow="hidden">
        {layout.panes.map(({ pane, width }, i) => (
          <Fragment key={pane}>
            {i > 0 ? <Line height={layout.height} theme={theme} /> : null}
            <box width={width} height={layout.height} flexShrink={0} overflow="hidden">
              {pane === "notebooks" ? (
                <Places places={app.places} lines={app.placeLines} selected={app.place} top={placesTop(app.placesTop, app.placeLines, app.place, shown)} focused={focus === pane} width={width} height={shown} theme={theme} />
              ) : pane === "notes" ? (
                app.listed.length > 0 ? (
                  <NotesList notes={app.listed} hits={app.search?.hits} top={scrollTop(app.top, app.selected, shown, app.listed.length)} selected={app.selected} focused={focus === pane} width={width} height={shown} theme={theme} />
                ) : (
                  <Empty lines={noNotes(app)} width={width} theme={theme} />
                )
              ) : app.editing ? (
                <NoteEditor key={editorKey(app.editing)} titleFocused={app.context === "title"} tagsFocused={app.context === "tags"} app={app} session={app.editing} details={app.editing.details} width={width} height={layout.height} theme={theme} />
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
      {app.message && files && !app.prompt ? <Files text={app.message.text} lines={files} width={layout.width} theme={theme} /> : app.prompt ? <Question app={app} prompt={app.prompt} rows={options} theme={theme} /> : <Footer app={app} theme={theme} />}
      {app.overlay ? <OverlayView key={app.overlay.kind} app={app} overlay={app.overlay} theme={theme} /> : null}
    </box>
  );
}

/** The most notebooks to choose from on screen. */
const OPTIONS = 8;
/** The lines the footer has. */
const FOOTER = 2;

/** Paths, each whole over as many lines as it takes. Ones there's no room for are counted. */
function fileLines(files: readonly string[], width: number, max: number): string[] {
  const lines: string[] = [];
  for (const [i, file] of files.entries()) {
    const own = [""];
    for (const char of file) {
      if (displayWidth(own.at(-1)! + char) > width) own.push("");
      own[own.length - 1] += char;
    }
    const last = i === files.length - 1;
    if (i > 0 && lines.length + own.length + (last ? 0 : 1) > max) return [...lines, `and ${files.length - i} more in folders named quill-unsaved-…`];
    lines.push(...own);
  }
  return lines;
}

function Files({ text, lines, width, theme }: { text: string; lines: readonly string[]; width: number; theme: Theme }) {
  return (
    <box flexDirection="column" flexShrink={0}>
      <text width={width} height={1} wrapMode="none" content={styled(chunk(`${SYMBOL.failure} `, theme.error), chunk(text, theme.plain))} />
      {lines.map((line, i) => (
        <text key={i} width={width} height={1} wrapMode="none" content={`  ${line}`} />
      ))}
    </box>
  );
}

const NAMES: Record<Pane, string> = { notebooks: "Library", notes: "Notes", note: "Note" };

const number = new Intl.NumberFormat("en-US");
const of = (at: number, count: number) => (count === 0 ? "0" : `${number.format(at)}/${number.format(count)}`);

/** Whether the note's text is on disk. Nothing, for a note that's only being read. */
function status({ session }: App): string {
  if (!session) return "";
  if (session.state === "failed") return `${SYMBOL.failure} not saved`;
  if (session.state === "pending") return "saving…";
  return session.copied ? "saved as new note" : "saved";
}

/** The chosen place, unless it's All notes. Cut at its start, because the end tells notebooks apart. */
function placeName(app: App, width: number): string {
  const place = app.places[app.place]?.place;
  if (!place || place.kind === "all") return "";
  const name = place.kind === "notebook" ? (app.notebook?.path ?? "") : place.kind === "tag" ? `#${place.tag}` : app.places[app.place]!.name;
  return endOf(name, Math.max(1, width - displayWidth(`${NAMES.notes} ·  ${position(app, "notes")}`)));
}

/** A new text area for each edit, but not when a conflict gives the text another id. */
const keys = new WeakMap<EditSession, number>();
let nextKey = 0;
const editorKey = (session: EditSession) => keys.get(session) ?? (keys.set(session, ++nextKey), nextKey);

/** Where the pane is: which of how many, or for a note, the last line on screen. */
function position(app: App, pane: Pane): string {
  if (pane === "notebooks") return of(app.place + 1, app.places.length);
  if (pane === "notes") return of(app.selected + 1, app.listed.length) + (app.search?.more ? "+" : "");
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

interface PlacesProps {
  places: readonly PlaceRow[];
  lines: readonly PlaceLine[];
  selected: number;
  top: number;
  focused: boolean;
  width: number;
  height: number;
  theme: Theme;
}

const FOLD = { open: "▾ ", folded: "▸ ", none: "  " } as const;

/** The narrowest a name gets before deeper levels stop stepping in. */
const NAME = 6;

const Places = memo(function Places({ places, lines, selected, top, focused, width, height, theme }: PlacesProps) {
  // The same for every row, so rows at one depth line up whatever their counts.
  const { count: counts, trees } = useMemo(() => ({ count: places.reduce((most, { count }) => Math.max(most, number.format(count).length), 2), trees: places.some(({ folded }) => folded !== undefined) }), [places]);
  const room = Math.max(1, width - 2 - counts - 1);
  const step = width < 20 ? 1 : 2;
  const deepest = Math.max(0, Math.floor((room - (trees ? 2 : 0) - NAME) / step));
  return (
    <box flexDirection="column" width={width}>
      {lines.slice(top, top + height).map((line, at) => {
        if ("heading" in line) return <text key={at} width={width} height={1} wrapMode="none" content={styled(chunk(truncate(`${line.heading} ${"─".repeat(Math.max(0, width - line.heading.length - 1))}`, width), theme.dim))} />;
        if ("hint" in line) return <text key={at} width={width} height={1} wrapMode="none" content={styled(chunk(truncate(`  ${line.hint}`, width), theme.dim))} />;
        const { place, name, depth, count, folded } = places[line.row]!;
        const isSelected = line.row === selected;
        const look = !isSelected ? theme.plain : focused ? theme.focus : theme.strong;
        // Room for the triangles, only when there's something to fold.
        const mark = trees && (place.kind === "notebook" || place.kind === "tag") ? FOLD[folded === undefined ? "none" : folded ? "folded" : "open"] : "";
        // There's no room for this one's own level, so say that it's deeper than it looks.
        const indent = depth <= deepest ? " ".repeat(depth * step) : `${" ".repeat(Math.max(0, deepest * step - 1))}…`;
        return (
          <box key={at} width={width} height={1} flexShrink={0}>
            <text position="absolute" left={0} width={2 + room} height={1} wrapMode="none" content={styled(chunk(isSelected ? "› " : "  ", look), chunk(truncate(`${indent}${mark}${name}`, room), look))} />
            <text position="absolute" left={Math.max(0, width - counts)} width={counts} height={1} wrapMode="none" content={styled(chunk(number.format(count).padStart(counts), theme.dim))} />
          </box>
        );
      })}
    </box>
  );
});

/** What an empty pane is, then what to do. */
function Empty({ lines: [what, next], width, theme }: { lines: readonly [string, string]; width: number; theme: Theme }) {
  return <text width={width} wrapMode="word" content={styled(chunk(`${what}\n`, theme.plain), chunk(next, theme.dim))} />;
}

function noNotes({ search, all, places, place }: App): readonly [string, string] {
  if (search?.query.trim()) {
    if (search.error) return [search.error.message, search.error.hint];
    // Until the next answer is in, this is about the last one, unless that takes long.
    if (search.slow || search.answered === undefined) return ["Searching…", "Press esc to stop."];
    return [`No notes match "${truncate(search.answered.trim(), 40)}".`, "Press esc to clear the search."];
  }
  if (places[place]?.place.kind === "trash") return ["Trash is empty.", "Notes you delete stay here for 30 days."];
  if (all.length === 0) return ["No notes yet.", "Press n to write one."];
  switch (places[place]?.place.kind) {
    case "favorites":
      return ["No favorites yet.", "Press f on a note to add it."];
    case "archive":
      return ["Nothing is archived.", "Press a on a note to put it here."];
    case "notebook":
      return ["No notes in this notebook.", "Choose All notes to see the rest."];
    default:
      return ["Every note is archived.", "Choose Archive to see them."];
  }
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
  return (
    <box flexDirection="column" width={width} height={height}>
      <Details note={opened} width={width} theme={theme} />
      {inText ? <text width={width} height={1} flexShrink={0} wrapMode="none" content={excerptLine(hit.excerpt, width, theme)} /> : <box height={1} flexShrink={0} />}
      {body ? (
        <text ref={text} width={width} height={Math.max(1, height - 2)} wrapMode="word" content={content} />
      ) : (
        <text width={width} content={styled(chunk("No body yet. Press e to edit.", theme.dim))} />
      )}
    </box>
  );
});

/** The line over the text. When there isn't room for everything, the time goes first. */
function Details({ note: { id, updatedAt, tags, notebook, favorite, pinned, archivedAt }, width, theme }: { note: Omit<OpenNote, "body">; width: number; theme: Theme }) {
  const date = formatDate(updatedAt);
  const names = [...(pinned ? ["pinned"] : []), ...(favorite ? ["favorite"] : []), ...(archivedAt ? ["archived"] : []), ...tags.map((tag) => `#${tag}`), ...(notebook ? [notebook.path] : [])];
  const whole = [id, date, ...names].join(" · ");
  const details = displayWidth(whole) <= width ? whole : truncate([id, date.slice(0, 10), ...names].join(" · "), width);
  return <text width={width} height={1} flexShrink={0} wrapMode="none" content={styled(chunk(details, theme.dim))} />;
}

/** The note in the editor. The text area owns the text: nothing here reads it or draws again when it's typed in. */
const NoteEditor = memo(function NoteEditor({ app, titleFocused, tagsFocused, session, details, width, height, theme }: { app: App; titleFocused: boolean; tagsFocused: boolean; session: EditSession; details: Omit<OpenNote, "body">; width: number; height: number; theme: Theme }) {
  const area = useRef<NoteArea>(null);
  const title = useRef<NoteArea>(null);
  const tags = useRef<NoteArea>(null);
  const [note] = useState(() => session.note);
  // Bold like a heading, and underlined like a field while the keys go there, so it doesn't take colour to see it.
  useLayoutEffect(() => {
    if (title.current) title.current.attributes = titleFocused ? theme.strong.attributes | theme.match.attributes : theme.strong.attributes;
    if (tags.current) tags.current.attributes = tagsFocused ? theme.match.attributes : theme.dim.attributes;
  }, [titleFocused, tagsFocused, theme]);
  // The id changes when a conflict puts the text into a new note.
  const before = `${details.id} · tags: `;
  const [wrap] = useState(() => wrapFor(note.body));
  useLayoutEffect(() => {
    const mounted = area.current;
    if (!mounted || !title.current || !tags.current) return;
    app.attach(mounted, title.current, tags.current);
    mounted.onTop = () => app.editField("title");
    mounted.onSelection = title.current.onSelection = tags.current.onSelection = () => app.selectionChanged();
    mounted.onCursorChange = ({ line }) => app.cursorAt(line + 1, mounted.lineCount);
    app.cursorAt(1, mounted.lineCount);
    return () => app.detach(mounted);
  }, [app]);
  return (
    <box flexDirection="column" width={width} height={height}>
      <note-area ref={title} singleLine initialValue={note.title} placeholder={note.title} width={width} height={1} flexShrink={0} wrapMode="none" textColor={FOREGROUND} focusedTextColor={theme.focus.fg ?? FOREGROUND} backgroundColor="transparent" focusedBackgroundColor="transparent" {...theme.selection} />
      <box flexDirection="row" height={1} flexShrink={0}>
        <text width={before.length} height={1} wrapMode="none" content={styled(chunk(before, theme.dim))} />
        <note-area ref={tags} singleLine initialValue={note.tags.join(", ")} placeholder="none yet" width={Math.max(1, width - before.length)} height={1} flexShrink={0} wrapMode="none" textColor={FOREGROUND} focusedTextColor={theme.focus.fg ?? FOREGROUND} backgroundColor="transparent" focusedBackgroundColor="transparent" {...theme.selection} />
      </box>
      <note-area ref={area} initialValue={note.body} width={width} height={Math.max(1, height - 2)} wrapMode={wrap} textColor={FOREGROUND} focusedTextColor={FOREGROUND} backgroundColor="transparent" focusedBackgroundColor="transparent" {...theme.selection} />
    </box>
  );
});
/** The terminal's own text colour, so it can be read on a light background too. */
const FOREGROUND = RGBA.defaultForeground();

/** A problem that's over one line of keys for as long as it lasts, because the user goes on working. */
function notice({ editing, unsaved }: App): string | undefined {
  if (editing?.copied) return `Another program ${editing.copied.why} ${editing.copied.from}. Your text is in a new note, ${editing.id}.`;
  const [first, ...more] = unsaved.filter((session) => session !== editing);
  if (!first) return undefined;
  return `${more.length ? `${more.length + 1} notes aren't` : `${truncate(first.details.title, 30)} isn't`} saved: ${first.problem?.message ?? ""}`;
}

/** A question, with the notebooks to choose from over it. The last line is the keys, or why the answer didn't work. */
function Question({ app, prompt, rows, theme }: { app: App; prompt: Prompt; rows: number; theme: Theme }) {
  const { width } = app.layout;
  const { options } = app;
  const selected = prompt.kind === "choose" ? prompt.selected : 0;
  const top = scrollTop(0, selected, rows, options.length);
  const title = truncate(prompt.title, Math.max(1, width - (prompt.kind === "confirm" ? 0 : 20)));
  const room = Math.max(1, width - displayWidth(title) - 2);
  return (
    <box flexDirection="column" flexShrink={0} width={width}>
      {prompt.kind === "choose" && rows > 0 && options.length === 0 ? <text width={width} height={1} content={styled(chunk("  No notebook has that in its name.", theme.dim))} /> : null}
      {options.slice(top, top + rows).map(({ label }, i) => (
        <text key={i} width={width} height={1} wrapMode="none" content={styled(chunk(`${top + i === selected ? "› " : "  "}${endOf(label, width - 2)}`, top + i === selected ? theme.focus : theme.plain))} />
      ))}
      {prompt.kind === "confirm" ? (
        <>
          <text width={width} height={1} wrapMode="none" content={styled(chunk(title, theme.strong))} />
          <text width={width} height={1} wrapMode="none" content={truncate(prompt.detail, width)} />
        </>
      ) : (
        <box flexDirection="row" height={1} flexShrink={0}>
          <text width={displayWidth(title) + 2} height={1} wrapMode="none" content={styled(chunk(`${title}: `, theme.strong))} />
          <input focused width={room} value={prompt.text} onInput={(text: string) => app.typeInPrompt(text)} />
        </box>
      )}
      {prompt.problem ? (
        <text width={width} height={1} wrapMode="none" content={styled(chunk(`${SYMBOL.failure} `, theme.error), chunk(truncate(prompt.problem, width - 2), theme.plain))} />
      ) : (
        <HintLine hints={JSON.stringify(wrapHints(hints(app), width, 1)[0] ?? [])} end="" width={width} theme={theme} />
      )}
    </box>
  );
}

/** A path cut at its start, because its end tells notebooks apart. */
function endOf(path: string, width: number): string {
  if (displayWidth(path) <= width) return path;
  const parts = path.split("/");
  while (parts.length > 1 && displayWidth(`…/${parts.join("/")}`) > width) parts.shift();
  return truncate(`…/${parts.join("/")}`, width);
}

/** Two lines: what just happened, or the search and the keys that work now, with the notes folder where there's room. */
function Footer({ app, theme }: { app: App; theme: Theme }) {
  const { search, layout, location, editing } = app;
  // These stay while they're true.
  const message: Message | undefined = app.message ?? (editing?.problem ? { kind: "error", text: `Not saved: ${editing.problem.message}`, hint: editing.problem.hint } : undefined);
  const problem = notice(app);
  const { width } = layout;
  // They rarely change, and measuring them takes longer than reading the note.
  const keys = JSON.stringify(hints(app));
  const lines = useMemo(() => wrapHints(JSON.parse(keys) as Hints, width, search || problem ? 1 : 2), [keys, width, !search && !problem]);
  if (message) {
    const mark = message.kind === "done" ? chunk(`${SYMBOL.success} `, theme.done) : message.kind === "error" ? chunk(`${SYMBOL.failure} `, theme.error) : undefined;
    return (
      <box flexDirection="column" height={2} flexShrink={0}>
        <text width={width} height={1} wrapMode="none" content={styled(...(mark ? [mark] : []), chunk(truncate(message.text, width - 2), theme.plain))} />
        {message.kind !== "files" && message.hint ? <text width={width} height={1} wrapMode="none" content={styled(chunk(`  ${truncate(message.hint, width - 2)}`, theme.dim))} /> : null}
      </box>
    );
  }
  if (problem) {
    return (
      <box flexDirection="column" height={2} flexShrink={0}>
        {search ? <SearchField app={app} query={search.query} typing={search.typing} slow={search.slow ?? false} width={width} theme={theme} /> : null}
        <text width={width} height={1} wrapMode="none" content={styled(chunk(`${SYMBOL.failure} `, theme.error), chunk(truncate(problem, width - 2), theme.plain))} />
        {search ? null : <HintLine hints={JSON.stringify(lines[0] ?? [])} end="" width={width} theme={theme} />}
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
        <input focused={!app.overlay} width={room} value={query} onInput={(value: string) => app.setQuery(value)} />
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
