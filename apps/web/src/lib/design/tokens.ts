import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The global stylesheet that holds every design token. Paths resolve from the app root. */
export const TOKENS_CSS_PATH = join(process.cwd(), "src/app/globals.css");

export function readTokensCss(): string {
  return readFileSync(TOKENS_CSS_PATH, "utf8");
}

export type SchemeColor = { light: string; dark: string };

const LIGHT_DARK_HEX =
  /--([a-z0-9-]+):\s*light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/gi;

/** Every `--name: light-dark(#light, #dark)` colour token, keyed by name without the dashes. */
export function readColorTokens(css: string = readTokensCss()): Record<string, SchemeColor> {
  const tokens: Record<string, SchemeColor> = {};
  for (const [, name, light, dark] of css.matchAll(LIGHT_DARK_HEX)) {
    if (name && light && dark) tokens[name] = { light: light.toLowerCase(), dark: dark.toLowerCase() };
  }
  return tokens;
}

/** Plain custom-property declarations (`--name: value;`), last one wins. */
export function readCustomProperties(css: string = readTokensCss()): Record<string, string> {
  const props: Record<string, string> = {};
  for (const [, name, value] of css.matchAll(/--([a-z0-9-]+):\s*([^;{}]+);/gi)) {
    if (name && value) props[name] = value.trim();
  }
  return props;
}

function relativeLuminance(hex: string): number {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  const channels = [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const [r = 0, g = 0, b = 0] = channels;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio between two opaque `#rrggbb` colours. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
