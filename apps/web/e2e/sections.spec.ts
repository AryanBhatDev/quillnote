import { expect, test } from "@playwright/test";

test("the sections below the hero come in order, each one or two screens tall", async ({ page }) => {
  await page.goto("/");
  const headings = page.getByRole("heading", { level: 2 });
  await expect(headings).toHaveText([
    /^Two questions on the first run\./,
    /^Run quill with nothing after it\./,
    /^Plain commands for scripts\./,
    /^One file in a folder you pick\./,
    /^Questions before you install\./,
    /^Install quillnote\./,
  ]);
  const tall = await page.evaluate(() =>
    [...document.querySelectorAll("main > section[id]")].map((s) => s.getBoundingClientRect().height / window.innerHeight),
  );
  for (const screens of tall) expect(screens).toBeLessThanOrEqual(2);
});

test("the notes view works from the keyboard: move, search, clear", async ({ page }) => {
  await page.goto("/");
  const list = page.getByRole("listbox", { name: "Example notes" });
  await list.scrollIntoViewIfNeeded();
  // Focus without clicking: a click selects the note under the pointer.
  await list.focus();

  await expect(page.getByRole("option", { selected: true })).toHaveText(/Groceries for Sunday/);
  await page.keyboard.press("j");
  await expect(page.getByRole("option", { selected: true })).toHaveText(/Standup: ship search/);
  await expect(page.locator("#notes-view")).toContainText("Search is merged.");

  await page.keyboard.press("/");
  const field = page.getByRole("textbox", { name: "Search the example notes" });
  await expect(field).toBeFocused();
  // Approximate matching: the title match ranks first and is selected.
  await page.keyboard.type("lisb");
  await expect(page.getByRole("option").first()).toHaveText(/Trip to Lisbon/);
  await expect(page.getByRole("option", { selected: true })).toHaveText(/Trip to Lisbon/);

  await page.keyboard.type("zzz");
  await expect(page.locator("#notes-view")).toContainText('No notes match "lisbzzz". Esc clears the search.');

  await page.keyboard.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(6);
  await expect(list).toBeFocused();
});

test("choosing a command shows its output; arrow keys move between commands", async ({ page }) => {
  await page.goto("/");
  const commands = page.getByRole("tablist", { name: "Commands" });
  const panel = page.locator("#commands").getByRole("tabpanel");
  await commands.getByRole("tab", { name: /^--json/ }).click();
  await expect(panel).toContainText('"title": "Groceries list"');

  await page.keyboard.press("ArrowDown");
  await expect(commands.getByRole("tab", { name: /^migrate/ })).toBeFocused();
  await expect(panel).toContainText("Moved 3 notes to sqlite");
});

test("a FAQ answer opens on click", async ({ page }) => {
  await page.goto("/");
  const question = page.getByText("Does it sync between computers?");
  await question.click();
  await expect(page.getByText(/^No\. Your notes are one file/)).toBeVisible();
});

test("clicking a note in the notes view selects it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("option", { name: /Gift ideas/ }).click();
  await expect(page.getByRole("option", { selected: true })).toHaveText(/Gift ideas/);
  await expect(page.locator("#notes-view")).toContainText("a fountain pen");
});

test("on touch screens every note row in the notes view is at least 44px tall", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("phone"), "touch only");
  await page.goto("/");
  const heights = await page
    .getByRole("listbox", { name: "Example notes" })
    .getByRole("option")
    .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);
});
