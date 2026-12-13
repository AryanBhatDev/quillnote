import { describe, expect, it } from "vitest";
import { dur, ease, pressScale, spring, stagger } from "../src/lib/design/motion";
import { readCustomProperties } from "../src/lib/design/tokens";

const css = readCustomProperties();

function cssBezier(name: string): number[] {
  const match = css[name]?.match(/^cubic-bezier\(([^)]+)\)$/);
  if (!match?.[1]) throw new Error(`--${name} is not a cubic-bezier() in globals.css`);
  return match[1].split(",").map(Number);
}

function cssMs(name: string): number {
  const match = css[name]?.match(/^(\d+(?:\.\d+)?)ms$/);
  if (!match?.[1]) throw new Error(`--${name} is not a ms duration in globals.css`);
  return Number(match[1]);
}

describe("motion tokens: CSS and TS agree", () => {
  it("easing curves match", () => {
    expect(ease.out).toEqual(cssBezier("ease-out"));
    expect(ease.inOut).toEqual(cssBezier("ease-in-out"));
    expect(ease.drawer).toEqual(cssBezier("ease-drawer"));
    expect(css["ease-hover"]).toBe("ease");
  });

  it("every CSS duration has a matching TS value in ms", () => {
    const cssDurations = Object.keys(css).filter((name) => name.startsWith("dur-"));
    expect(cssDurations.length).toBeGreaterThan(0);
    const fromCss = Object.fromEntries(cssDurations.map((name) => [name.slice(4), cssMs(name)]));
    const fromTs = Object.fromEntries(
      Object.entries(dur).map(([key, ms]) => [key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), ms]),
    );
    expect(fromTs).toEqual(fromCss);
  });

  it("stagger and press scales match", () => {
    expect(stagger).toBe(cssMs("stagger"));
    expect(pressScale.button).toBe(Number(css["press-scale"]));
    expect(pressScale.card).toBe(Number(css["press-scale-card"]));
  });

  it("the layout spring is bounce-free (DESIGN-DIRECTIONS.md §3.7)", () => {
    expect(spring.layout).toEqual({ type: "spring", duration: 0.35, bounce: 0 });
  });
});

describe("motion tokens: known values from DESIGN-DIRECTIONS.md §3.7", () => {
  it("pins the curves and key durations", () => {
    expect(ease.out).toEqual([0.23, 1, 0.32, 1]);
    expect(ease.inOut).toEqual([0.77, 0, 0.175, 1]);
    expect(ease.drawer).toEqual([0.32, 0.72, 0, 1]);
    expect(dur).toMatchObject({ hover: 120, pop: 180, enter: 220, success: 1200, reveal: 600 });
  });
});
