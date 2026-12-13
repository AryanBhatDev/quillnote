import { beforeEach, expect, test, vi } from "vitest";
import { getDB, insert, saveDB } from "../src/db.js";
import { getAllNotes, newNote, removeNote } from "../src/notes.js";

vi.mock("../src/db.js", () => ({
  insert: vi.fn(),
  getDB: vi.fn(),
  saveDB: vi.fn(),
}));

beforeEach(() => {
  insert.mockClear();
  getDB.mockClear();
  saveDB.mockClear();
});

test("newNote inserts data and returns it", async () => {
  const note = "Test note";
  const tags = ["tag1", "tag2"];
  const data = {
    tags,
    content: note,
    id: Date.now(),
  };
  insert.mockResolvedValue(data);

  const result = await newNote(note, tags);
  expect(result).toEqual(data);
});

test("getAllNotes returns all notes", async () => {
  const db = {
    notes: ["note1", "note2", "note3"],
  };
  getDB.mockResolvedValue(db);

  const result = await getAllNotes();
  expect(result).toEqual(db.notes);
});

test("removeNote does nothing if id is not found", async () => {
  const notes = [
    { id: 1, content: "note 1" },
    { id: 2, content: "note 2" },
    { id: 3, content: "note 3" },
  ];
  getDB.mockResolvedValue({ notes });

  const idToRemove = 4;
  const result = await removeNote(idToRemove);
  expect(result).toBeUndefined();
  expect(saveDB).not.toHaveBeenCalled();
});
