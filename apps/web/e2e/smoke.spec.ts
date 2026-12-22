import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readColorTokens } from "../src/lib/design/tokens";

const tokens = readColorTokens();

function rgb(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 0xff}, ${(n >> 8) & 0xff}, ${n & 0xff})`;
}

test("the page shows the headline in the system colour scheme", async ({ page }, testInfo) => {
  await page.goto("/");

  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toContainText("Notes for your terminal.");

  // Dark or light follows the system setting, painted from the --bg-0 token.
  const scheme = testInfo.project.use.colorScheme === "light" ? "light" : "dark";
  const bg0 = tokens["bg-0"];
  if (!bg0) throw new Error("--bg-0 missing");
  await expect(page.locator("html")).toHaveCSS("background-color", rgb(bg0[scheme]));
  await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute("content", /^#[0-9a-f]{6}$/);

  // Geist is the face actually in use, not a fallback.
  const loadedFaces = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family);
  });
  expect(loadedFaces.join(" ")).toMatch(/Geist/i);
  // Each pair of faces is followed straight away by its metric-matched fallback, so a slow font load doesn't shift text.
  await expect(heading).toHaveCSS("font-family", /^"?GeistSansLatin"?, "?GeistSans"?, "?GeistSans Fallback"?,/i);
  await expect(page.locator("code").first()).toHaveCSS(
    "font-family",
    /^"?GeistMonoLatin"?, "?GeistMono"?, "?Geist Mono Fallback"?,/i,
  );

  // The page scrolls down, never sideways.
  const horizontal = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // ≤ 0: the reserved scrollbar gutter can make the page narrower than the viewport.
  expect(horizontal).toBeLessThanOrEqual(0);

  // Audit the settled page, not a frame of the hero entrance's fade.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("the page needs only the small Latin fonts; other characters still get Geist", async ({ page }) => {
  await page.goto("/");
  const loaded = () =>
    page.evaluate(async () => {
      await document.fonts.ready;
      const families = [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replaceAll('"', ""));
      // The fallbacks are fonts already on the computer.
      return families.filter((name) => !name.endsWith("Fallback")).sort();
    });
  expect(await loaded()).toEqual(["GeistMonoLatin", "GeistSansLatin"]);

  // Polish and Czech letters are in the full files only.
  await page.locator("h1").evaluate((h1) => h1.append(" Łódź, Dvořák"));
  await expect.poll(loaded).toContain("GeistSans");
});
