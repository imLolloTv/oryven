# Design System — Oryven

<!-- impeccable:design-schema 1 -->

## Visual World

**Cobalt Blue & Carbon** _(dark-only, Operate mode, built on the Repertory Cinematheque Programme architecture)_.

Oryven pairs matte obsidian-charcoal grounds (`#0E0E10` / `#141417` / `#18181B`) and bone-white ink (`#F4F4F5`) with a crisp **Cobalt / Electric Blue** (`#3B82F6` / `#60A5FA`) accent for primary CTAs, active navigation, focus rings, and interactive states, while keeping movie, TV, and anime posters untinted and reserving semantic hues for state signals (emerald watched/success, amber star ratings/warnings, crimson danger).

## Color Tokens

Source of truth: [apps/web/src/index.css](file:///c:/Users/Administrator/Documents/GitHub/oryven/apps/web/src/index.css)

| Role             | Token                       | Value                       | Usage                                                      |
| ---------------- | --------------------------- | --------------------------- | ---------------------------------------------------------- |
| Canvas           | `--oryven-bg`               | `#0E0E10`                   | Primary application ground (dark-only)                     |
| Sidebar / Inset  | `--oryven-bg-secondary`     | `#141417`                   | Desktop rail, inputs, inset rows, nested panels            |
| Surface          | `--oryven-surface`          | `#18181B`                   | Cards, Next Up items, timeline entries                     |
| Elevated Surface | `--oryven-surface-elevated` | `#222226`                   | Hover states, dialogs, dropdowns                           |
| Hover Surface    | `--oryven-surface-hover`    | `#2A2A2F`                   | Interactive surface hover                                  |
| Primary Ink      | `--oryven-text`             | `#F4F4F5`                   | Headings, primary copy (~17:1 on canvas)                   |
| Secondary Ink    | `--oryven-text-secondary`   | `#A1A1AA`                   | Supporting labels, metadata (~7.4:1 on canvas)             |
| Muted Ink        | `--oryven-text-muted`       | `#8E8E98`                   | Captions, placeholders, timestamps (≥5.5:1 on canvas)      |
| Hairline Border  | `--oryven-border`           | `rgba(244, 244, 245, 0.09)` | Section dividers, card borders                             |
| Strong Border    | `--oryven-border-strong`    | `rgba(244, 244, 245, 0.16)` | Hover borders, interactive outlines                        |
| Primary Accent   | `--oryven-accent`           | `#3B82F6`                   | Primary CTAs, active nav pills, progress bars, focus rings |
| Accent Hover     | `--oryven-accent-hover`     | `#60A5FA`                   | Hover state, active labels, selected dropdown indicators   |
| Accent Active    | `--oryven-accent-active`    | `#2563EB`                   | Pressed state for primary buttons                          |
| Ink on Accent    | `--oryven-accent-ink`       | `#FFFFFF`                   | Crisp white ink on Cobalt `#3B82F6` primary CTAs           |
| Success          | `--oryven-success`          | `#34D399`                   | Completed states, saved confirmations, catalog badges      |
| Warning / Rating | `--oryven-warning`          | `#F59E0B`                   | Star ratings and warning badges                            |
| Danger           | `--oryven-danger`           | `#EF4444`                   | Destructive actions, errors, alerts                        |
| Info             | `--oryven-info`             | `#60A5FA`                   | Episode codes, TV indicators, secondary tags               |

## Typography

- **Primary UI family:** `Inter` (`--font-sans`), loaded in `apps/web/index.html`.
- **Scale & hierarchy:** Fixed `rem` scale suited for Operate mode (`text-2xl sm:text-3xl` page titles, `text-base sm:text-lg` programme section headings, `text-sm` body/controls, `text-xs` metadata).
- **Tabular numerals:** Always apply `tabular-nums` on counts, episode progress (`6/10`), ratings (`9.0/10`), runtimes, dates, and table columns.
- **No eyebrow kickers:** Headings carry their own weight without decorative uppercase kickers above them.

## Layout & Navigation Architecture

- **Desktop (`lg:` and up):** Collapsible left rail (`w-60` expanded / `w-[72px]` collapsed, persisted in `oryven.sidebar.collapsed`), quick search trigger (`⌘K`), hairline-divided main workspace (`max-w-[1360px]`).
- **Mobile & Installed PWA (`< lg`):**
  - Translucent sticky top header respecting `env(safe-area-inset-top)` with brand mark, quick search, and profile shortcut.
  - **iOS-style floating bottom navbar (`.oryven-dock`)** centered above `env(safe-area-inset-bottom)` with **exactly 4 items**: `Home`, `Discover`, `Library`, and `More`.
  - **More bottom sheet** (`<dialog open aria-modal="true">`) presenting secondary destinations (`Collections`, `History`, `Calendar`, `Statistics`, `Community`, `Profile`, `Settings`, `Plugins & Import`, `Admin`, and `Sign out`) in a 2-column touch grid.
  - Touch targets meet a minimum of 44px (`min-h-11` / `min-h-[48px]`) on mobile; `ToastProvider` clears the dock (`bottom-24 sm:bottom-5`).

## Components & Media Treatment

- **Shared primitives:** All 16 primitives in `packages/ui/src/components/` (`Button`, `Card`, `Badge`, `Input`/`Select`/`Textarea`, `Tabs`, `Dialog`, `DropdownMenu`, `ContextMenu`, `EmptyState`, `ProgressBar`, `Pagination`, `Skeleton`, `ToastProvider`, `Tooltip`, `Avatar`, `Breadcrumb`).
- **Untinted posters:** `MediaPoster` and `MediaCard` keep full-color artwork untinted inside crisp 1px frames; status badges and ratings ride cleanly at frame corners rather than washing over artwork.
- **Motion:** Fluid, tactile transitions (route enter glide `.animate-page-enter`, staggered poster grids `.stagger-grid`, poster hover lift/zoom, springy press feedback, custom portaled `Select` and `Dialog` transitions) with full `prefers-reduced-motion: reduce` support.

## Accessibility & i18n

- **WCAG 2.1 AA:** All body/secondary/muted inks pass ≥4.5:1 contrast; semantic portaled `<dialog>` and custom ARIA combobox/listbox `<Select>`; `:focus-visible` Cobalt rings; skip-to-content link; keyboard shortcuts (`Escape`, `⌘K`).
- **Internationalization:** Lightweight `I18nProvider` + `useI18n()` in `apps/web/src/i18n/` with English (`en`) dictionary ready for additional locales (such as Italian) without component refactoring.

## Anti-Goals (Do Not Reintroduce)

- No light theme (dark-only by product decision).
- No purple/violet accents (`#8c7ae6`) or decorative radial background glows.
- No glassmorphism on standard cards or panels (translucent blur is reserved strictly for the mobile floating dock `.oryven-dock` and top mobile header).
- No streaming-service promotional hero banners or autoplay carousels.
