# quillnote design direction

This is quillnote's own direction doc, written under `DESIGN-DIRECTIONS.md` §0 step 4 and §12 step 1. That file is the default for everything this doc doesn't change. Spec #10 overrides it on exactly two points, recorded in [Deviations](#deviations-from-design-directionsmd) and in [ADR 0001](../adr/0001-visual-system.md).

`DESIGN-DIRECTIONS.md` isn't committed. Read it from the main checkout: `/Users/aryanbhat/FRONTENDMASTERS/intro-to-node-v3/DESIGN-DIRECTIONS.md`.

## Product

quillnote is a terminal notes tool (npm package `quillnote`, command `quill`, alias `note`). It has two surfaces:

| Surface | Mode | What it is |
| --- | --- | --- |
| The CLI: setup wizard, plain commands, full-screen TUI | Operate | Where the product lives. Rendered with Ink, so pixel tokens don't apply; the principles do (see [Terminal](#terminal)). |
| The install site (`apps/web`) | Persuade | A one-screen hero (what it is, a Rive scene of it working, the install command), then five sections explaining it from real output ([ADR 0002](../adr/0002-scrolling-page-below-the-hero.md)). |

## Stance

**A notebook you watch save.** quillnote is a quiet instrument: a near-black ground, grey text, faint hairlines, one sans and its mono, and **no colour except where something is happening**. The one thing that happens in this product is a note being written and landing safely in a file on the visitor's own disk. Everything visual points at that moment.

The site is Linear-grade restraint on a Stripe-built frame, shrunk to one screen: rails at the container edges, one hairline under the copy block with `+` ticks where it crosses the rails, a two-tone headline, and the product working at full width below it. The product's own visual language (the terminal window, mono rows, the ✓/✗ footer, the file tile) is the brand, used in the scene, the install box and the favicon, so the site and the CLI read as one object.

## References, and what each one is for

| Reference | For | What to take |
| --- | --- | --- |
| **Linear** (linear.app) | The restraint and the type | Density, weights 400/510/590, hairlines, off-white primary, the accent only on live state. Rows in the scene follow Linear's row anatomy (§4.6): glyph, title, muted metadata, right-aligned mono. |
| **Stripe** (stripe.com, docs.stripe.com) | The page frame | Rails and `+` ticks, the two-tone headline, the product-frame shadow, the docs install/code block (tabs over a mono command with a copy button). |
| **Charm** (charm.sh, and the Bubble Tea / Gum / VHS pages) | The domain: terminal tools shown on the web | How a TUI is drawn on a web page at readable size, how a typed command is paced, install boxes with one tab per package manager. Take the grammar only. Charm's colour and illustration style is the opposite of this stance and is not copied. |

**Measurement status.** `DESIGN-DIRECTIONS.md` asks for each reference to be screenshotted and measured at 1440 and 390 before tokens are written. The Linear and Stripe numbers are already baked into the §3 tokens, which quillnote uses unchanged. Charm was measured for #23 (Playwright, charm.sh at 1440×900 and 390×844, December 2026):

| What | 1440 | 390 | Taken for quillnote |
| --- | --- | --- | --- |
| Terminal/TUI demos | 16:9 video frames, 653×367 (about 45% of the page width), 427×240 for minor libs; radius 0, no window chrome | full width minus 17px gutters, 356×200 | The scene is far larger (container width, ~1200 wide at 1440) and drawn in tokens, not video; 16:9 confirms the desktop artboard |
| Install box | none on charm.sh; each product page is its GitHub README, whose install block is one code block listing every package manager with a `# comment` header per line (Gum: brew, pacman, dnf, nix, flox, winget, scoop) | same | Not copied: one command per tab is shorter and copyable in one click. Sizes come from §4.2/§4.5 instead: 32px segmented group with 26px items (mono 12px, 56px wide), 40px command row with mono 13px, 28px copy button |
| Type in demos | not measured (it's inside video frames) | same | quillnote keeps the §6 minimums: 26px on the 1600 artboard, 34px on the 900 one |

Charm's page is colour-saturated illustration and a promo carousel; as planned, only the grammar (terminal shown large, one command per package manager) carries over.

## Anti-goals for quillnote

What would make this site look generic, on top of `DESIGN-DIRECTIONS.md` §2.2:

1. **The fake macOS terminal with traffic-light dots and a gradient backdrop.** The scene's terminal is drawn in the site's own tokens: `--bg-1` window, `--line-2` hairline, radius 20, no window chrome beyond a mono title row.
2. **Neon-green-on-black "hacker" styling.** Terminal text uses the same `--text-1/2/3` tiers as the page. Green appears only as `--success` on a ✓.
3. **A typing animation that types the headline.** Only the scene types, and only `quill`.
4. **A row of feature icons under the hero.** There is no room and no need: the scene is the feature list.
5. **ASCII-art logos or figlet banners.** The mark is the word `quillnote` set in Geist 540.
6. **Screenshots or a screen recording of the real terminal.** The scene is vector, in the site's tokens (§2.2.10).

## Accent

`--accent` stays **`#5E9BFF`** dark / **`#2563EB`** light, with `--accent-text`, `--accent-tint` and every other colour token exactly as in `DESIGN-DIRECTIONS.md` §3.4. Its role doesn't change: focus, selection and live state only.

Where the accent appears on the site:

- the focus ring on the tabs, copy button and GitHub link;
- in the scene: the TUI's selected row (accent tint plus the 2px leading bar), the text cursor while typing, and the "saving" packet travelling to the file.

It never fills a button, never colours the headline, and never appears in the scene at rest. The copy button's success state is a check icon plus the label change ("Copied"), not a colour.

The same accent is used in the terminal (truecolour `#5E9BFF`; the nearest 256-colour fallback is 75), only for focus, selection and live state.

## The core activity: a note being saved

Flowbit's signature was "the run made visible". quillnote's is **the save made visible**: a note goes from keystrokes to a named file on disk, and every step is shown with motion **and** a text label, never colour alone.

The three cues, used in the Rive scene and mirrored in the TUI:

1. **Pending:** the new row appears in the list with a mono `saving…` caption in `--text-3`, and a 20px accent packet travels from the row to the file tile (900ms, `--ease-in-out`, the §5 wire packet).
2. **Success:** the packet lands, the file tile's caption ticks from `12 notes` to `13 notes`, and the footer reads `✓ Saved k3f9a2` (✓ in `--success`, text in `--text-2`). The row's caption becomes its relative time (`just now`).
3. **Rest:** after the §3.7 success hold (1200ms) the footer returns to the key hints. Nothing glows, pulses or stays accent.

The file tile is the product's own object: a 64×64 tile, radius 16, `--bg-2` plus a hairline, a 28px document glyph, with its caption under it (`notes.json` or `notes.db` in 13/18 mono, then the count). The loop alternates JSON and SQLite on each pass, so the visitor sees both formats without a toggle.

In the CLI the same moment is the footer or stdout line `✓ Saved k3f9a2`, appearing instantly (no spinner unless the write takes over 150ms).

## The one-screen hero plan

The whole site is one `100dvh` screen with `overflow: hidden` on the document. Nothing scrolls at any size.

### Layout, desktop (≥1024 wide)

```
┌ rail ─────────────────────────────────────────────────────────── rail ┐
│ top bar 64: quillnote (mark)                       GitHub ↗ (ghost)    │
│                                                                        │
│ H1, two-tone, max 760                       ┌ install box ───────────┐ │
│ sub-line, --text-3, max 560                 │ npm  pnpm  bun         │ │
│                                             │ $ npm i -g quillnote ⧉ │ │
│                                             └────────────────────────┘ │
│                                             fact line (mono, --text-3) │
+────────────────────────────────────────────────────────────────────────+  ← hairline, + ticks
│                                                                        │
│                Rive scene, full container width, fills the rest       │
│                                                                        │
└────────────────────────────────────────────────────────────────────────┘
```

- Container `--container` (1248) plus `--gutter`, rails at its edges, as `DESIGN-DIRECTIONS.md` §3.6.
- The copy block is one row: headline and sub-line left, install box and fact line right, bottom-aligned. This is not the split hero (§2.2.1): the product picture isn't beside the copy, it's the full-width scene under it. The row layout exists to give the scene the height.
- H1 uses **`--text-d1`** (48/52 at ≥1280), not `--text-hero`: at 72/76 the two-line headline leaves the scene too little height. This is a consequence of deviation 1, not a new token.
- Vertical budget at 1440×900: top bar 64, 32 to the copy row, copy row ~176, 32 to the hairline, scene ~564 (to 32 above the bottom edge). At 16:9 that's a ~1003px-wide scene, centred in the full-width frame.
- The scene frame is the container width, `--bg-1`, radius 20, `--elev-frame`. The Rive artboard is fit with `contain` and its background equals `--bg-1`, so letterboxing is invisible at any aspect ratio.

### Layout, phone (<768) and tablet

- Stack: top bar 56, H1 (`--text-d1` 32/36), sub-line (`--text-lead` 17/26), install box (full width, 40px command row), fact line, then the scene.
- The scene uses the **900×1200 portrait artboard** (a designed portrait frame, not the desktop one shrunk).
- The scene takes `flex: 1; min-height: 0`. If the space left for it is under 240px (short phones, landscape phones), the scene is not rendered at all; the copy and install box still fit without scrolling. Its height is reserved by the layout, so it never shifts anything.
- Tablet (768–1023) stacks like the phone but with the desktop artboard.

### Elements

- **Top bar:** the wordmark `quillnote` (15/24, 540) left; a ghost `GitHub` link with a 16px GitHub mark and `↗`, 32px, right. No nav, no sticky behaviour, no scroll hairline (there is no scroll).
- **Install box:** a segmented control (§4.5) with `npm` · `pnpm` · `bun` (26px items, mono 12px), over a copyable field (§4.2): `$` in `--text-4`, the command in `--text-mono-sm`, a 28px ghost copy button inside it. Commands: `npm install -g quillnote`, `pnpm add -g quillnote`, `bun add -g quillnote`. The selected tab persists in `localStorage` and defaults to npm, rendered on the server as npm so nothing shifts. Copying swaps the icon to a check for 1200ms and announces "Copied" through a polite live region.
- **Fact line:** one mono line in `--text-3` (see copy below).
- **Pause control:** a 28px ghost icon button in the scene frame's bottom-right corner (pause / play). The loop is ~8s, over WCAG 2.2.2's 5s limit, so it needs one.

### Motion

- One entrance on load (Persuade): top bar, copy row and scene frame fade and rise 12px with 60/120/200ms delays over `--dur-reveal` (600ms), `--ease-out`. The Rive loop starts when the frame's entrance ends.
- Tabs: the selected-item surface moves over 240ms `--ease-in-out`; the command text swaps instantly (keyboard-frequency rule). Copy button: icon cross-fade 160ms, check holds `--dur-success`.
- **The scene loop (~8s):** type `quill` (cursor in accent) → the TUI opens (list left, preview right) → `n`, a short note is typed inline → save (the three cues above) → lands in `notes.json` (odd passes) or `notes.db` (even passes) → hold → reset. Text is at least 26px on the desktop artboard and 34px on the phone one.
- **Reduced motion:** no entrance translate (opacity only), the scene shows its final frame (`reduced = true`), tabs and copy cross-fade only.
- The scene pauses when the tab is hidden and when the pause button is pressed. It doesn't pause on hover (a one-screen page is always "in view").
- View-model inputs: `play`, `reduced`, `dark` (spec #10). `hover` from `DESIGN-DIRECTIONS.md` §6 is not used.

### Themes

Dark by default, following `prefers-color-scheme`, light first-class, both from the §3.4 tokens. The scene's `dark` input follows the same media query. `theme-color` meta per scheme, read from `--bg-0`.

## Draft hero copy (for the owner's review)

> **Draft, not approved.** Follows `DESIGN-DIRECTIONS.md` §6 copy rules and `design-taste-frontend`'s `copy.md`: the h1 names the category and the user, one hard fact, no invented numbers, no slop words, no "X. No Y." lines.

- **Headline (two-tone):** Notes for your terminal. <span class="text-text-3">Saved as JSON or SQLite in a folder you pick.</span>
- **One line:** Run `quill` for a keyboard-driven view to browse, search and write notes, or script it with plain commands and `--json` output.
- **Hard fact (mono):** `MIT · Node 22.13+ · one file on your disk: notes.json or notes.db`
- **Copy button label (aria):** Copy install command
- **GitHub link:** GitHub ↗ (aria-label: "quillnote source on GitHub")
- **Page title / meta description:** `quillnote: notes for your terminal` / "A terminal notes tool. Write, search and script your notes; they stay in one JSON or SQLite file on your machine."

Alternatives the owner might prefer for the headline lead: "Terminal notes, kept in one file." or "Take notes without leaving the terminal."

## Terminal

The CLI applies `DESIGN-DIRECTIONS.md`'s principles, not its pixel values (spec #10). For quick reference, the terminal rules this doc adds or pins down:

- **Margin:** one 2-column left margin for everything quillnote prints, in every mode (wizard, commands, TUI, errors, help). Tight inside a group; exactly one blank line between groups.
- **Colour roles:** accent `#5E9BFF` for focus, selection, live state and the cursor; `--text-3`'s role (dim) for metadata and hints; `--success`/`--danger` only on ✓/✗, always followed by text. `NO_COLOR` or a non-TTY stdout removes all colour and nothing is lost.
- **Type:** bold only for the selected row's title and headings in help. No italics, no underline except links.
- **Motion follows frequency:** list movement, search filtering and tab switching redraw instantly. A spinner (`⠋⠙⠹…`, dim) appears only after 150ms of a real wait (opening the editor, migrating).
- **Async feedback:** idle → pending → `✓ Saved k3f9a2` → idle (the footer returns to key hints after 1.2s). Errors are inline, two lines: what went wrong, then how to fix it.
- **Confirmations** name the action and the consequence: `Delete "Groceries"? It can't be undone. (y/N)`.
- **Empty states teach:** `No notes yet. Press n to write one, or run quill new "text".`
- **Worst case:** long titles truncate with `…` at the column edge (by display width, so emoji and CJK count as 2), RTL text is printed as-is, and 1,000 notes scroll without lag.

## Deviations from DESIGN-DIRECTIONS.md

Exactly two, both set by spec #10, and recorded in [ADR 0001](../adr/0001-visual-system.md):

1. **~~One 100dvh screen, no scrolling.~~ Superseded by [ADR 0002](../adr/0002-scrolling-page-below-the-hero.md):** the hero is still exactly one screen, and five sections plus a closing install section now follow it. `DESIGN-DIRECTIONS.md` §6 plans a nine-section page. quillnote is one small tool with one action (install it), so the "Works with", how-it-works, bento, inspect, pricing, FAQ and final-CTA sections have nothing true to say; filling them would mean invented content, which the copy rules forbid. What the scene shows replaces them. Consequences: no sticky header, the H1 drops to `--text-d1`, the hero row puts the install box beside the copy, and short screens drop the scene rather than scroll.
2. **The hero's visual is Rive, not real app components.** §6 says "no Rive in the hero" and wants the real app running in the frame. quillnote's real UI is an Ink TUI in a terminal; it can't run in a browser at real size, and a screenshot or recording is forbidden (§2.2.10). A vector scene drawn in the site's own tokens is the closest thing to "the real product at full size". It follows every explainer rule in §6 (two artboards, minimum text sizes, view-model control, reduced-motion final frame, runtime export with components marked) and every motion rule in §7.

Everything else (tokens, component anatomy, motion tokens and rules, accessibility, the §10 definition of done, the §12.6 polish sequence) applies unchanged.

## Design skills

Required skills (`DESIGN-DIRECTIONS.md` §1.1) are installed project-level in the main checkout's `.claude/skills/` (gitignored), tracked in its `skills-lock.json`: `emil-design-eng`, `impeccable` (from `pbakaus/impeccable`, verified), `design-taste-frontend`, `animate`, `review-animations`, `break-ui`, `fix-layout-shift`, `mobile-native`, plus `choreograph` for the hero entrance. `motion-react`, `css-animations` and `animation-accessibility` are user-level in `~/.claude/skills/`.

`impeccable init` (which writes `PRODUCT.md`) and its design hook were not run: spec #10 says to skip the skills' interview steps and use this doc as the answers.
