// The hero scene's decisions, separate from the Rive runtime: which artboard a
// viewport gets, and whether the loop should be running. Values come from
// docs/design/direction.md ("The one-screen hero plan") and the #25 notes.
import { describe, expect, it } from "vitest";
import { artboardFor, sceneShouldRun } from "../src/lib/scene/hero-scene";

describe("artboardFor", () => {
  it("gives phones the portrait artboard and tablets and up the desktop one", () => {
    expect(artboardFor(390)).toBe("Hero Phone");
    expect(artboardFor(767)).toBe("Hero Phone");
    expect(artboardFor(768)).toBe("Hero Desktop");
    expect(artboardFor(1440)).toBe("Hero Desktop");
  });
});

describe("sceneShouldRun", () => {
  const visible = { hidden: false, offscreen: false, paused: false, reduced: false };

  it("runs when visible, on screen, not paused and motion is allowed", () => {
    expect(sceneShouldRun(visible)).toBe(true);
  });

  it.each([
    ["the tab is hidden", { hidden: true }],
    ["the scene is off-screen", { offscreen: true }],
    ["the visitor pressed pause", { paused: true }],
    ["the visitor prefers reduced motion", { reduced: true }],
  ])("stops when %s", (_, change) => {
    expect(sceneShouldRun({ ...visible, ...change })).toBe(false);
  });
});
