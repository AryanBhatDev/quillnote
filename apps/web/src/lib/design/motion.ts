/**
 * Motion tokens for JS-driven motion (Motion for React, WAAPI). Mirrors the
 * `--ease-*`, `--dur-*`, `--stagger` and `--press-scale*` tokens in
 * src/app/globals.css; tests/motion-parity.test.ts keeps the two in step.
 */

type Bezier = readonly [number, number, number, number];

export const ease = {
  /** Every enter and every answer to the pointer. */
  out: [0.23, 1, 0.32, 1],
  /** Things travelling on screen: indicators, packets, layout moves. */
  inOut: [0.77, 0, 0.175, 1],
  /** Sheets, side panels, mobile nav. */
  drawer: [0.32, 0.72, 0, 1],
} as const satisfies Record<string, Bezier>;

/** Durations in milliseconds. Divide by 1000 for Motion's seconds. */
export const dur = {
  instant: 0,
  hover: 120,
  press: 140,
  exit: 140,
  pop: 180,
  /** Icon and label cross-fades. */
  swap: 160,
  enter: 220,
  /** Tab and segmented-control indicator. */
  indicator: 240,
  sheet: 320,
  sheetExit: 220,
  toast: 400,
  success: 1200,
  reveal: 600,
} as const;

export const stagger = 40;

export const pressScale = { button: 0.97, card: 0.98 } as const;

export const spring = {
  layout: { type: "spring", duration: 0.35, bounce: 0 },
} as const;
