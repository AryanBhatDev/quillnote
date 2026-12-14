# Design directions

A portable design system and working method: Linear-grade app UI, Stripe-built marketing pages, and motion with design-engineer polish. It was extracted from Flowbit's redesign v2, which the owner approved. Drop this file into the root of any project and point the agent at it.

Sources it was distilled from (in the Flowbit repo): `docs/design/redesign-v2.md` (the full, measured direction), `docs/adr/0002-redesign-v2-visual-system.md`, `apps/webapp/app/globals.css` (the shipped tokens) and `apps/webapp/PRODUCT.md`.

---

## 0. Instructions for the agent (read first, every time)

You are building or changing UI in a project that uses this file. Before you design or write any UI code:

1. **Run the skill preflight (section 1).** Check that every **Required** skill is available to you (it's in your skill listing, or exists under `.claude/skills/<name>/SKILL.md` in the project or `~/.claude/skills/<name>/SKILL.md` for the user).
2. **If any required skill is missing, stop and ask the user.** Don't design without them, and don't substitute your own taste. Send one message, laid out like this:

   > I need these design skills before I start, and they aren't installed: `<missing names>`.
   > Run these from the project root, then tell me when they're done:
   >
   > ```
   > <the install commands from section 1 for just the missing ones>
   > ```

   If you're allowed to run shell commands and the user has already approved installing skills, you may run the install commands yourself instead, and then confirm they loaded.

3. **Read this whole file, then load the skills named for the task** (section 1.3 says which skill applies when). The skills supply the craft rules. This file supplies the direction, tokens and decisions, and **where the two disagree, this file wins**. The design skills sometimes ask for an interview, a hand-off or approval steps; skip those and use this file as the answers.
4. **Write the project's own direction doc** (`docs/design/direction.md`) before building screens (section 12, step 1). Adapt the references, palette accent and copy to the new product, and keep everything else in this file as the default.
5. **Finish with the polish sequence** (section 12, step 6), in order, fixing each pass's findings before starting the next.

---

## 1. Skill preflight

### 1.1 Required skills

| Skill                                  | What it's for                                                                                                                                                                         | Source                                                                                                                                                                                                                           | Install (run in the project root)                                                                                                                                                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `emil-design-eng`                      | Emil Kowalski's design-engineering judgement. Guides **every** design and interaction decision: press/hover states, popover origins, tooltip timing, transitions vs keyframes, polish | `emilkowalski/skills`                                                                                                                                                                                                            | `npx skills add emilkowalski/skills`                                                                                                                                                                                                                              |
| `impeccable`                           | Design, critique, audit and polish of whole screens. Also ships a design hook that lints UI files for AI-looking patterns                                                             | not recorded in Flowbit's `skills-lock.json` (it was installed separately). Copy `.claude/skills/impeccable/` from the Flowbit repo, or install it from its upstream (believed to be `pbakaus/impeccable`; check before running) | `npx skills add pbakaus/impeccable` _(verify the source first)_, then run `/impeccable init`, which writes `PRODUCT.md` (the product brief the skill reads). In Flowbit its design hook runs from `.claude/settings.local.json`; accept the hook if it offers one |
| `design-taste-frontend` ("tasteskill") | Anti-slop frontend rules for marketing pages: one system, one section per screen, real product UI, honest copy, a finish gate                                                         | `Leonxlnx/taste-skill`                                                                                                                                                                                                           | `npx skills add Leonxlnx/taste-skill`                                                                                                                                                                                                                             |
| `animate`                              | Motion decisions: whether to animate, easing, duration, springs                                                                                                                       | `emilkowalski/skills`                                                                                                                                                                                                            | (same as `emil-design-eng`)                                                                                                                                                                                                                                       |
| `review-animations`                    | Reviews existing motion for timing, easing and craft                                                                                                                                  | `emilkowalski/skills`                                                                                                                                                                                                            | (same)                                                                                                                                                                                                                                                            |
| `break-ui`                             | Stress-tests a UI with worst-case data (long names, RTL, emoji, huge numbers, empty)                                                                                                  | `emilkowalski/skills`                                                                                                                                                                                                            | (same)                                                                                                                                                                                                                                                            |
| `fix-layout-shift`                     | Finds and fixes layout shift (CLS) on load and after interaction                                                                                                                      | `emilkowalski/skills`                                                                                                                                                                                                            | (same)                                                                                                                                                                                                                                                            |
| `mobile-native`                        | Makes the web app feel native on a phone (tap flash, 100vh, input zoom, hover stickiness, safe areas)                                                                                 | `emilkowalski/skills`                                                                                                                                                                                                            | (same)                                                                                                                                                                                                                                                            |

`npx skills add <owner/repo>` is the `skills` CLI from `vercel-labs/skills`. It writes `skills-lock.json` and installs into `.claude/skills/`. Installing a repo offers every skill in it; select at least the ones named here. Add `-g` to install for every project on the machine.

### 1.2 Recommended skills (load when the task needs them)

| Skill                                                                     | When                                                                            | Source                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `motion-react`                                                            | Anything in Motion for React (`motion/react`): AnimatePresence, layout, springs | animations.dev skills (Emil Kowalski's _Animations on the Web_ course). On the owner's machine they're user-level in `~/.claude/skills/`, so they're already available in every project there. Elsewhere, copy that folder |
| `css-animations`                                                          | Pure CSS transitions, keyframes, clip-path                                      | animations.dev (as above)                                                                                                                                                                                                  |
| `scroll-animations`                                                       | Scroll reveals, sticky scrollytelling                                           | animations.dev (as above)                                                                                                                                                                                                  |
| `animation-accessibility`                                                 | Reduced-motion variants                                                         | animations.dev (as above)                                                                                                                                                                                                  |
| `animation-performance`                                                   | Janky motion, composite-only properties                                         | `emilkowalski/skills`                                                                                                                                                                                                      |
| `choreograph`                                                             | Several elements moving together (staggers, hero entrances)                     | `emilkowalski/skills`                                                                                                                                                                                                      |
| `interrupt-ui`                                                            | Animations that must stay interruptible                                         | `emilkowalski/skills`                                                                                                                                                                                                      |
| `gestures`                                                                | Drag, swipe, sheets                                                             | `emilkowalski/skills`                                                                                                                                                                                                      |
| `pick-ui-library`                                                         | Choosing the tool for a dropdown, dialog, toast or animation                    | `emilkowalski/skills`                                                                                                                                                                                                      |
| `find-animation-opportunities`, `improve-animations`, `remove-animations` | Motion audits                                                                   | `emilkowalski/skills`                                                                                                                                                                                                      |
| `apple-design`                                                            | Gesture-driven, physical UI                                                     | `emilkowalski/skills`                                                                                                                                                                                                      |
| `tdd`, `code-review`, `to-spec`, `to-tickets`, `implement-spec`           | The engineering process around the design work                                  | `npx skills add mattpocock/skills`                                                                                                                                                                                         |

### 1.3 Which skill applies when

| Moment                           | Skills                                                                                                                                                                             |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Writing the direction and tokens | `impeccable` (shape, document) + `design-taste-frontend` + this file                                                                                                               |
| Building any component or screen | `emil-design-eng` (always) + `impeccable`                                                                                                                                          |
| Building the marketing page      | `design-taste-frontend` (kind: software) + `emil-design-eng` + `choreograph` / `scroll-animations`                                                                                 |
| Any motion                       | `animate` + `motion-react` or `css-animations` + `animation-accessibility`                                                                                                         |
| Final pass (in this order)       | `break-ui` → `fix-layout-shift` → `mobile-native` → `review-animations` → `emil-design-eng` → an `impeccable` critique of every primary screen, then a dedicated **spacing sweep** |

---

## 2. Stance

**The product is an instrument you watch work.** The app is Linear-grade dark software: a near-black ground, lifted grey surfaces, faint white hairlines, 13px type at weights 510/590, 28px nav rows, 32px controls, off-white primary buttons, and **no colour except where something is happening**. One accent colour means "live, focused, selected". Status colours mean outcomes. Real brand icons supply every other bit of colour.

The marketing page is built the way Stripe builds pages: a visible grid (vertical rails at the content edges, hairlines between sections, small `+` ticks where they cross), two-tone headlines, and bento cells that each hold **a working fragment of the real product**. Like Linear, it puts the real app at full size in the first screen.

The product's core object is the brand. Use its visual language (for Flowbit: the dot grid, orthogonal wires, node tiles) on the landing page, auth screen and empty states, so the product and its marketing read as one object.

**References, and what each one is for:**

- **Linear** (linear.app, /features, /pricing): the app. Density, type weights, hairlines, rows, restraint.
- **Stripe** (stripe.com, docs.stripe.com): marketing structure and storytelling. Rails, hairlines, two-tone headings, bento, product-shot shadows, the docs "try it" split.
- **n8n** (only for node and canvas products): canvas grammar. Labels under the nodes, real brand icons, the `+` on open outputs.

For a new product, keep Linear and Stripe and swap in a domain reference for the third (e.g. Figma for a design tool, Vercel for a deploy tool). Screenshot each reference at 1440 and 390 wide and **measure** them (padding, row heights, font sizes, colours) before writing tokens. Taste comes from measured numbers, not adjectives.

### 2.1 Surface modes

- **Operate** (app screens: shell, lists, editor, settings, auth): restrained colour, consistency over surprise, 120–250ms motion, no page-load choreography.
- **Persuade** (marketing `/`): the real product leads, there's one hero entrance and one or two "dealt moments", and every section is one or two screens tall.

### 2.2 Anti-goals (what made the rejected v1 look generic)

1. **The split-hero template** (copy left, a small product picture right). The hero stacks a headline over the **full-width live product**, at real size.
2. **A serif display face on a dark tool.** Use one sans family for display and UI, plus its mono for data.
3. **Dead air and cramped content at once.** Avoid `min-h-svh` heroes with little in them, huge section padding, and lists squeezed into a centred 1024px column. Lists span the full panel, and space goes _between_ groups, not around a narrow column.
4. **A rainbow of tinted icon tiles.** No tinted squares behind icons. Use real brand icons in full colour, or a 16px glyph with no box.
5. **Glow as the expressive tool.** No glows anywhere. Focus and selection are 2px solid rings. "Running" is motion (a sweeping arc, a travelling packet), not a halo.
6. **Gloss on everything.** No inset white highlights or drop shadows on resting controls. Dark-mode elevation is a lighter surface plus a hairline, and shadows are only for things that float.
7. **A bootstrap-ish accent button.** Primary is off-white on dark (near-black on light). The accent never fills a button, except the single "upgrade" moment.
8. **A type scale without contrast.** Use a real ladder (13 → 15 → 17 → 20/24 → 32/48/72), and marketing body text is never under 15px.
9. **Template sections:** boxed pricing cards with green checks, split-screen login with floating cards, every H2 over an equal grid. Vary the compositions.
10. **Screenshots inside animations.** Explainer animations are drawn as vectors in the product's own visual language, large enough to read.

---

## 3. Tokens

Define every token as a CSS custom property in the global stylesheet and expose it to Tailwind 4 through `@theme`. **Utility names mirror the variable names** (`bg-bg-2`, `text-text-3`, `border-line-1`). Write colours as `light-dark(<light>, <dark>)` on `:root, [data-color-scheme]`, so any subtree can switch scheme with `data-color-scheme="light|dark"`. **Never use arbitrary values** (`text-[2rem]`, `rounded-[10px]`, raw hex in components). If no token fits, add one.

### 3.1 Spacing (4px base)

| Token         | px  | Typical use                                                       |
| ------------- | --- | ----------------------------------------------------------------- |
| `--space-0-5` | 2   | icon-to-text nudges, badge padding-y                              |
| `--space-1`   | 4   | tight inline gaps, menu inset                                     |
| `--space-1-5` | 6   | gaps between pills or tabs, row icon gap (Linear's most-used gap) |
| `--space-2`   | 8   | control inner gap, panel inset from the window edge               |
| `--space-3`   | 12  | control padding-x (sm), card inner gap                            |
| `--space-4`   | 16  | compact card padding, form field gap, phone gutter                |
| `--space-5`   | 20  | dialog padding                                                    |
| `--space-6`   | 24  | card padding, desktop gutter, list row and header padding-x       |
| `--space-8`   | 32  | bento grid gap, settings section gap                              |
| `--space-10`  | 40  | title block to content (app)                                      |
| `--space-12`  | 48  | heading to content (marketing, tablet)                            |
| `--space-16`  | 64  | heading to content (marketing, desktop)                           |
| `--space-24`  | 96  | section padding (tablet), hero bottom                             |
| `--space-32`  | 128 | section padding (desktop, Linear's value)                         |

Layout tokens:

| Token                                         | Value                                                 |
| --------------------------------------------- | ----------------------------------------------------- |
| `--container`                                 | 1248px max content width (marketing), plus the gutter |
| `--container-wide`                            | 1344px (the hero product frame)                       |
| `--container-text`                            | 640px (copy blocks, settings column)                  |
| `--gutter`                                    | 16px (<640), 24px (640–1279), 32px (≥1280)            |
| `--section-y`                                 | 72px (<768), 96px (768–1279), 128px (≥1280)           |
| `--header-h`                                  | 64px marketing (56 on phones), 48px app panel header  |
| `--sidebar-w` / `--rail-w`                    | 240px / 48px                                          |
| `--panel-inset`                               | 8px (window edge to the app content panel)            |
| `--control-sm` / `--control` / `--control-lg` | 28 / 32 / 40px                                        |
| `--row` / `--row-dense` / `--nav-row`         | 44 / 36 / 28px                                        |
| `--hit`                                       | 44px minimum touch target on coarse pointers          |

### 3.2 Spacing rules (the owner's emphasis: get these exactly right)

- **One gutter per breakpoint, used everywhere.** Page content, list rows, panel headers, the run log and the phone header all line up on the same left and right edges: 24px desktop panels, 16px on phones, and the `--gutter` on marketing. When two stacked parts don't share an edge, it's a bug.
- **Space goes between groups, not around content.** Tight inside a group (6–8px), generous between groups (24–40px). Never pad a narrow centred column to fill a wide screen; use full width with real columns instead.
- **More space above a heading than below it.** Marketing: 16px from heading to lead, 48/64px from heading block to content. App: 40px from title block to content.
- **Nested radius:** inner radius = outer radius − padding (a 12px menu with a 4px inset has 8px items; the 6px row spec is for denser rows).
- **Cards that sit side by side share one top edge** and one internal padding (20 app / 24 marketing). Never put a card inside a card; use hairline-divided sections inside one card.
- **Field rhythm:** label 6px above the control, description or error 6px below, 16px between fields.
- **Rows:** 44px tall (36 dense), padding-x 24 (16 on phones), 1px `--line-1` between rows, no vertical rules; cells separated by gaps only.
- **Touch:** controls keep their visual size, and a transparent `::before` grows the hit area to 44px on `(pointer: coarse)`. Grow only where the control is under 44px; a wide control must not widen the page.
- **Copy measures:** lead 560–640px, body 60–70ch, never wider than `--container-text` outside tables.
- **The scrolling container gets `scrollbar-gutter: stable`** so content never jumps sideways when it starts to scroll. In app shells the document itself never scrolls; the content panel does.

### 3.3 Type

**Families:** Geist (variable) for display and UI; Geist Mono for data, IDs, URLs, durations, code and eyebrows. No serif display face. Weights are variable values: **400 regular, 510 medium, 590 semibold; display 540–560; never 700.**

Use `font-variant-numeric: tabular-nums` on every number that changes or lines up (durations, counts, credits, prices, times). `-webkit-font-smoothing: antialiased` on dark surfaces only. Use `dir="auto"` on user-entered text such as names and titles.

App scale (fixed rem, no fluid sizes):

| Token            | Size / line | Weight    | Tracking | Use                                                       |
| ---------------- | ----------- | --------- | -------- | --------------------------------------------------------- |
| `--text-2xs`     | 11/16       | 510       | +0.01em  | kbd, tiny counts, minimap labels                          |
| `--text-xs`      | 12/16       | 400 / 510 | 0        | badges, tab labels, column headers, captions              |
| `--text-sm`      | 13/20       | 400 / 510 | −0.005em | **app base**: nav, rows, buttons, menu items, table cells |
| `--text-md`      | 14/20       | 400       | −0.006em | input text, form help, dialog body, toasts                |
| `--text-lg`      | 15/24       | 510       | −0.011em | list lead, card titles, large buttons                     |
| `--text-title`   | 20/28       | 590       | −0.012em | dialog, sheet and settings section titles                 |
| `--text-page`    | 24/32       | 590       | −0.015em | the rare in-page H1 (settings, empty states, auth)        |
| `--text-mono-xs` | 12/16 mono  | 400       | 0        | IDs, URLs, model IDs, durations                           |
| `--text-mono-sm` | 13/20 mono  | 400       | 0        | JSON viewer, code, webhook URLs                           |

Marketing scale:

| Token                                  | ≥1280      | 768–1279 | <768  | Weight | Tracking                        |
| -------------------------------------- | ---------- | -------- | ----- | ------ | ------------------------------- |
| `--text-hero`                          | 72/76      | 56/60    | 40/44 | 540    | −0.03em                         |
| `--text-d1`                            | 48/52      | 40/44    | 32/36 | 540    | −0.024em                        |
| `--text-d2` (two-tone H2)              | 32/40      | 28/36    | 24/32 | 540    | −0.016em                        |
| `--text-d3` (bento titles, plan names) | 24/32      | 22/30    | 20/28 | 560    | −0.012em                        |
| `--text-lead`                          | 18/28      | 17/28    | 17/26 | 400    | −0.006em                        |
| `--text-body-m`                        | 15/24      | 15/24    | 15/24 | 400    | −0.006em                        |
| `--text-eyebrow`                       | 13/20 mono | same     | same  | 400    | 0, not uppercase ("01 / Build") |

**Two-tone headline:** the lead phrase in `--text-1`, the continuation in `--text-3`, same size and weight, one element:
`<h2>Build it on a canvas. <span class="text-text-3">Drop a trigger, chain actions, and watch it run.</span></h2>`

In the app there are no separate in-page H1s on list screens; the breadcrumb is the title, as in Linear.

### 3.4 Colour

Strategy: **restrained** in the app (tinted neutrals plus one accent that only carries state), **committed** on the marketing page (the dark ground carries most of it, one light "lab" band, brand icons for the rest). Dark is the default; light is first-class.

| Token                                            | Dark                                   | Light                                 | Role                                                           |
| ------------------------------------------------ | -------------------------------------- | ------------------------------------- | -------------------------------------------------------------- |
| `--bg-0`                                         | `#08090A`                              | `#FBFBFC`                             | window ground, sidebar, marketing page                         |
| `--bg-1`                                         | `#0E0F11`                              | `#FFFFFF`                             | app content panel, marketing panels                            |
| `--bg-2`                                         | `#141518`                              | `#FFFFFF`                             | cards, inputs, tiles, table header                             |
| `--bg-3`                                         | `#1B1C20`                              | `#FFFFFF` (overlays get a shadow)     | popovers, menus, dialogs, toasts                               |
| `--bg-well`                                      | `#1B1C20`                              | `#F3F4F6`                             | wells, code, table headers in light                            |
| `--bg-hover` / `--bg-active`                     | white 4% / 7%                          | `rgb(11 13 18)` 4% / 7%               | row and menu hover / pressed, selected, active nav             |
| `--line-1`                                       | white 7%                               | ink 7%                                | hairlines between rows and sections, panel edges               |
| `--line-2`                                       | white 11%                              | ink 10%                               | card, menu and input outlines, wires at rest                   |
| `--edge`                                         | `#686D77`                              | `#80868F`                             | 3:1 boundary of inputs, checkboxes, handles                    |
| `--text-1`                                       | `#F7F8F8`                              | `#0B0D12`                             | primary text                                                   |
| `--text-2`                                       | `#C9CDD4`                              | `#3C4250`                             | secondary text, active nav                                     |
| `--text-3`                                       | `#8A8F98`                              | `#5F6673`                             | metadata, placeholders, the muted headline half                |
| `--text-4`                                       | `#65696F`                              | `#858B96`                             | disabled text and decorative icons only, **never for reading** |
| `--accent`                                       | `#5E9BFF`                              | `#2563EB`                             | focus ring, selection, running state, links, progress          |
| `--accent-text`                                  | `#82B1FF`                              | `#1D57D6`                             | link and accent text on surfaces                               |
| `--accent-tint`                                  | `#1E2838`                              | `#E9EFFD`                             | running badge fill, selected row                               |
| `--accent-solid`                                 | `#2563EB` (white text)                 | same                                  | the single "Upgrade" button only                               |
| `--primary` / `--on-primary` / `--primary-hover` | `#E6E7EA` / `#08090A` / `#FFFFFF`      | `#0B0D12` / `#FFFFFF` / `#262A33`     | primary button                                                 |
| `--success` (+ `-tint`, `-ink`)                  | `#4CC38A` / `#1C2D28`                  | `#13804B` / `#E7F2ED` / ink `#0F6E40` | succeeded                                                      |
| `--danger` (+ `-tint`, `-ink`, `-solid`)         | `#FF7369` / `#352223`, solid `#CE2F35` | `#D1302B` / `#FAEAEA` / ink `#B8271F` | failed, invalid, destructive                                   |
| `--warning` (+ `-tint`, `-ink`)                  | `#F2B544` / `#332B1E`                  | `#A15C00` / `#F6EFE6` / ink `#8F5100` | low balance, rate limited                                      |
| `--cat-*`                                        | e.g. `#F2A93B`, `#F27AB4`, neutral     | `#B86A00`, `#C2387E`, neutral         | category labels only, always beside a text label               |
| `--scrim`                                        | black 60%                              | ink 32%                               | behind dialogs and sheets                                      |

Rules:

- **Colour belongs to the activity.** The accent means only live, focused or selected. Status colours mean only outcomes.
- **Text on a tint always uses `*-ink`.** Light status colours fail AA on their own tints. In dark, ink equals the base colour, but define it in both schemes.
- **Contrast is enforced by a test** against the token values: body text ≥ 4.5:1 on every surface, control boundaries and icons ≥ 3:1. Check every text tier on `bg-0…bg-3` in both schemes.
- A product with a different personality may change the accent hue. Keep its role, and keep everything else neutral.

### 3.5 Radii

| Token           | px   | Use                                                                |
| --------------- | ---- | ------------------------------------------------------------------ |
| `--radius-xs`   | 4    | kbd, inline code, checkbox, skeleton bars                          |
| `--radius-sm`   | 6    | nav rows, menu items, row hover, segmented items, badges, tooltips |
| `--radius-md`   | 8    | app buttons, inputs, selects, icon buttons, toolbars               |
| `--radius-lg`   | 12   | cards, popovers, menus, the app content panel, toasts              |
| `--radius-xl`   | 16   | dialogs, sheets, bento cells, tiles                                |
| `--radius-2xl`  | 20   | marketing product frames                                           |
| `--radius-full` | 9999 | marketing CTAs, pills, status dots, avatars                        |

### 3.6 Borders, hairlines and elevation

- Every border is 1px. `--line-1` divides; `--line-2` outlines shapes; `--edge` is the 3:1 outline of interactive boundaries (input, checkbox, switch off, radio).
- In dark mode, prefer `box-shadow: inset 0 0 0 1px var(--line-2)` for cards and frames (no layout cost, crisp at fractional zoom). Use real borders on inputs, because they change colour.
- **Marketing rails:** vertical 1px `--line-1` lines at the container edges, running the full page height from under the header to the footer. Horizontal section dividers run between the rails only, and a 5×5px `+` tick in `--text-4` marks each crossing. This is the only ornament on the page.
- **No glow and no gloss.** Shadows only on floating layers:

| Token                                      | Dark                                                                                                                             | Light                                                                                                  |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `--elev-1` (card)                          | `inset 0 0 0 1px var(--line-2)`                                                                                                  | `0 0 0 1px var(--line-2), 0 1px 2px rgba(11,13,18,.04)`                                                |
| `--elev-2` (popover, menu, tooltip, toast) | `inset 0 0 0 1px rgba(255,255,255,.08), 0 2px 6px rgba(0,0,0,.35), 0 12px 32px -8px rgba(0,0,0,.6)`                              | `0 0 0 1px rgba(11,13,18,.08), 0 2px 6px rgba(50,50,93,.08), 0 16px 32px -8px rgba(50,50,93,.16)`      |
| `--elev-3` (dialog, sheet, Cmd+K)          | `inset 0 0 0 1px rgba(255,255,255,.08), 0 24px 64px -12px rgba(0,0,0,.7), 0 8px 16px -8px rgba(0,0,0,.5)`                        | `0 0 0 1px rgba(11,13,18,.08), 0 30px 60px -12px rgba(50,50,93,.25), 0 18px 36px -18px rgba(0,0,0,.3)` |
| `--elev-frame` (marketing product frame)   | `inset 0 0 0 1px var(--line-2), 0 24px 80px -16px rgba(0,0,0,.8)`                                                                | `--elev-3`                                                                                             |
| secondary button (dark only)               | `inset 0 0 0 1px rgba(255,255,255,.06), inset 0 1px 0 rgba(255,255,255,.04), 0 0 0 1px rgba(0,0,0,.6), 0 2px 4px rgba(0,0,0,.2)` | a 1px `--line-2` border                                                                                |

z-index tokens: `--z-raised 10`, `--z-sticky 20`, `--z-header 30`, `--z-overlay 40`, `--z-toast 50`.

### 3.7 Motion tokens

| Token           | Value                             | Use                                                                      |
| --------------- | --------------------------------- | ------------------------------------------------------------------------ |
| `--ease-out`    | `cubic-bezier(0.23, 1, 0.32, 1)`  | every enter, every answer to the pointer, popovers, dialogs              |
| `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | things travelling on screen (indicators, packets, layout moves)          |
| `--ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)`  | sheets, side panels, mobile nav                                          |
| `--ease-hover`  | `ease`                            | colour and background hovers                                             |
| `--dur-instant` | 0ms                               | anything opened by keyboard (Cmd+K, shortcuts, keyboard menu navigation) |
| `--dur-hover`   | 120ms                             | colour, background and border hovers                                     |
| `--dur-press`   | 140ms                             | `:active` scale                                                          |
| `--dur-exit`    | 140ms                             | popover, menu and tooltip exit                                           |
| `--dur-pop`     | 180ms                             | popover, menu, select and tooltip enter                                  |
| `--dur-enter`   | 220ms                             | dialog enter, inline reveals, row insert                                 |
| `--dur-sheet`   | 320ms (exit 220)                  | sheets and side panels                                                   |
| `--dur-toast`   | 400ms `ease`                      | toasts                                                                   |
| `--dur-success` | 1200ms                            | how long a button holds its success tick                                 |
| `--dur-reveal`  | 600ms                             | marketing entrance only                                                  |
| `--stagger`     | 40ms                              | marketing hero only, never in app lists                                  |
| `--press-scale` | 0.97 buttons, 0.98 cards and rows |                                                                          |

Mirror these in a TypeScript module (`lib/design/motion.ts`: `ease.out = [0.23,1,0.32,1]`, `ease.inOut = [0.77,0,0.175,1]`, `ease.drawer = [0.32,0.72,0,1]`, `spring.layout = { type: "spring", duration: 0.35, bounce: 0 }`) with a test that checks the CSS and JS values match. Wrap the app in `<MotionConfig reducedMotion="user">`.

---

## 4. Component anatomy

Get behaviour (focus management, keyboard, ARIA) from a headless library; own every visual. Every interactive part has these states: default, hover (only inside `@media (hover:hover) and (pointer:fine)`), focus-visible, active, disabled, pending, error.

**Focus ring everywhere:** `outline: 2px solid var(--accent); outline-offset: 2px;` with no glow. Inputs use the ring at offset 0 plus an `--accent` border.

### 4.1 Button

| Size               | Height              | Padding-x | Font      | Icon | Gap | Radius (app / marketing) |
| ------------------ | ------------------- | --------- | --------- | ---- | --- | ------------------------ |
| `sm`               | 28                  | 10        | 12/16 510 | 14   | 6   | 6 / full                 |
| `md` (app default) | 32                  | 12        | 13/20 510 | 16   | 6   | 8 / full                 |
| `lg`               | 40                  | 16        | 15/24 510 | 16   | 8   | 8 / full (marketing CTA) |
| icon-only          | 28 / 32 / 40 square | 0         | —         | 16   | —   | 8 (6 at 28)              |

Variants: **primary** (`--primary` fill, `--on-primary` text), **secondary** (dark: white 5% plus the secondary shadow; light: white plus a `--line-2` border), **ghost** (transparent, `--text-2` → `--bg-hover`), **danger** (`--danger-solid`), **accent** (`--accent-solid`, the single upgrade moment only), **link** (`--accent-text`, underline on hover). Press: scale 0.97. Disabled: opacity 0.5, `cursor: not-allowed`. Transition only `background-color, color, box-shadow` (120ms `ease`) and `scale` (140ms `--ease-out`). **Never `transition: all`.**

**One feedback language for every async action: idle → pending → success → idle.**

1. Pending: the label stays in place to keep the width, at opacity 0 with `blur(2px)`. A 14px spinner fades in centred over 120ms. Further presses are ignored.
2. Success: the spinner cross-fades to a check whose stroke draws in over 220ms. It holds for 1200ms, then cross-fades back to the label over 160ms.
3. Error: back to the label at once, and the error shows **inline next to the control** (no shake, no toast).
4. Reduced motion: opacity cross-fades only, and the spinner becomes a static ¾ arc that pulses.

### 4.2 Inputs and fields

- Heights 32 (default), 28 (dense or toolbar), 40 (auth, marketing). Text 14/20, placeholder `--text-3`, radius 8.
- Dark: `--bg-2` fill and a `--line-2` border, `--edge` on hover, and on focus an `--accent` border plus the ring. Light: white fill with an `--edge` border.
- Invalid: `--danger` border, with the message under the field in `--danger-ink` and a 12px icon. The message replaces the description.
- Field: label 13/20 510 `--text-2`, 6px above. Description 12/16 `--text-3`, 6px below. 16px between fields. Mark optional fields "(optional)" instead of marking required ones.
- Checkbox 16px with radius 4 and the check drawn over 140ms. Switch 32×18 with a 14px thumb, moving over 160ms `--ease-out`.
- Copyable field: a read-only mono input with a 28px ghost copy button inside it. The icon swaps to a check for 1200ms.
- On touch devices, inputs use `font-size: max(1rem, 1em)` so iOS doesn't zoom into them.

### 4.3 Menus, popovers, tooltips

- Menu: `--bg-3`, radius 12, `--elev-2`, padding 4, min-width 200. Items 32px (28 dense), radius 6, 13px, a 16px `--text-3` icon, shortcut hints right-aligned in `--text-3`. Highlighted items get `--bg-active`. Destructive items use `--danger-ink`. Separators are 1px `--line-1`.
- Popover: padding 12 (16 for forms), max-width 360. Tooltip: radius 6, padding 4×8, 12px 510. 500ms delay on first hover, then instant within the group.
- Motion: enter with opacity 0→1 and scale .96→1 over 180ms `--ease-out`, **from the trigger's transform-origin**. Exit over 140ms. Menus opened by keyboard fade only (100ms).

### 4.4 Dialogs and sheets

- Dialog widths are 400 (confirm), 520 (form) and 720 (form with help). `--bg-3`, radius 16, `--elev-3`. It sits at **`top: 14vh`, not dead centre**.
- Layout: title 20/28 590, description 14/20 `--text-3`, padding 20, actions right-aligned (secondary then primary). On phones, actions go full width and stack with primary on top.
- A confirm dialog's title states the action, its description states the consequence, and the button is the verb ("Delete workflow").
- Motion: enter from opacity 0, scale .97 and translateY 4px over 220ms. Exit over 160ms.
- Sheets dock on the right (400–480px) with a 48px header and a sticky 56px footer. They slide over 320ms on `--ease-drawer`. Panels used constantly don't animate when switching content, only on first open and on close.
- Phone bottom sheet: radius 16 16 0 0, a 36×4 handle, max-height 88dvh.

### 4.5 Tabs and segmented controls

- Underline tabs: 40px tall, 24px between tabs, 13/20 510. The indicator is a 2px `--text-1` line (**not accent**; accent is for live state) that moves over 240ms `--ease-in-out`.
- Pill filters: 28px, radius full, 12px 510, an inset hairline at rest, `--bg-active` when selected, counts in `--text-3`.
- Segmented control: 32px group, radius 8, padding 2. Items 26px, with the selected one on `--bg-3` plus `--elev-1`.

### 4.6 Lists and tables (Linear rows, not cards)

- Rows span the **full panel width**: 44px (36 dense), padding-x 24.
- Row anatomy, in order: a 16px glyph or brand icon (no box), the title 13/20 510 (truncated, with a tooltip when truncated), secondary cells in `--text-3`, right-aligned tabular mono cells, then the trailing actions.
- Hover: `--bg-hover`. A trailing `⋯` button shows on hover or focus, and is always visible on touch.
- Selected row: `--accent-tint` plus a 2px accent bar on the leading edge, drawn with an inset shadow.
- The whole row is a link (`::after` overlay), and actions sit above it.
- Column headers are 32px, sticky, 12px 510 `--text-3`. Day group headers are 32px and sticky.
- Delete: the row collapses with a bounce-free spring and fades over 140ms. **Rows never animate in on page load.**
- Pagination: a 48px bar with "1–25 of 312" on the left and small prev/next buttons on the right.

### 4.7 Cards, badges, status

- Cards are rare. `--bg-2`, `--elev-1`, radius 12, padding 20 (24 on marketing), title 15/24 510. A linked card lifts 2px on hover over 180ms.
- Neutral badge: 20px, radius 6, 12px 510, `--bg-active`.
- Status pill: 20px, radius full, a 6px dot plus a label. Running uses the accent tint and a pulsing dot. Succeeded, failed and queued use their tint, base and ink colours, and queued has a hollow dot.
- Status glyph (16px): queued is a dashed circle, running a rotating 270° arc, succeeded a filled circle with a check, failed a filled circle with "!". **Status is never colour alone:** always pair it with a label or an `aria-label`.
- Kbd: 20px, radius 4, 11px 510 in the sans face (not mono), `--bg-active`, with an inset bottom hairline.

### 4.8 Toasts, empty states, skeletons

- **Toasts** are for background events only (a run finished, a webhook received, undo); form results stay inline. Bottom-right, 356px, `--bg-3`, radius 12, an icon (no coloured bars), 4s (errors 8s), paused on hover and when the tab is hidden. Enter over 400ms `ease`, and swipe to dismiss.
- **Empty states teach.** A centred column (max 400, 96px from the top) with a small illustration drawn in code from the product's own visual language, a title 15/24 510, a body 13/20 `--text-3` of at most 2 lines, and one primary action.
- **Skeletons** match the real layout exactly (same row height and columns), so nothing shifts. Bars have radius 4 on `--bg-active`, with a 1.4s shimmer that's paused under reduced motion. Show them only after 150ms, and render 8 list rows.

### 4.9 App shell and Cmd+K

```
┌ window, bg-0 ──────────────────────────────────────────────────────────┐
│ sidebar 240 (bg-0) │ 8px │ content panel (bg-1, radius 12, line-1) │ 8 │
│  workspace row 48  │     │  header 48: breadcrumb ────── actions    │   │
│  Search ⌘K 32      │     │  page content (full width, scrolls here) │   │
│  nav rows 28       │     │                                          │   │
│  plan + usage      │     │                                          │   │
│  user row 40       │     │                                          │   │
└────────────────────┴─────┴──────────────────────────────────────────┴───┘
```

- The window is 100dvh with **no document scroll**. The panel scrolls inside, with `scrollbar-gutter: stable`.
- Nav rows: 28px, radius 6, 13px (510 and `--text-1` when active, 400 and `--text-2` when idle), with a 2px gap between rows.
- Panel header: 48px, with the breadcrumb on the left (parents `--text-3`, current page `--text-1`) and page actions on the right.
- The sidebar collapses to a 48px icon rail over 220ms. Under 1024px the panel goes full bleed. Under 768px the sidebar becomes a left drawer opened from the header.
- Page changes fade in over 150ms (opacity only), and the fade doesn't replay when navigating back.
- **Cmd+K**: 640 wide at `top: 16vh`, a 52px input row, 40px items, matched characters in 590, and a keyboard-hint footer. **No animation at all**, because it's opened by keyboard dozens of times a day.

---

## 5. The signature: make the core activity visible

Every product needs one visual idea that belongs to it. Flowbit's is **the run made visible**: an arc sweeps around the running node, a packet travels down the wire to the next node, and each finished wire keeps a small label ("1 item · 340 ms"). To transfer the idea, find the product's core activity (a deploy, a sync, a payment, a build) and show its live state with motion **and** a text label, never colour alone.

How Flowbit's canvas does it (a worked example of the rules):

- **Tiles are 64×64**, radius 16, `--bg-2` plus a hairline, with a real brand icon in full colour (28px). The **caption sits under the tile** (name 13/18 510, then a mono detail line such as "POST /api/deals"), so it stays readable at any zoom.
- **The silhouette encodes the kind.** Triggers are a D-shape (left corners fully round) with a small amber entry chip. Actions are square. AI nodes are a wide 176×64 tile with the model shown inside.
- **Live state uses three cues at once:**
  - a 2px ring (dashed when queued, a 90° accent arc sweeping when running, a brief success flash, solid danger when failed)
  - an 18px corner badge (spinner, check or "!")
  - the caption's second line ("Running · 1.2s" ticking live, then "340 ms")

  Badges enter from scale 0.9, never from 0, and there's no shake.

- **Wires are orthogonal** (radius 16), 1.5px `--line-2` at rest, with no arrowheads. While running they turn accent at 40%, and a 20px packet travels along them (`stroke-dashoffset`, 900ms in-out).
- **Composite-only animation:** a conic-gradient arc masked to a ring and rotated through `@property --angle`. No shadows on idle nodes, no filters, and `will-change` only while dragging. Pause loops when off-screen or when the tab is hidden.

---

## 6. Marketing page blueprint

Mode: Persuade (`design-taste-frontend`, kind _software_). Dark by default, following the system setting. One section per screen, each one or two screens tall at 1440×900. Equal left and right content edges on the rails.

- **Header:** 64px (56 on phones), sticky, `color-mix(in oklab, var(--bg-0) 80%, transparent)` with `backdrop-filter: blur(20px)`. A bottom hairline appears only after 8px of scroll. Links are 13px `--text-3`, turning `--text-1` on hover. The CTAs are a ghost "Log in" pill and a primary "Start free" pill, both 32px. On phones, a full-screen menu with 56px rows.
- **Section anatomy:** `padding: var(--section-y) 0`, then a mono eyebrow ("01 / Build"), 16px, the two-tone H2, 16px, an optional lead (`--text-3`, max 560px), then 64px (48 tablet, 40 phone) to the content.
- **The section sequence that worked:**
  1. **Hero:** a left-aligned H1 (max 760px), lead, two 40px pill CTAs and one hard fact line. Then a **full-width product frame** (1344px, radius 20, `--elev-frame`) running the **real app components** on a scripted loop of about 9s. The loop pauses on hover, off-screen and in hidden tabs, and has a pause button. On phones, design a portrait frame rather than shrinking the desktop one. The hero has one entrance on load: text and frame fade and rise 12px with 60/120/200ms delays over 600ms. Under reduced motion, show the finished state.
  2. **"Works with" band:** real logos, monochrome at rest and full colour on hover. Say "Works with", never "Trusted by", unless there really are customers.
  3. **How it works:** a light "lab" band (switch the section to light tokens), with a sticky step list on the left and large explainer scenes on the right. Scenes are vector animations (Rive) or code, never screenshots. They lazy-load near the viewport and show posters under reduced motion or on failure.
  4. **Bento:** a 3×2 grid with 32px gaps. Cells are radius 16, padding 24, with two-tone titles at the bottom-left. **Each cell holds a working fragment of the real product** with a 2.5–4s loop that pauses off-screen.
  5. **"Inspect any…" split** (Stripe docs style): a list on the left and a detail or JSON panel on the right. It autoplays until the visitor interacts, then stops.
  6. **Pricing:** hairline columns with no boxes, plus a compact comparison table. Real figures only.
  7. **FAQ:** two columns, with the heading on the left third and an accordion on the right two thirds (56px rows, chevron rotates over 200ms).
  8. **Final CTA:** the only centred section, on the product's ground pattern, with one line drawing itself in once (the page's second dealt moment).
  9. **Footer:** a top hairline, the mark and a one-liner, link columns and a small legal line.
- **Motion budget:** everything is code-built with real components (CSS and Motion), except the one explainer, which may be Rive. No Rive in the hero. No scroll-jacking or scroll-scrubbing.
- **Copy rules:**
  - Headings name things, and buttons are a verb plus an object.
  - One hard fact on the first screen.
  - **No invented numbers, customers or testimonials.**
  - No slop words ("seamless", "powerful", "unlock", "supercharge", "elevate").
  - No "X. No Y." or "Not X. Y." aphorisms (the `impeccable` hook flags them).
  - Spelling stays consistent throughout.
- **Explainer animations (Rive):** desktop 1600×900 and phone 900×1200 artboards, drawn as vectors in the product's own visual language. The smallest text is 26px on desktop and 34px on phone, so it stays legible when scaled down. Control them through a view model (`play`, `hover`, `reduced`, `dark`). A runtime export only contains the main artboard plus artboards marked as components, so mark every other artboard as a component.

---

## 7. Motion principles

1. **Motion follows frequency.**
   - Things used 100+ times a day don't animate: Cmd+K, shortcuts, keyboard navigation, switching items in a docked panel.
   - Things used tens of times a day get 120–180ms colour or opacity changes only.
   - Occasional things (dialogs, sheets, toasts) get their standard motion.
   - Rare moments may delight.
2. **Motion means state.** In the app it only says: this is running, this finished, this appeared, this left, this was pressed. On marketing, motion explains.
3. **Easing:** ease-out for anything the user caused, ease-in-out for anything travelling, linear for anything continuous. **Never ease-in.** Use the custom curves, and the CSS keywords only for hovers and toasts.
4. **Fast in, faster out:** popovers 180/140ms, dialogs 220/160ms, sheets 320/220ms.
5. **Interruptible by default.** Use CSS transitions, not keyframes, for anything that can be retriggered. Springs always have `bounce: 0`.
6. **Origin-aware.** Popovers scale from their trigger and dialogs from the centre. **Nothing animates from `scale(0)`**.
7. **Composite only:** `transform`, `opacity`, `clip-path`, and `blur()` up to 2px. Layout properties change only through Motion's `layout` where the content needs it.
8. **Two variants of everything.** Under `prefers-reduced-motion`: no translate, scale, sweeps, packets or loops. Opacity and colour changes stay, and loops show their end state.
9. **No page-load choreography in the app.** Only the marketing hero has an entrance.
10. **Hover only where hover exists:** every hover effect sits inside `@media (hover:hover) and (pointer:fine)`.

---

## 8. Mobile, accessibility and robustness

- **WCAG 2.2 AA** in both themes. Every control is reachable by keyboard, with visible focus rings.
- An **axe check in the e2e suite** for every primary screen at **1440 and 390 wide, in both themes**.
- **Touch:**
  - 44px hit areas via `::before`, without widening the page.
  - `-webkit-tap-highlight-color: transparent` and `-webkit-text-size-adjust: 100%`.
  - `user-select: none` on labels and buttons.
  - 16px inputs on coarse pointers.
  - A `theme-color` meta per scheme, read from the same token as `--bg-0`. Don't copy the hex.
  - `100dvh`, never `100vh`.
- Safe areas (`viewport-fit=cover`) only together with real safe-area padding, checked on a real device.
- **No layout shift.** Skeletons match the real layout, media and explainers reserve their aspect ratio, fonts have metric-matched fallbacks, and numbers are tabular. CLS should be at most 0.01 on every route at both widths.
- **Before hydration:** buttons may ignore clicks for **at most about 2s**, then work even if JS never arrives. Never leave controls dead forever.
- **Worst-case data:** long names, unbreakable emails, one-letter names, RTL text (`dir="auto"`), emoji, huge counts and durations ("192m 04s"), zero items and missing fields. Truncated text gets a tooltip. Cap user-entered lengths.
- **A gallery page** (`/gallery`) shows every primitive in every state, with a "worst case" data toggle.

---

## 9. Implementation conventions

- Tokens live in the global stylesheet as CSS variables, with `light-dark()` and `@theme`, and utilities named after the variables. No arbitrary values or raw hex in components.
- One component per file. Feature folders, with shared visual primitives in `components/kit/`. Features don't import each other's private `lib/` or `store/`.
- Client state in **Zustand**, with selectors fine enough that a live item doesn't re-render the whole view. Server data in **TanStack Query**.
- **Motion for React** (`motion/react`) for JS-driven motion, CSS for everything else.
- Record the visual system and every significant deviation in an ADR (`docs/adr/NNNN-visual-system.md`).
- Tests that guard the design:
  - a contrast test against the token values
  - a CSS ↔ TS motion-token parity test
  - axe e2e at 1440 and 390 in both themes
  - a layout-shift check on the marketing page
  - a contract test for any Rive file's artboards and sizes

---

## 10. Definition of done for any screen

- [ ] Uses only tokens, with spacing on the 4px scale and edges aligned to the gutter.
- [ ] Type follows the ladder: 13px app base, weights 400/510/590, tabular numbers.
- [ ] The accent only marks live, focused or selected things, and status is never colour alone.
- [ ] Every interactive part has hover (fine pointers only), focus-visible, active, disabled, pending and error states.
- [ ] Async actions use pending → success, with errors inline.
- [ ] Reduced-motion variant, with no layout shift and skeletons in the real shape.
- [ ] Checked at 1440 and 390, dark and light, with axe clean.
- [ ] Survives `break-ui` worst-case data.
- [ ] No glows, gloss, tinted icon tiles, `transition: all`, scale-from-0 or ease-in.

---

## 11. Starter prompt for a new project

> Read `design-directions.md` in the project root and follow section 0: run the skill preflight and ask me for any missing skills, then write `docs/design/direction.md` for this product (references measured at 1440 and 390, the accent, the core activity to make visible, the marketing section plan). Then build the tokens, the primitives with a `/gallery` page, the screens and the marketing page, and finish with the section 12 polish sequence. Use `emil-design-eng` for every design decision.

---

## 12. The process that produced this design

1. **Research before taste.** Screenshot the references (Linear, Stripe and a domain reference) at 1440 and 390, both above the fold and full page. Measure padding, row heights, type and colours. Write `docs/design/direction.md` with the stance, anti-goals (what looks generic and why), tokens, component anatomy, every screen, the signature and the marketing plan. Record it in an ADR.
2. **Tokens first,** with the contrast test and the motion parity test.
3. **Primitives** (button, inputs, overlays, data display), each with gallery entries for every state and the worst-case toggle.
4. **App shell, then each screen.** Keep component APIs stable, so screens mostly change classes and layout.
5. **The signature visual** (the live-activity language), then the **marketing page**, then the explainer animations last.
6. **Final polish, in this order, fixing each pass before the next:**
   1. `break-ui`
   2. `fix-layout-shift`
   3. `mobile-native`
   4. `review-animations`
   5. `emil-design-eng`
   6. an `impeccable` critique of every primary screen (ideally by a second, independent reviewer)
   7. a dedicated **spacing sweep**: padding, gaps and alignment between sections, rows, panels, headers and cards at 1440 and 390
7. **Code review** on two axes (standards and spec), then fix everything it finds.
8. **Screenshot set:** every screen at 1440 and 390, dark and light, collected into an `index.html` grid for review.
