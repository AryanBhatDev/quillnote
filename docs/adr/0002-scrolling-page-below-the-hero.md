# The site scrolls: sections below the one-screen hero

Supersedes deviation 1 of [ADR 0001](0001-visual-system.md) ("one 100dvh screen that never scrolls"). Deviation 2 (the Rive hero) stands.

On 2026-12-14 the owner asked for more detail on the site, below the hero. ADR 0001 kept the site to one screen because it had nothing true to fill more sections with. Everything quillnote does is now shipped and can be shown from real output, so the page grows, following `DESIGN-DIRECTIONS.md` §6:

- **The hero stays exactly one screen** (`.hero-screen`: `100dvh` minus the header): same copy, install box and Rive scene, and a scene too short to read is still dropped rather than overflowing the hero.
- **A sticky, translucent header** with a hairline once the page scrolls 8px (§6, Header).
- **Five sections, each one or two screens at 1440×900**, a mono eyebrow, a two-tone H2 and hairlines with `+` ticks between them: 01 First run (the setup wizard), 02 The notes view (a working copy of the TUI: ↑↓/j/k and `/` search), 03 Commands (the Stripe docs split: commands on the left, their real output on the right), 04 Storage (JSON and SQLite in hairline columns), 05 Questions (§6.7). Then the one centred section with the install box again, and a footer.
- **Every terminal frame shows real output**, copied from running the CLI (only the paths are shortened to `~/Notes`). The notes in the TUI copy are examples and live only on the page.
- **No new motion:** nothing fades in on scroll; keys in the notes view respond instantly (§7.1).

## Considered Options

- **Keep one screen and link to the README for detail.** Rejected by the owner, who wants the explanation on the site.
- **The full nine-section §6 page.** "Works with", bento and pricing would still need invented content, so they're left out.
