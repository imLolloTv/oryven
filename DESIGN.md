# Design System — Oryven

<!-- impeccable:design-schema 1 -->

## Visual World

**Cobalt Blue & Carbon** _(dark-only, Operate + Cinema Experience mode)_.

Oryven pairs matte carbon-obsidian grounds (`#0E0E10` / `#141417` / `#18181B` / `#222226` / `#2A2A2F`) and bone-white ink (`#F4F4F5`) with a crisp **Cobalt Blue** accent (`#2563EB` solid CTAs, `#3B82F6` focus/progress/borders, `#60A5FA` hover/active ink on dark), self-hosted **DM Sans** typography, untinted full-color media artwork, and purposeful frosted glassmorphism reserved strictly for floating chrome (dialogs, popovers, command palette, toasts, sticky desktop/mobile headers, mobile floating dock, and hero metadata pills).

## Color Tokens

Source of truth: [apps/web/src/index.css](apps/web/src/index.css)

| Role             | Token                                                    | Value                       | Usage                                                 |
| :--------------- | :------------------------------------------------------- | :-------------------------- | :---------------------------------------------------- |
| Canvas           | `--color-canvas` / `--oryven-bg`                         | `#0E0E10`                   | Primary application ground (dark-only)                |
| Sidebar / Inset  | `--color-canvas-subtle` / `--oryven-bg-secondary`        | `#141417`                   | Desktop rail, inputs, inset rows, nested panels       |
| Surface          | `--color-surface` / `--oryven-surface`                   | `#18181B`                   | Cards, Next Up items, timeline entries                |
| Elevated Surface | `--color-surface-elevated` / `--oryven-surface-elevated` | `#222226`                   | Secondary buttons, elevated panels                    |
| Hover Surface    | `--color-surface-hover` / `--oryven-surface-hover`       | `#2A2A2F`                   | Interactive surface hover                             |
| Primary Ink      | `--color-ink` / `--oryven-text`                          | `#F4F4F5`                   | Headings, primary copy (~17:1 on canvas)              |
| Subtle Ink       | `--color-ink-subtle`                                     | `#D4D4D8`                   | Body paragraphs, tag labels                           |
| Secondary Ink    | `--color-ink-secondary` / `--oryven-text-secondary`      | `#A1A1AA`                   | Supporting labels, metadata (~7.4:1 on canvas)        |
| Muted Ink        | `--color-ink-muted` / `--oryven-text-muted`              | `#8E8E98`                   | Captions, placeholders, timestamps (≥5.5:1 on canvas) |
| Hairline Border  | `--oryven-border`                                        | `rgba(244, 244, 245, 0.09)` | Section dividers, card borders                        |
| Strong Border    | `--oryven-border-strong`                                 | `rgba(244, 244, 245, 0.16)` | Hover borders, interactive outlines                   |
| Primary Accent   | `--color-accent` / `--oryven-accent`                     | `#3B82F6`                   | Focus rings, active borders, progress bars            |
| Solid CTA Accent | `--color-accent-solid` / `--oryven-accent-solid`         | `#2563EB`                   | Primary CTA buttons with `#FFFFFF` ink (5.17:1 AA)    |
| Accent Hover     | `--color-accent-hover` / `--oryven-accent-hover`         | `#60A5FA`                   | Active labels, link hover, selected option ink        |
| Accent Active    | `--color-accent-active` / `--oryven-accent-active`       | `#1D4ED8`                   | Pressed state for primary buttons                     |
| Ink on Accent    | `--color-accent-ink` / `--oryven-accent-ink`             | `#FFFFFF`                   | Crisp white ink on Cobalt Blue solid buttons          |
| Success          | `--color-state-emerald` / `--oryven-success`             | `#34D399`                   | Completed states, saved confirmations                 |
| Warning / Rating | `--color-state-amber` / `--oryven-warning`               | `#F59E0B`                   | Star ratings and warning badges                       |
| Danger           | `--color-state-crimson` / `--oryven-danger`              | `#EF4444`                   | Destructive actions, errors, alerts                   |
| Info             | `--color-state-sky` / `--oryven-info`                    | `#60A5FA`                   | Episode codes, TV indicators, secondary tags          |

## Typography & Layout Architecture

- **Primary UI family:** Self-hosted `DM Sans` variable WOFF2 (`apps/web/public/fonts/`), preloaded in `apps/web/index.html` with `font-display: swap` and zero external font CDN requests.
- **Desktop (`lg:` and up):** Collapsible left rail grouped into 3 functional domains (`Tracking`, `Archive & Insights`, `Social & Tools`) + sticky top utility bar (`h-14`) with live route context, global `⌘K` command search pill, and one-click `+ Quick Add`.
- **Dashboard (`/`):** Top personal band with inline 4-metric Archive Telemetry strip + 12-column asymmetric workspace (compact horizontal Next Up queue & poster shelves on left, sticky Recently Watched diary rail on right, full-width 52-week Heatmap & Trending below).
- **Media Details:** Edge-to-edge widescreen bleeding backdrop melting seamlessly into canvas, sculpted poster frame, frosted genre pills, and horizontal-scrollable mobile cast rail.
- **Discover:** Unified filter command bar + `#1 Trending` editorial Spotlight card on page 1.
- **Settings:** Linear-style 2-column split layout with sticky vertical tab rail on desktop and horizontal scrollable tabs on mobile.
- **Mobile & PWA (`< lg`):** Sticky frosted header + 4-item floating bottom dock (`.oryven-dock`) + frosted More bottom sheet.
