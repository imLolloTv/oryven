# Oryven Design System (`DESIGN_SYSTEM.md`)

> Single source of truth for Oryven's **Cobalt Blue & Carbon** design system and structural UX architecture across `apps/web` and `packages/ui`.

---

## 1. Color Primitives & Semantic Tokens

Defined in `apps/web/src/index.css` via Tailwind v4 `@theme` and `:root` custom properties.

### Surfaces

| Token                      | Hex       | Role                                                      |
| :------------------------- | :-------- | :-------------------------------------------------------- |
| `--color-canvas`           | `#0E0E10` | Root viewport background                                  |
| `--color-canvas-subtle`    | `#141417` | Collapsible desktop sidebar, input fields, recessed rails |
| `--color-surface`          | `#18181B` | Standard cards, Next Up queue rows, timeline entries      |
| `--color-surface-elevated` | `#222226` | Secondary buttons, elevated panels                        |
| `--color-surface-hover`    | `#2A2A2F` | Interactive hover surface                                 |

### Ink & Accent

| Token                   | Hex       | Ratio / Usage                                            |
| :---------------------- | :-------- | :------------------------------------------------------- |
| `--color-ink`           | `#F4F4F5` | ~17:1 on canvas — headings, primary copy                 |
| `--color-ink-secondary` | `#A1A1AA` | ~7.4:1 on canvas — metadata, nav links                   |
| `--color-ink-muted`     | `#8E8E98` | ≥5.5:1 on canvas — captions, timestamps                  |
| `--color-accent-solid`  | `#2563EB` | Primary button fill (`#FFFFFF` ink = **5.17:1 WCAG AA**) |
| `--color-accent`        | `#3B82F6` | Focus rings, progress bars, active borders               |
| `--color-accent-hover`  | `#60A5FA` | Active navigation ink, link hover, selected state        |
| `--color-accent-active` | `#1D4ED8` | Pressed state for primary CTA                            |

---

## 2. Typography & Offline Self-Hosting

- **Typeface:** Self-hosted `DM Sans` variable WOFF2 (`400–700` normal, `400–600` italic, `latin` + `latin-ext` in `apps/web/public/fonts/`) with `<link rel="preload">` and `font-display: swap` (zero external CDN requests).
- **Numerals:** `tabular-nums` on all ratings, episode codes (`S01E02`), episode counts, runtimes, dates, and stats.

---

## 3. Structural & Navigation Architecture

- **Global Shell (`AppShell.tsx`):**
  - 3-domain desktop sidebar (`Tracking`, `Archive & Insights`, `Social & Tools`) + collapsible rail (`w-60` / `w-[72px]`).
  - Sticky desktop top utility bar (`h-14`, `backdrop-blur-md`) with live route indicator, global `⌘K` Command Palette launcher (with full `↑`/`↓`/`Enter` keyboard navigation), and global `+ Quick Add`.
  - Mobile floating bottom dock (`.oryven-dock`) + frosted More bottom sheet (`<dialog>`).
- **Core Pages:**
  - **Dashboard (`OverviewPage.tsx`):** Inline Archive Telemetry strip + 12-column two-column workspace (compact horizontal Next Up queue + poster shelves on left, sticky Recently Watched diary rail on right).
  - **Media Details (`MediaDetailLayout.tsx`):** Edge-to-edge bleeding cinema backdrop (`fetchPriority="high"`) melting into `#0E0E10` canvas + horizontal-scrollable mobile cast rail.
  - **Discover (`DiscoverPage.tsx`):** Unified search/filter command bar + `#1 Trending` editorial Spotlight card on page 1.
  - **Settings (`SettingsPage.tsx`):** 2-column sticky vertical tab rail on desktop (`lg:grid-cols-[230px_1fr]`), horizontal scrollable tabs on mobile.

---

## 4. Motion, Glassmorphism & Performance

- **Glassmorphism:** `.oryven-glass`, `.oryven-glass-panel`, and `.oryven-dock` applied strictly to floating layers, with automatic solid fallback under `html.low-power`.
- **Motion:** Micro `140ms`, component `190ms`, route enter `180ms` (`4px`), stagger `16ms` capped at `120ms`, `prefers-reduced-motion: reduce` respected everywhere.
