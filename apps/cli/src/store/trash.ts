import { QuillError } from "../errors.js";
import type { Db } from "./driver.js";
import type { Notes } from "./notes.js";

/**
 * Notes in Trash. The row stays whole, so its notebook, tags, links, marks and
 * history are still there when it's restored. Those that take a `Db` are called inside a transaction.
 *
 * A note leaves for good after 30 days, but the computer's clock can be wrong,
 * and a clock that jumps ahead must not empty Trash. So trash_clock counts the
 * time quill has seen go by: between two looks at the clock at most a week
 * counts, and a clock that's set back takes the same amount off again. A note
 * goes only when both the date and that count say 30 days. Someone who opens
 * quill rarely keeps notes longer, never shorter.
 */
const DAY = 86_400_000;
export const TRASH_DAYS = 30;
const LONGEST_STEP = 7 * DAY;

/** Looks at the clock, and returns how much time quill has seen go by, in milliseconds. */
function look(db: Db, now: Date): number {
  const last = db.get<{ seen_at: number; passed: number }>("SELECT seen_at, passed FROM trash_clock");
  const at = now.getTime();
  const passed = last ? last.passed + Math.max(-LONGEST_STEP, Math.min(LONGEST_STEP, at - last.seen_at)) : 0;
  db.run("INSERT INTO trash_clock (one, seen_at, passed) VALUES (1, ?1, ?2) ON CONFLICT DO UPDATE SET seen_at = ?1, passed = ?2", at, passed);
  return passed;
}

/** Moves these notes to Trash. One that's there already, or gone, is as the caller wants it. Returns how many moved. */
export function trash(db: Db, ids: readonly string[], now: Date): number {
  const passed = look(db, now);
  let moved = 0;
  for (const id of ids) {
    if (db.run("UPDATE notes SET trashed_at = ?, trashed_passed = ? WHERE id = ? AND trashed_at IS NULL", now.toISOString(), passed, id)) moved++;
  }
  return moved;
}

/** Brings these notes back as they were. One that isn't in Trash is left alone; one that's gone for good fails. */
export function restore(db: Db, ids: readonly string[]): void {
  for (const id of ids) {
    if (!db.run("UPDATE notes SET trashed_at = NULL, trashed_passed = NULL WHERE id = ?", id)) {
      throw new QuillError(`The note ${id} isn't in Trash any more.`, "Another program may have deleted it for good. No note was changed.");
    }
  }
}

/** The keys of notes whose 30 days are over, the oldest first. */
export function expired(db: Db, now: Date): number[] {
  const passed = look(db, now);
  // Put there by something that didn't look at the clock: its time starts now.
  db.run("UPDATE notes SET trashed_passed = ? WHERE trashed_at IS NOT NULL AND trashed_passed IS NULL", passed);
  const at = now.toISOString();
  return db
    .all<{ seq: number }>(
      // A date after now was written while the clock was wrong and says nothing, so the count decides alone.
      "SELECT seq FROM notes WHERE trashed_at IS NOT NULL AND (trashed_at <= ? OR trashed_at > ?) AND trashed_passed <= ? ORDER BY trashed_at",
      new Date(now.getTime() - TRASH_DAYS * DAY).toISOString(), at, passed - TRASH_DAYS * DAY,
    )
    .map(({ seq }) => seq);
}

/** Deletes a few at a time, so another program that wants to save never waits long. Stopped halfway, the rest is still in Trash. */
export async function deleteForever(store: Notes, ids: readonly string[]): Promise<number> {
  const AT_ONCE = 50;
  // SQLite has no queue for the write lock: a program that waits only looks now and then.
  // Without a real gap it can miss every one, and on Linux it did.
  const PAUSE_MS = 3;
  let deleted = 0;
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    deleted += store.deleteForever(ids.slice(i, i + AT_ONCE));
    if (i + AT_ONCE < ids.length) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
  return deleted;
}

export const counted = (n: number) => `${n} note${n === 1 ? "" : "s"}`;
