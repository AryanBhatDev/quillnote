import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { quill, tempDir } from "./helpers.js";
import { KEY, terminal } from "./terminal.js";

/** A HOME whose config points at ~/Notes, so no setup runs. */
async function configuredHome(): Promise<string> {
  const home = await tempDir();
  await quill(["config", "--dir", join(home, "Notes")], { home });
  return home;
}

const titles = async (home: string) =>
  JSON.parse((await quill(["list", "--json"], { home })).stdout).map((n: { title: string }) => n.title);

describe("quill new with no text on a terminal", () => {
  it("asks for a title and a body, then saves the note", async () => {
    const home = await configuredHome();
    const t = await terminal(["new", "-t", "Home"], { home });

    await t.waitFor("Title");
    await t.press("Groceries 🛒", KEY.enter);
    await t.waitFor("Body (optional)");
    await t.press("milk, eggs", KEY.enter);
    const result = await t.result;

    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/^ {2}✓ Saved [a-z0-9]{6} {2}Groceries 🛒\n$/);
    const [note] = JSON.parse((await quill(["list", "--json"], { home })).stdout);
    expect(note).toMatchObject({ title: "Groceries 🛒", body: "milk, eggs", tags: ["home"] });
  });

  it("an empty title is an inline error; typing one recovers", async () => {
    const home = await configuredHome();
    const t = await terminal(["new"], { home });

    await t.waitFor("Title");
    await t.press(KEY.enter);
    const screen = await t.waitFor("✗ A note needs a title.");
    expect(screen).toContain("Type one, or press Ctrl+C to quit.");
    await t.press("Call mum", KEY.enter);
    await t.waitFor("Body (optional)");
    await t.press(KEY.enter);

    expect((await t.result).code).toBe(0);
    expect(await titles(home)).toEqual(["Call mum"]);
  });

  it("Ctrl+C saves nothing", async () => {
    const home = await configuredHome();
    const t = await terminal(["new"], { home });
    await t.waitFor("Title");
    await t.press("Half a thought", KEY.ctrlC);
    const result = await t.result;

    expect(result.code).toBe(130);
    expect(result.stderr).toBe("  Nothing saved.\n");
    expect(await titles(home)).toEqual([]);
  });
});

describe("quill rm on a terminal", () => {
  async function withNote() {
    const home = await configuredHome();
    const saved = await quill(["new", "Groceries"], { home });
    const id = /Saved ([a-z0-9]{6})/.exec(saved.stdout)?.[1] ?? "";
    return { home, id };
  }

  it("confirms with the note's title, the consequence and the verb; Cancel is focused first", async () => {
    const { home, id } = await withNote();
    const t = await terminal(["rm", id], { home });

    const screen = await t.waitFor('Delete "Groceries"?');
    expect(screen).toContain("You can restore it for 30 days.");
    expect(screen).toContain("  Delete note");
    expect(screen).toContain("› Cancel");
    await t.press(KEY.enter);
    const result = await t.result;

    expect(result.code).toBe(0);
    expect(result.stdout).toBe("  Nothing deleted.\n");
    expect(await titles(home)).toEqual(["Groceries"]);
  });

  it("choosing Delete note deletes it", async () => {
    const { home, id } = await withNote();
    const t = await terminal(["rm", id], { home });

    await t.waitFor('Delete "Groceries"?');
    await t.press(KEY.up, KEY.enter);
    const result = await t.result;

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(`  ✓ Deleted ${id}  Groceries\n  It's in Trash for 30 days. Run quill trash restore ${id} to bring it back.\n`);
    expect(await titles(home)).toEqual([]);
  });

  it("y answers directly; Ctrl+C keeps the note", async () => {
    const { home, id } = await withNote();
    const cancelled = await terminal(["rm", id], { home });
    await cancelled.waitFor('Delete "Groceries"?');
    await cancelled.press(KEY.ctrlC);
    expect((await cancelled.result).code).toBe(130);
    expect(await titles(home)).toEqual(["Groceries"]);

    const yes = await terminal(["rm", id], { home });
    await yes.waitFor('Delete "Groceries"?');
    await yes.press("y");
    expect((await yes.result).code).toBe(0);
    expect(await titles(home)).toEqual([]);
  });
});
