import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const commands = {
  npm: "npm install -g quillnote",
  pnpm: "pnpm add -g quillnote",
  bun: "bun add -g quillnote",
} as const;

test("the install box defaults to npm and the tabs switch the command", async ({ page }) => {
  await page.goto("/");

  const tabs = page.locator(".hero-screen").getByRole("tablist", { name: "Package manager" });
  const panel = page.locator(".hero-screen").getByRole("tabpanel");

  await expect(tabs.getByRole("tab", { name: "npm", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(panel).toHaveText(commands.npm);

  for (const pm of ["pnpm", "bun", "npm"] as const) {
    await tabs.getByRole("tab", { name: pm, exact: true }).click();
    await expect(tabs.getByRole("tab", { name: pm, exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(panel).toHaveText(commands[pm]);
  }
});

test("copy puts the exact command on the clipboard and shows the check", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.clock.install();
  await page.goto("/");
  await page.locator(".hero-screen").getByRole("tab", { name: "pnpm", exact: true }).click();

  const copy = page.locator(".hero-screen").getByRole("button", { name: "Copy install command" });
  const [copyIcon, checkIcon] = [copy.locator("svg").nth(0), copy.locator("svg").nth(1)];
  await expect(checkIcon).toHaveCSS("opacity", "0");

  // Stop the page's clock, so a slow machine can't miss the moment the check shows.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60_000));
  await copy.click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(commands.pnpm);
  await expect(page.locator(".hero-screen").getByRole("status")).toHaveText("Copied");
  await expect(checkIcon).toHaveCSS("opacity", "1");
  await expect(copyIcon).toHaveCSS("opacity", "0");

  // The check holds for --dur-success (1200ms), then the copy icon returns.
  await page.clock.runFor(1100);
  await expect(checkIcon).toHaveCSS("opacity", "1");
  await page.clock.runFor(200);
  await expect(copyIcon).toHaveCSS("opacity", "1");
  await expect(checkIcon).toHaveCSS("opacity", "0");
  await expect(page.locator(".hero-screen").getByRole("status")).toHaveText("");
});

test("if the clipboard refuses, the error shows next to the command and stays until the next try", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new DOMException("Write permission denied.", "NotAllowedError")) },
    });
  });
  await page.goto("/");
  const fact = page.locator(".hero-screen").getByText(/^MIT · Node/);
  await expect(fact).toBeVisible();
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const before = await page.locator(".hero-screen").getByRole("img", { name: /quill running in a terminal/ }).boundingBox();

  await page.locator(".hero-screen").getByRole("button", { name: "Copy install command" }).click();
  const error = page.locator(".hero-screen").getByText("Couldn't copy. Select the command and copy it.");
  await expect(error).toBeVisible();
  await expect(fact).toBeHidden();
  // Longer than the success hold: an error has to be read.
  await page.waitForTimeout(1500);
  await expect(error).toBeVisible();
  // It takes the fact line's place, so nothing below moves.
  expect(await page.locator(".hero-screen").getByRole("img", { name: /quill running in a terminal/ }).boundingBox()).toEqual(before);

  await page.locator(".hero-screen").getByRole("tab", { name: "pnpm", exact: true }).click();
  await expect(error).toBeHidden();
  await expect(fact).toBeVisible();
});

test("the chosen package manager is remembered", async ({ page }) => {
  await page.goto("/");
  await page.locator(".hero-screen").getByRole("tab", { name: "bun", exact: true }).click();
  await page.reload();
  await expect(page.locator(".hero-screen").getByRole("tab", { name: "bun", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".hero-screen").getByRole("tabpanel")).toHaveText(commands.bun);
});

test("keyboard: every control is reachable with a visible focus ring, and arrows move between tabs", async ({
  page,
}) => {
  await page.goto("/");

  async function expectRing(name: string) {
    const focused = page.locator(":focus");
    await expect(focused).toHaveAccessibleName(name);
    await expect(focused).toHaveCSS("outline-style", "solid");
    await expect(focused).toHaveCSS("outline-width", "2px");
    // The ring is the accent, never the default UA colour.
    const [outline, accent] = await focused.evaluate((el) => {
      const probe = document.createElement("span");
      probe.style.color = "var(--accent)";
      el.append(probe);
      const accent = getComputedStyle(probe).color;
      probe.remove();
      return [getComputedStyle(el).outlineColor, accent];
    });
    expect(outline).toBe(accent);
  }

  await page.keyboard.press("Tab");
  await expectRing("Docs");
  await page.keyboard.press("Tab");
  await expectRing("npm");
  await page.keyboard.press("ArrowRight");
  await expectRing("pnpm");
  await expect(page.locator(".hero-screen").getByRole("tabpanel")).toHaveText(commands.pnpm);
  await page.keyboard.press("End");
  await expectRing("bun");
  await page.keyboard.press("ArrowRight");
  await expectRing("npm");

  await page.keyboard.press("Tab");
  await expectRing("Copy install command");
});

test("the hero is exactly the first screen, the scene reserves its artboard's shape, axe is clean", async ({ page }, testInfo) => {
  await page.goto("/");

  // The hero and the sticky header fill the first screen exactly; the sections start below it.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const fit = await page.evaluate(() => ({
    heroBottom: Math.round(document.querySelector(".hero-screen")!.getBoundingClientRect().bottom),
    screen: window.innerHeight,
    horizontal: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  expect(fit.heroBottom).toBe(fit.screen);
  expect(fit.horizontal).toBeLessThanOrEqual(0);

  const scene = page.locator(".hero-screen").getByRole("img", { name: /quill running in a terminal/ });
  await expect(scene).toBeVisible();
  const phone = testInfo.project.name.startsWith("phone");
  // The poster and the Rive canvas draw the same artboard, picked by viewport width.
  await expect(scene).toHaveAttribute("data-artboard", phone ? "Hero Phone" : "Hero Desktop");
  // The frame is laid out by the page, not by the artboard, so the canvas loading in shifts nothing.
  const frame = await scene.boundingBox();
  expect(frame?.height).toBeGreaterThan(240);

  // No links off the page: the site points at npm only, not the repository.
  await expect(page.locator('a[href*="github.com"]')).toHaveCount(0);

  // Audit the settled page, not a frame of the hero entrance's fade.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("a screen too short for the scene drops it rather than overflowing the hero", async ({ page }, testInfo) => {
  const { width } = testInfo.project.use.viewport ?? { width: 390 };
  await page.setViewportSize({ width, height: width > 1000 ? 600 : 560 });
  await page.goto("/");

  await expect(page.locator(".hero-screen").getByRole("img", { name: /quill running in a terminal/ })).toBeHidden();
  await expect(page.locator(".hero-screen").getByRole("button", { name: "Copy install command" })).toBeInViewport();
  // The hero's content still fits its one screen (measured after the entrance's 12px rise).
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const overflow = await page.evaluate(() => {
    const hero = document.querySelector(".hero-screen")!;
    return hero.scrollHeight - hero.clientHeight;
  });
  expect(overflow).toBeLessThanOrEqual(1);
});

test("CLS stays at or under 0.01 through load, entrance and a restored tab choice", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("quillnote:pm", "pnpm");
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean }>) {
        if (!entry.hadRecentInput) w.__cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/", { waitUntil: "load" });
  await expect(page.locator(".hero-screen").getByRole("tabpanel")).toHaveText(commands.pnpm);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000); // the entrance (600ms + 200ms delay) has finished

  const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
  expect(cls).toBeLessThanOrEqual(0.01);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the entrance fades without moving", async ({ page }) => {
    await page.goto("/");
    const names = await page.evaluate(() =>
      [...document.querySelectorAll(".hero-enter")].map((el) => getComputedStyle(el).animationName),
    );
    expect(names).toEqual(["hero-fade", "hero-fade", "hero-fade"]);
  });
});

test("with motion allowed, the entrance rises in order: top bar, copy, scene", async ({ page }) => {
  await page.goto("/");
  const timing = await page.evaluate(() =>
    [...document.querySelectorAll(".hero-enter")].map((el) => {
      const s = getComputedStyle(el);
      return `${s.animationName} ${s.animationDelay} ${s.animationDuration}`;
    }),
  );
  expect(timing).toEqual(["hero-enter 0.06s 0.6s", "hero-enter 0.12s 0.6s", "hero-enter 0.2s 0.6s"]);
});

test("shipped CSS: hover only on fine pointers, no `transition: all`", async ({ page }) => {
  await page.goto("/");
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    function walk(rules: CSSRuleList, media: string) {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule) walk(rule.cssRules, `${media} ${rule.conditionText}`);
        else if (rule instanceof CSSStyleRule) {
          if (rule.selectorText.includes(":hover") && !/pointer:\s*fine/.test(media)) {
            found.push(`hover outside (pointer: fine): ${rule.selectorText}`);
          }
          const props = rule.style.getPropertyValue("transition-property") || rule.style.getPropertyValue("transition");
          if (/(^|[\s,])all([\s,]|$)/.test(props)) found.push(`transition all: ${rule.selectorText}`);
          if (rule.cssRules?.length) walk(rule.cssRules, media);
        } else if ("cssRules" in rule && (rule as CSSGroupingRule).cssRules) {
          walk((rule as CSSGroupingRule).cssRules, media);
        }
      }
    }
    for (const sheet of document.styleSheets) walk(sheet.cssRules, "");
    return found;
  });
  expect(problems).toEqual([]);
});
