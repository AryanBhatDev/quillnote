import { expect, type Locator, type Page, test } from "@playwright/test";

// The Rive hero scene: poster, loop, pause button and reduced motion.

const sceneName = /quill running in a terminal/;

function scene(page: Page) {
  const img = page.locator(".hero-screen").getByRole("img", { name: sceneName });
  return {
    img,
    canvas: img.locator("canvas"),
    poster: img.locator("svg:visible"),
    pause: page.locator(".hero-screen").getByRole("button", { name: "Pause animation" }),
    play: page.locator(".hero-screen").getByRole("button", { name: "Play animation" }),
  };
}

async function waitForLive(page: Page) {
  const { canvas, poster } = scene(page);
  await expect(page.locator(".scene-frame")).toHaveAttribute("data-scene-state", "live", { timeout: 15_000 });
  await expect(canvas).toBeVisible();
  // Once Rive has drawn, the poster is gone (it would show through the letterbox).
  await expect(poster).toHaveCount(0, { timeout: 15_000 });
}

const shot = (canvas: Locator) => canvas.screenshot({ animations: "allow" });

/** True if the canvas draws the same pixels across `ms`. */
async function holdsStill(canvas: Locator, ms = 2000) {
  // Let the button over the canvas settle (icon swap, hover), so only Rive is measured.
  await canvas.page().mouse.move(0, 0);
  await canvas.page().evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const first = await shot(canvas);
  for (let waited = 0; waited < ms; waited += 500) {
    await canvas.page().waitForTimeout(500);
    if (!(await shot(canvas)).equals(first)) return false;
  }
  return true;
}

/** Resolves once the canvas draws something new. */
async function expectMoving(canvas: Locator) {
  const first = await shot(canvas);
  await expect.poll(async () => !(await shot(canvas)).equals(first), { timeout: 10_000, intervals: [250] }).toBe(true);
}

test("the scene plays the Rive file on the viewport's artboard, loaded only from this origin", async ({
  page,
}, testInfo) => {
  const origin = new URL(testInfo.project.use.baseURL ?? "").origin;
  const foreign: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol.startsWith("http") && url.origin !== origin) foreign.push(req.url());
  });
  await page.goto("/");
  await waitForLive(page);

  const { img, canvas } = scene(page);
  const phone = testInfo.project.name.startsWith("phone");
  await expect(img).toHaveAttribute("data-artboard", phone ? "Hero Phone" : "Hero Desktop");
  await expectMoving(canvas);
  expect(foreign).toEqual([]);
});

test("the pause button freezes the loop where it is, and play resumes it", async ({ page }) => {
  await page.goto("/");
  await waitForLive(page);
  const { canvas, pause, play } = scene(page);

  await pause.click();
  await expect(play).toBeVisible();
  expect(await holdsStill(canvas)).toBe(true);

  await play.click();
  await expect(pause).toBeVisible();
  await expectMoving(canvas);
});

test("a hidden tab pauses the loop, and showing it again resumes", async ({ page }) => {
  await page.goto("/");
  await waitForLive(page);
  const { canvas } = scene(page);

  const setHidden = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);

  await setHidden(true);
  expect(await holdsStill(canvas)).toBe(true);
  await setHidden(false);
  await expectMoving(canvas);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the scene shows its final frame, still, with no pause button", async ({ page }) => {
    await page.goto("/");
    await waitForLive(page);
    const { img, canvas, pause, play } = scene(page);

    await expect(img).toHaveAttribute("data-reduced", "true");
    expect(await holdsStill(canvas, 3000)).toBe(true);
    await expect(pause).toHaveCount(0);
    await expect(play).toHaveCount(0);
  });
});

test("a theme change repaints a paused scene, and still doesn't advance it", async ({ page }, testInfo) => {
  const dark = testInfo.project.use.colorScheme === "dark";
  await page.goto("/");
  await waitForLive(page);
  const { canvas, pause, play } = scene(page);
  await pause.click();
  await expect(play).toBeVisible();
  expect(await holdsStill(canvas, 500)).toBe(true);
  const before = await shot(canvas);

  await page.emulateMedia({ colorScheme: dark ? "light" : "dark" });
  await expect.poll(async () => (await shot(canvas)).equals(before)).toBe(false);
  await page.emulateMedia({ colorScheme: dark ? "dark" : "light" });
  await page.waitForTimeout(500);
  expect(await holdsStill(canvas, 1000)).toBe(true);
});

test("the scene is drawn by a worker, which rests while the scene is scrolled out of view", async ({ page }) => {
  await page.goto("/");
  await waitForLive(page);
  expect(page.workers()).toHaveLength(1);
  const [worker] = page.workers();
  if (!worker) return;
  await worker.evaluate(() => {
    const counted = globalThis as unknown as { frames: number };
    const request = globalThis.requestAnimationFrame;
    counted.frames = 0;
    globalThis.requestAnimationFrame = (callback) => {
      counted.frames += 1;
      return request(callback);
    };
  });
  const framesIn = async (ms: number) => {
    const count = () => worker.evaluate(() => (globalThis as unknown as { frames: number }).frames);
    const before = await count();
    await page.waitForTimeout(ms);
    return (await count()) - before;
  };

  await expect.poll(() => framesIn(300)).toBeGreaterThan(0);
  await page.locator("footer").scrollIntoViewIfNeeded();
  await expect.poll(() => framesIn(300)).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => framesIn(300)).toBeGreaterThan(0);
});

test("resizing the window keeps one canvas pixel per screen pixel", async ({ page }) => {
  await page.goto("/");
  await waitForLive(page);
  const { canvas } = scene(page);
  const viewport = page.viewportSize();
  if (!viewport) return;
  const sharp = () =>
    canvas.evaluate((el: HTMLCanvasElement) => {
      const { width, height } = el.getBoundingClientRect();
      return el.width === Math.trunc(width * devicePixelRatio) && el.height === Math.trunc(height * devicePixelRatio);
    });
  await expect.poll(sharp).toBe(true);
  const before = await canvas.evaluate((el: HTMLCanvasElement) => el.width);
  await page.setViewportSize({ width: viewport.width > 768 ? 1000 : 330, height: viewport.height });
  await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width)).toBeLessThan(before);
  await expect.poll(sharp).toBe(true);
  await expectMoving(canvas);

  // A window too short for the scene hides it; it comes back at full size.
  await page.setViewportSize({ width: viewport.width, height: 400 });
  await expect(canvas).toBeHidden();
  await page.setViewportSize(viewport);
  await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width)).toBe(before);
  await expectMoving(canvas);
});

test("the placeholder stays until the worker's drawing is on the page", async ({ page }) => {
  // As in Safari: the worker says it has drawn before the page's canvas shows it.
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      override postMessage(message: unknown, options?: Transferable[] | StructuredSerializeOptions) {
        const transfer = Array.isArray(options) ? options : [];
        if (transfer.length === 0) return super.postMessage(message);
        setTimeout(() => super.postMessage(message, transfer), 1000);
        setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data: "live" })));
      }
    };
    const seen = window as unknown as { drawnWhenLive?: boolean };
    new MutationObserver(() => {
      if (seen.drawnWhenLive !== undefined || !document.querySelector("[data-scene-state=live]")) return;
      const canvas = document.querySelector<HTMLCanvasElement>(".scene-frame canvas");
      const copy = new OffscreenCanvas(8, 8).getContext("2d");
      if (canvas) copy?.drawImage(canvas, 0, 0, 8, 8);
      seen.drawnWhenLive = (copy?.getImageData(4, 4, 1, 1).data[3] ?? 0) > 0;
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-scene-state"] });
  });
  await page.goto("/");
  await waitForLive(page);
  expect(await page.evaluate(() => (window as unknown as { drawnWhenLive?: boolean }).drawnWhenLive)).toBe(true);
  await expectMoving(scene(page).canvas);
});

test("if a worker's drawing never reaches the page, the page draws the scene itself", async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class extends EventTarget {
      onmessage?: (event: MessageEvent) => void;
      postMessage(_: unknown, transfer: Transferable[] = []) {
        if (transfer.length > 0) setTimeout(() => this.onmessage?.(new MessageEvent("message", { data: "live" })));
      }
      terminate() {}
    } as unknown as typeof Worker;
  });
  await page.goto("/");
  await waitForLive(page);
  expect(page.workers()).toHaveLength(0);
  await expectMoving(scene(page).canvas);
});

test("leaving and coming back into view in one report doesn't leave the loop paused", async ({ page }) => {
  // A busy page gets both changes in one callback, oldest first.
  await page.addInitScript(() => {
    const Observer = window.IntersectionObserver;
    window.IntersectionObserver = class extends Observer {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super((entries, observer) => {
          const left = entries.map((entry) => ({ target: entry.target, isIntersecting: false }) as IntersectionObserverEntry);
          callback([...left, ...entries], observer);
        }, options);
      }
    };
  });
  await page.goto("/");
  await waitForLive(page);
  await expectMoving(scene(page).canvas);
});

/** Records whether the hero is ever empty: no poster, and nothing drawn on the canvas. */
async function watchForBlank(page: Page) {
  await page.evaluate(() => {
    const seen = window as unknown as { blankFrames: number };
    seen.blankFrames = 0;
    const probe = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
    const shows = (layer?: Element) => {
      if (!layer) return false;
      const { opacity, visibility } = getComputedStyle(layer);
      return visibility !== "hidden" && Number(opacity) > 0.05;
    };
    const look = () => {
      const [poster, scene] = document.querySelectorAll(".scene-frame .scene-layer");
      const canvas = scene?.querySelector("canvas");
      probe?.clearRect(0, 0, 1, 1);
      if (canvas?.width && canvas.height) probe?.drawImage(canvas, canvas.width >> 1, canvas.height >> 1, 1, 1, 0, 0, 1, 1);
      const drawn = (probe?.getImageData(0, 0, 1, 1).data[3] ?? 0) > 0;
      if (!shows(poster) && !(shows(scene) && drawn)) seen.blankFrames += 1;
      requestAnimationFrame(look);
    };
    look();
  });
  return () => page.evaluate(() => (window as unknown as { blankFrames: number }).blankFrames);
}

test("crossing to the other artboard shows the placeholder until it is drawn", async ({ page }, testInfo) => {
  await page.goto("/");
  await waitForLive(page);
  const blankFrames = await watchForBlank(page);
  const phone = testInfo.project.name.startsWith("phone");
  await page.setViewportSize({ width: phone ? 1000 : 700, height: 900 });
  await expect(scene(page).img).toHaveAttribute("data-artboard", phone ? "Hero Desktop" : "Hero Phone");
  await waitForLive(page);
  expect(await blankFrames()).toBe(0);
  await expect.poll(() => page.workers().length).toBe(1);
});

test("if the worker breaks while the scene plays, the placeholder covers until the page draws it", async ({ page }) => {
  await page.goto("/");
  await waitForLive(page);
  const blankFrames = await watchForBlank(page);
  await page.workers()[0]?.evaluate(() => {
    setTimeout(() => {
      throw new Error("broken");
    });
  });
  await expect.poll(() => page.workers().length).toBe(0);
  await waitForLive(page);
  expect(await blankFrames()).toBe(0);
  await expectMoving(scene(page).canvas);
});

test("if drawing breaks on the page too, the placeholder returns", async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, "OffscreenCanvas"));
  await page.goto("/");
  await waitForLive(page);
  await page.evaluate(() => {
    CanvasRenderingContext2D.prototype.save = () => {
      throw new Error("broken");
    };
  });
  await expect(page.locator(".scene-frame")).toHaveAttribute("data-scene-state", "failed");
  await expect(scene(page).poster).toHaveCount(1);
  await expect(page.locator("h1")).toBeVisible();
});

for (const [reason, breakWorker] of [
  ["can't draw from a worker", () => Reflect.deleteProperty(window, "OffscreenCanvas")],
  [
    "fails to start the worker",
    () => {
      window.Worker = class extends EventTarget {
        onerror?: (event: Event) => void;
        constructor() {
          super();
          setTimeout(() => this.onerror?.(new Event("error")));
        }
        postMessage() {}
        terminate() {}
      } as unknown as typeof Worker;
    },
  ],
] as const) {
  test(`a browser that ${reason} draws the scene on the page`, async ({ page }) => {
    await page.addInitScript(breakWorker);
    await page.goto("/");
    await waitForLive(page);
    const { canvas, pause, play } = scene(page);
    expect(page.workers()).toHaveLength(0);
    await expectMoving(canvas);
    await pause.click();
    await expect(play).toBeVisible();
    expect(await holdsStill(canvas, 1000)).toBe(true);
  });
}

test("a processor that can't run rive.wasm gets the fallback build", async ({ page }) => {
  await page.route("**/rive.wasm", (route) => route.abort());
  await page.goto("/");
  await waitForLive(page);
  await expectMoving(scene(page).canvas);
});

for (const asset of ["/cli.riv", "/rive.wasm"]) {
  test(`if ${asset} fails to load, the drawn placeholder stays`, async ({ page }, testInfo) => {
    await page.route(`**${asset}`, (route) => route.abort());
    await page.route("**/rive_fallback.wasm", (route) => route.abort());
    await page.goto("/");

    const { canvas, poster, pause } = scene(page);
    await expect(page.locator(".scene-frame")).toHaveAttribute("data-scene-state", "failed", { timeout: 15_000 });
    const phone = testInfo.project.name.startsWith("phone");
    await expect(poster).toHaveCount(1);
    await expect(poster).toHaveAttribute("viewBox", phone ? "0 0 900 1200" : "0 0 1600 900");
    await expect(canvas).toBeHidden();
    await expect(pause).toHaveCount(0);
  });
}

test("the install box works while the Rive runtime is still loading", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // The runtime never arrives.
  await page.route("**/*.wasm", () => {});
  await page.goto("/");

  await page.locator(".hero-screen").getByRole("tab", { name: "bun", exact: true }).click();
  await page.locator(".hero-screen").getByRole("button", { name: "Copy install command" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("bun add -g quillnote");
  await expect(scene(page).poster).toHaveCount(1);
});
