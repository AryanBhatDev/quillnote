/** @jsxImportSource @opentui/react */
import { memo, useMemo } from "react";
import type { Hit } from "../fuzzy.js";
import type { NoteSummary } from "../note.js";
import { displayWidth, timeAgo, truncate } from "../ui/format.js";
import { chunk, marked, styled, type Theme } from "./theme.js";

export interface NotesListProps {
  notes: readonly (NoteSummary & { pinned?: boolean })[];
  hits: readonly Hit[] | undefined;
  /** The first note on screen. */
  top: number;
  selected: number;
  focused: boolean;
  width: number;
  height: number;
  theme: Theme;
}

/** Between a title and its age. */
const SPACE = 2;

/**
 * The notes list: only the rows on screen exist, and moving rewrites the two
 * that changed, also when the list scrolls. It takes plain values and does nothing else, so that it can be
 * rewritten with OpenTUI Core alone if React turns out too slow (#33).
 */
export const NotesList = memo(function NotesList({ notes, hits, top, selected, focused, width, height, theme }: NotesListProps) {
  const now = Date.now();
  return (
    <box width={width} height={height} flexDirection="column">
      {Array.from({ length: Math.min(height, notes.length) }, (_, slot) => {
        // Each note keeps its row's element while it's on screen: scrolling by one moves the elements and rewrites one.
        const index = top + ((((slot - top) % height) + height) % height);
        const note = notes[index];
        return note ? (
          <Row
            key={slot}
            row={index - top}
            title={note.title}
            age={`${note.pinned ? "↑ " : ""}${timeAgo(note.updatedAt, now)}`}
            positions={hits?.[index]?.title}
            state={index !== selected ? "rest" : focused ? "focused" : "selected"}
            width={width}
            theme={theme}
          />
        ) : null;
      })}
    </box>
  );
});

interface RowProps {
  /** Where it is on screen, from the top of the list. */
  row: number;
  title: string;
  age: string;
  positions: readonly number[] | undefined;
  state: "rest" | "selected" | "focused";
  width: number;
  theme: Theme;
}

const Row = memo(function Row({ row, title, age, positions, state, width, theme }: RowProps) {
  // Each title has all the room its own age leaves.
  const ageWidth = width >= 24 ? displayWidth(age) + SPACE : 0;
  const content = useMemo(() => {
    const room = Math.max(1, width - 2 - ageWidth);
    const cut = truncate(title, room);
    const look = state === "focused" ? theme.focus : state === "selected" ? theme.strong : theme.plain;
    // A cut title ends in "…", which is never a match.
    const last = Array.from(cut).length - (cut === title ? 0 : 1);
    return styled(chunk(state === "rest" ? "  " : "› ", look), ...marked(cut, positions?.filter((at) => at < last), look, theme));
  }, [title, ageWidth, positions, state, width, theme]);
  const right = useMemo(() => styled(chunk(" ".repeat(SPACE) + age, theme.dim)), [age, theme]);
  // The age has a place of its own: terminals disagree on how wide some emoji are, so spaces after the title can't line it up.
  return (
    <box position="absolute" top={row} left={0} width={width} height={1}>
      <text position="absolute" left={0} width={width - ageWidth} height={1} wrapMode="none" content={content} />
      {ageWidth ? <text position="absolute" left={width - ageWidth} width={ageWidth} height={1} wrapMode="none" content={right} /> : null}
    </box>
  );
});
