import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { SITE_URL as site, VERSIONS_URL as versions } from "./servers";

/*
 * The docs, on static exports served with the real hosting's exact-key lookup
 * (scripts/serve-export.mjs). `site` is what gets deployed. `versions` also has
 * the made-up version 99.0 from e2e/fixtures/docs, which makes 0.2 an earlier one.
 */
/** Every page address in the 0.2 docs, from the list of published addresses. */
const published = readFileSync("content/docs/urls.txt", "utf8").split("\n").filter((path) => path && !path.includes("#"));

const isPhone = () => test.info().project.name.startsWith("phone");
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const switcher = (page: Page) => page.locator("summary", { hasText: "Version" });

/** Opens the list of pages, which is folded away on phones, and returns it. */
async function pageList(page: Page) {
  if (isPhone()) await page.locator("summary", { hasText: "Pages:" }).click();
  return page.getByRole("navigation", { name: /^[\d.]+ docs$/ }).filter({ visible: true });
}

async function openSearch(page: Page) {
  await page.getByRole("button", { name: /^Search/ }).click();
  return page.getByRole("dialog", { name: /^Search the/ });
}

async function expectNoAxeViolations(page: Page) {
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

/** Collects every request the page makes that isn't answered. */
function failedRequests(page: Page) {
  const failed: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  return failed;
}

test.describe("addresses on the real hosting", () => {
  for (const path of ["/docs", "/docs/0.2", "/docs/0.2/commands", "/docs/0.2/commands/"]) {
    test(`${path} opens directly and survives a refresh`, async ({ page }) => {
      const failed = failedRequests(page);
      const title = path.includes("commands") ? "Commands" : "quillnote 0.2";
      expect((await page.goto(site + path))?.status()).toBe(200);
      await expect(h1(page)).toHaveText(title);
      expect((await page.reload())?.status()).toBe(200);
      await expect(h1(page)).toHaveText(title);
      // The page's script is running, not only its HTML.
      await expect(await openSearch(page)).toBeVisible();
      expect(failed).toEqual([]);
    });
  }

  for (const path of ["/docs/0.2/nowhere", "/docs/0.3", "/docs/99.0", "/nowhere"]) {
    test(`${path} is a 404 with a way back to the docs`, async ({ page }) => {
      expect((await page.goto(site + path))?.status()).toBe(404);
      await expect(h1(page)).toHaveText("There’s no page here.");
      await expectNoAxeViolations(page);
      await page.getByRole("link", { name: "Docs" }).click();
      await expect(h1(page)).toHaveText("quillnote 0.2");
    });
  }

  test("moving between pages doesn't reload the site, and Back returns", async ({ page }) => {
    const failed = failedRequests(page);
    await page.goto(`${site}/docs/0.2`);
    await page.evaluate(() => Object.assign(window, { sameVisit: true }));
    await (await pageList(page)).getByRole("link", { name: "Keys", exact: true }).click();
    await expect(h1(page)).toHaveText("Keys");
    await expect(page).toHaveURL(`${site}/docs/0.2/keys`);
    await expect(page).toHaveTitle("Keys · quillnote 0.2 docs");
    if (isPhone()) await expect(page.getByRole("navigation", { name: "0.2 docs" })).toBeHidden();
    expect(await page.evaluate(() => "sameVisit" in window)).toBe(true);
    await page.goBack();
    await expect(h1(page)).toHaveText("quillnote 0.2");
    expect(failed).toEqual([]);
  });

  test("the landing page links to the docs", async ({ page }) => {
    await page.goto(site);
    await page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Docs" }).click();
    await expect(h1(page)).toHaveText("quillnote 0.2");
  });
});

test("every link on every page leads somewhere", async ({ page, request }) => {
  test.skip(test.info().project.name !== "desktop-dark", "the links are the same in every project");
  test.setTimeout(180_000);
  /** Address → what's on it. */
  const seen = new Map<string, { ids: string[]; links: string[] }>();
  const broken: string[] = [];
  const external = new Map<string, string>();

  for (const start of [site, versions]) {
    const queue = [`${start}/`];
    for (let url = queue.shift(); url; url = queue.shift()) {
      if (seen.has(url)) continue;
      const response = await page.goto(url, { waitUntil: "domcontentloaded" });
      if (response?.status() !== 200) broken.push(`${url} (${response?.status()})`);
      const found = await page.evaluate(() => ({
        ids: [...document.querySelectorAll("[id]")].map((el) => el.id),
        links: [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].map((a) => a.href),
      }));
      seen.set(url, found);
      for (const link of found.links) {
        const target = link.split("#")[0]!;
        if (link.startsWith(start)) queue.push(target);
        else external.set(target, url);
      }
    }
  }
  for (const [url, { links }] of seen) {
    for (const link of links) {
      const [target = "", id] = link.split("#");
      if (id && seen.has(target) && !seen.get(target)!.ids.includes(decodeURIComponent(id))) broken.push(`${url} → ${link}`);
    }
  }
  expect(broken).toEqual([]);
  // Every published page can be reached by following links.
  expect([...seen.keys()].filter((url) => url.startsWith(`${site}/docs/`)).sort()).toEqual(published.map((path) => site + path).sort());

  // Other sites: only a clear "not there" is a failure, so the tests still pass offline or behind a rate limit.
  expect(external.size).toBeGreaterThan(0);
  for (const [url, from] of external) {
    const status = await request.get(url, { timeout: 15_000 }).then((r) => r.status(), () => undefined);
    if (status === undefined || status >= 400) test.info().annotations.push({ type: "unchecked link", description: `${url} (${status ?? "no answer"})` });
    expect([404, 410], `${url}, linked from ${from}`).not.toContain(status);
  }
});

test.describe("search", () => {
  test("works from the keyboard: open, type, choose, land on the section", async ({ page }) => {
    await page.goto(`${site}/docs/0.2/keys`);
    await page.locator("html").press("Control+k");
    const field = page.getByRole("textbox", { name: "Search the 0.2 docs" });
    await expect(field).toBeFocused();

    await page.keyboard.type("exit codes");
    const results = page.getByRole("list", { name: "Results" }).getByRole("link");
    await expect(results.first()).toContainText("Exit codes in Output and exit codes");
    await expect(page.getByRole("status").filter({ hasText: /results?$/ })).toHaveCount(1);

    await page.keyboard.press("ArrowDown");
    await expect(results.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(results.nth(1)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(field).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${site}/docs/0.2/output#exit-codes`);
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByRole("heading", { name: "Exit codes", exact: true })).toBeInViewport();
  });

  test("Esc closes it and gives focus back; nothing found is said plainly", async ({ page }) => {
    await page.goto(`${site}/docs/0.2`);
    const button = page.getByRole("button", { name: /^Search/ });
    await button.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.type("zebra");
    await expect(page.getByText("Nothing in the 0.2 docs matches “zebra”.")).toBeVisible();
    await expectNoAxeViolations(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(button).toBeFocused();
  });

  test("a failed load says so and can be tried again", async ({ page }) => {
    await page.goto(`${site}/docs/0.2`);
    await page.route("**/search.json", (route) => route.abort());
    const dialog = await openSearch(page);
    await expect(dialog.getByRole("alert")).toContainText("Search didn’t load.");
    await page.unroute("**/search.json");
    await dialog.getByRole("button", { name: "Try again" }).click();
    await dialog.getByRole("textbox").fill("tags");
    await expect(dialog.getByRole("link").first()).toBeVisible();
  });

  test("each version searches only its own pages", async ({ page }) => {
    await page.goto(`${versions}/docs/99.0`);
    await (await openSearch(page)).getByRole("textbox").fill("zebra");
    await expect(page.getByRole("list", { name: "Results" }).getByRole("link")).toHaveCount(1);

    await page.goto(`${versions}/docs/0.2`);
    const dialog = await openSearch(page);
    await dialog.getByRole("textbox").fill("zebra");
    await expect(dialog.getByText("Nothing in the 0.2 docs matches “zebra”.")).toBeVisible();
    await dialog.getByRole("textbox").fill("commands");
    await expect(dialog.getByRole("link").first()).toBeVisible();
    for (const link of await dialog.getByRole("link").all()) await expect(link).toHaveAttribute("href", /^\/docs\/0\.2/);
  });
});

test.describe("versions", () => {
  test("0.2 is the latest on the site, so it carries no notice", async ({ page }) => {
    await page.goto(`${site}/docs/0.2/commands`);
    await expect(page.getByRole("note", { name: "Earlier version" })).toHaveCount(0);
    await switcher(page).click();
    await expect(page.getByRole("list", { name: "Versions" }).getByRole("link")).toHaveText(["0.2Latest"]);
    await expectNoAxeViolations(page);
  });

  test("an earlier version says so and links to the same page in the latest", async ({ page }) => {
    await page.goto(`${versions}/docs/0.2/commands`);
    const notice = page.getByRole("note", { name: "Earlier version" });
    await expect(notice).toContainText("These docs are for quillnote 0.2, an earlier version.");
    await expectNoAxeViolations(page);
    await notice.getByRole("link", { name: "Read this page for 99.0, the latest version" }).click();
    await expect(page).toHaveURL(`${versions}/docs/99.0/commands`);
    await expect(h1(page)).toHaveText("Commands");
    await expect(page.getByRole("note", { name: "Earlier version" })).toHaveCount(0);
  });

  test("a page the latest version doesn't have leads to its overview", async ({ page }) => {
    await page.goto(`${versions}/docs/0.2/keys`);
    await page.getByRole("link", { name: "Go to the docs for 99.0, the latest version" }).click();
    await expect(page).toHaveURL(`${versions}/docs/99.0`);
  });

  test("every page of an earlier version has the notice", async ({ request }) => {
    test.skip(test.info().project.name !== "desktop-dark", "the pages are the same in every project");
    expect(published).toHaveLength(17);
    for (const path of published) expect(await (await request.get(versions + path)).text(), path).toContain("an earlier version.");
  });

  test("switching keeps the matching page, by keyboard, both ways", async ({ page }) => {
    await page.goto(`${versions}/docs/0.2/quick-start`);
    await switcher(page).focus();
    await page.keyboard.press("Enter");
    const list = page.getByRole("list", { name: "Versions" });
    await expect(list.getByRole("link")).toHaveText(["99.0Latest", "0.2Earlier version"]);
    await expect(list.getByRole("link", { name: /^0\.2/ })).toHaveAttribute("aria-current", "true");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${versions}/docs/99.0/quick-start`);

    await switcher(page).click();
    await list.getByRole("link", { name: /^0\.2/ }).click();
    await expect(page).toHaveURL(`${versions}/docs/0.2/quick-start`);
  });

  test("the switcher says when a version has no such page; Esc closes it", async ({ page }) => {
    await page.goto(`${versions}/docs/99.0/fixture-only`);
    await switcher(page).click();
    const list = page.getByRole("list", { name: "Versions" });
    await expect(list.getByRole("link", { name: /^0\.2/ })).toContainText("No such page, opens its overview");
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(switcher(page)).toBeFocused();
    await switcher(page).click();
    await list.getByRole("link", { name: /^0\.2/ }).click();
    await expect(page).toHaveURL(`${versions}/docs/0.2`);
  });

  test("/docs shows the latest version", async ({ page }) => {
    await page.goto(`${versions}/docs`);
    await expect(h1(page)).toHaveText("Fixture 99.0");
  });
});

test.describe("reading", () => {
  const pages = ["", "/quick-start", "/commands", "/fix-a-problem", "/output", "/notes"];

  test("no accessibility violations", async ({ page }) => {
    for (const path of pages) {
      await page.goto(`${site}/docs/0.2${path}`);
      await expectNoAxeViolations(page);
    }
  });

  test("no page scrolls sideways, down to 320px", async ({ page }) => {
    test.skip(!isPhone(), "phone widths");
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of published) {
        await page.goto(site + path);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
      }
    }
  });

  test("on phones the page list, sections and search results are easy to tap", async ({ page }) => {
    test.skip(!isPhone(), "touch only");
    await page.goto(`${site}/docs/0.2/commands`);
    const list = await pageList(page);
    await page.locator("summary", { hasText: "On this page" }).click();
    const rows = [
      ...(await list.getByRole("link").all()),
      ...(await page.locator("summary").filter({ visible: true }).all()).slice(1),
      ...(await page.locator("article details").getByRole("link").all()),
    ];
    expect(rows.length).toBeGreaterThan(20);
    for (const row of rows) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    const dialog = await openSearch(page);
    await dialog.getByRole("textbox").fill("notes");
    await expect(dialog.getByRole("link")).toHaveCount(10);
    for (const row of await dialog.getByRole("link").all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test("the first Tab offers to skip to the text", async ({ page }) => {
    await page.goto(`${site}/docs/0.2/notes`);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to the text" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
  });

  test("the page list marks where you are", async ({ page }) => {
    await page.goto(`${site}/docs/0.2/storage`);
    await expect((await pageList(page)).locator('[aria-current="page"]')).toHaveText("Where notes live");
  });

  test("copying an example takes the commands without the prompt or output", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(`${site}/docs/0.2/quick-start-scripts`);
    await page.getByRole("button", { name: "Copy the commands" }).first().click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("quill find milk\nquill show k3f");
  });

  test("it reads without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${versions}/docs/0.2/commands`);
    await switcher(page).click();
    await page.getByRole("list", { name: "Versions" }).getByRole("link", { name: /^99\.0/ }).click();
    await expect(h1(page)).toHaveText("Commands");
    await context.close();
  });
});
