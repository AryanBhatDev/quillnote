import { describe, expect, it } from "vitest";
import { commandScenarios } from "./command-scenarios.js";
import { quill, tempDir } from "./helpers.js";
import { runScenarios } from "./scenarios.js";

runScenarios(commandScenarios);

describe("text that looks like a number", () => {
  it.each(["5918e3", "1.50", "0x12", "1e400", "007"])("%s stays as it was typed", async (typed) => {
    const dir = await tempDir();
    const options = { env: { NOTE_DIR: dir } };
    expect((await quill(["new", typed], options)).code).toBe(0);
    const [note] = JSON.parse((await quill(["list", "--json"], options)).stdout);
    expect(note.title).toBe(typed);
    expect(JSON.parse((await quill(["find", typed, "--json"], options)).stdout)).toHaveLength(1);
    expect((await quill(["show", typed], options)).stderr).toContain(`No note has the id "${typed}".`);
  });
});
