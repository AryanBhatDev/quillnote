import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { openSaver } from "../src/store/saver.js";
import { tempDir } from "./helpers.js";

it.each([
  ["can't start", "missing.js", undefined],
  ["breaks", "broken.js", `throw new Error("broken")`],
  ["ends by itself", "gone.js", `self.onmessage = () => process.exit(0)`],
])("a save fails when its thread %s, and closing doesn't wait for it", async (_, name, code) => {
  const dir = await tempDir();
  if (code) await Bun.write(join(dir, name), code);
  process.env.QUILL_SAVE_WORKER = join(dir, name);
  onTestFinished(() => void delete process.env.QUILL_SAVE_WORKER);
  const saver = openSaver(dir);
  for (let i = 0; i < 2; i++) await expect(saver.save({ id: "n00001", revision: 1 }, { title: "T", body: "", tags: [] })).rejects.toThrow("Saving stopped");
  await saver.close();
});
