# Visual system: DESIGN-DIRECTIONS.md, with a one-screen site and a Rive hero

quillnote's site and CLI follow `DESIGN-DIRECTIONS.md` (uncommitted; read it from the main checkout) for every token, component, motion and accessibility rule, with one accent (`#5E9BFF` dark / `#2563EB` light) that only marks focus, selection and live state, in the browser and in the terminal. The project's own choices on top of it (references, the "save made visible" signature, the hero plan, terminal rules) live in [`docs/design/direction.md`](../design/direction.md).

We deliberately break `DESIGN-DIRECTIONS.md` in exactly two places, both set by spec #10:

1. **(Superseded by [ADR 0002](0002-scrolling-page-below-the-hero.md).) The site is one 100dvh screen that never scrolls**, not the nine-section Stripe-style page of §6. quillnote has one action (install it) and nothing true to put in a "works with" band, bento, pricing or FAQ; padding them out would mean invented content. As a result the headline uses `--text-d1` instead of `--text-hero`, the install box sits beside the copy, and the scene is dropped on screens too short for it rather than letting the page scroll.
2. **The hero's visual is a Rive scene**, despite §6's "no Rive in the hero" and its call for real app components in the hero frame. The real UI is an Ink TUI that can't run in a browser at real size, and screenshots or recordings are ruled out by §2.2.10, so a vector scene drawn in the site's own tokens is the nearest honest stand-in. It keeps every explainer rule (1600×900 and 900×1200 artboards, minimum text 26/34px, view-model inputs `play`, `reduced`, `dark`, final frame under reduced motion) and adds a pause button because the ~8s loop exceeds WCAG 2.2.2's 5s limit.

## Considered Options

- **The full §6 multi-section page.** Rejected by the spec: there's no content for most sections without inventing it.
- **A hero built from real React components imitating the TUI.** Would satisfy §6 literally, but it's a second implementation of the TUI that drifts from the real one, and costs more than the Rive scene for the same picture.
- **A recorded terminal session (VHS/asciinema) in the hero.** Ruled out by §2.2.10 (no screenshots inside animations): text in a recording doesn't follow the tokens or the theme, and can't scale to the phone artboard.
