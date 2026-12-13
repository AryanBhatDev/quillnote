import { describe, expect, it } from "vitest";
import { contrastRatio, readColorTokens } from "../src/lib/design/tokens";

const tokens = readColorTokens();
const schemes = ["dark", "light"] as const;
const surfaces = ["bg-0", "bg-1", "bg-2", "bg-3", "bg-well"];
const bodyText = ["text-1", "text-2", "text-3", "accent-text"];
const boundaries = ["edge", "accent", "success", "danger", "warning"];

function hex(name: string, scheme: (typeof schemes)[number]): string {
  const token = tokens[name];
  if (!token) throw new Error(`--${name} is not defined in globals.css`);
  return token[scheme];
}

describe("contrastRatio", () => {
  it("matches known WCAG values", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
    expect(contrastRatio("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBe(1);
  });
});

describe.each(schemes)("token contrast, %s scheme", (scheme) => {
  describe.each(surfaces)("on --%s", (surface) => {
    it.each(bodyText)("--%s is readable body text (>= 4.5:1)", (text) => {
      expect(contrastRatio(hex(text, scheme), hex(surface, scheme))).toBeGreaterThanOrEqual(4.5);
    });

    it.each(boundaries)("--%s is a visible boundary (>= 3:1)", (line) => {
      expect(contrastRatio(hex(line, scheme), hex(surface, scheme))).toBeGreaterThanOrEqual(3);
    });
  });

  it.each(["success", "danger", "warning"])("--%s-ink is readable on --%s-tint", (status) => {
    expect(contrastRatio(hex(`${status}-ink`, scheme), hex(`${status}-tint`, scheme))).toBeGreaterThanOrEqual(4.5);
  });

  it("--on-primary is readable on --primary", () => {
    expect(contrastRatio(hex("on-primary", scheme), hex("primary", scheme))).toBeGreaterThanOrEqual(4.5);
  });
});
