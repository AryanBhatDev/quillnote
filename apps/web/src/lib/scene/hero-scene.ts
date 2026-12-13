/**
 * The hero scene's contract with `public/cli.riv` (#25) and the rules for
 * when its loop runs (docs/design/direction.md, Motion). Kept free of the
 * Rive runtime so it can be unit-tested.
 */

export const SCENE_SRC = "/cli.riv";
/** Self-hosted copy of the runtime's wasm (scripts/copy-rive-wasm.mjs), so nothing loads from a CDN. */
export const RIVE_WASM_URL = "/rive.wasm";
export const RIVE_WASM_FALLBACK_URL = "/rive_fallback.wasm";
export const STATE_MACHINE = "Hero";

/** Matches Tailwind's `md` breakpoint, where the placeholder swaps SVGs too. */
export const DESKTOP_MIN_WIDTH = 768;
export const DESKTOP_QUERY = `(min-width: ${DESKTOP_MIN_WIDTH}px)`;

export type HeroArtboard = "Hero Desktop" | "Hero Phone";

/**
 * The export makes `Hero Phone` the default artboard, so the scene always
 * names one: the 1600×900 desktop artboard from 768px up (tablets too), the
 * 900×1200 portrait one below.
 */
export function artboardFor(viewportWidth: number): HeroArtboard {
  return viewportWidth >= DESKTOP_MIN_WIDTH ? "Hero Desktop" : "Hero Phone";
}

export type SceneConditions = {
  /** `document.visibilityState === "hidden"` */
  hidden: boolean;
  /** The frame doesn't intersect the viewport (e.g. dropped on a short screen). */
  offscreen: boolean;
  /** The visitor pressed the pause button. */
  paused: boolean;
  /** `prefers-reduced-motion: reduce`: the scene shows its final frame instead. */
  reduced: boolean;
};

/** Whether the Rive runtime should be advancing the loop. */
export function sceneShouldRun({ hidden, offscreen, paused, reduced }: SceneConditions): boolean {
  return !hidden && !offscreen && !paused && !reduced;
}
