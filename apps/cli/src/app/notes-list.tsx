/** @jsxImportSource @opentui/react */
import { memo } from "react";
import type { Hit } from "../fuzzy.js";
import type { NoteSummary } from "../note.js";
import { displayWidth, timeAgo, truncate } from "../ui/format.js";
import { chunk, marked, styled, type Theme } from "./theme.js";

export interface NotesListProps {
  notes: readonly NoteSummary[];
  hits: readonly Hit[] | undefined;
  /** The first note on screen. */
  top: number;
  selected: number;
  focused: boolean;
  width: number;
  height: number;
  theme: Theme;
}

/** Room for the longest age ("just now"), after two spaces. */
const AGE = 10;

/**
 * The notes list: only the rows on screen exist, and moving redraws the two
 * that changed. It takes plain values and does nothing else, so that it can be
 * rewritten with OpenTUI Core alone if React turns out too slow (#33).
 */
export const NotesList = memo(function NotesList({ notes, hits, top, selected, focused, width, height, theme }: NotesListProps) {
  const now = Date.now();
  return (
    <box width={width} height={height} flexDirection="column">
      {notes.slice(top, top + height).map((note, row) => (
        <Row
          key={row}
          title={note.title}
          age={timeAgo(note.updatedAt, now)}
          positions={hits?.[top + row]?.title}
          state={top + row !== selected ? "rest" : focused ? "focused" : "selected"}
          width={width}
          theme={theme}
        />
      ))}
    </box>
  );
});

interface RowProps {
  title: string;
  age: string;
  positions: readonly number[] | undefined;
  state: "rest" | "selected" | "focused";
  width: number;
  theme: Theme;
}

const Row = memo(function Row({ title, age, positions, state, width, theme }: RowProps) {
  const showAge = width >= 24;
  const room = Math.max(1, width - 2 - (showAge ? AGE : 0));
  const cut = truncate(title, room);
  const look = state === "focused" ? theme.focus : state === "selected" ? theme.strong : theme.plain;
  // A cut title ends in "…", which is never a match.
  const last = Array.from(cut).length - (cut === title ? 0 : 1);
  const gap = " ".repeat(Math.max(0, width - 2 - displayWidth(cut) - displayWidth(age)));
  return (
    <text
      width={width}
      height={1}
      wrapMode="none"
      content={styled(
        chunk(state === "rest" ? "  " : "› ", look),
        ...marked(cut, positions?.filter((at) => at < last), look, theme),
        ...(showAge ? [chunk(gap + age, theme.dim)] : []),
      )}
    />
  );
});
