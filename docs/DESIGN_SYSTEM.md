# Design System

Visual language of the ECR S&T Management System. Tokens live in
`frontend/app/globals.css` (CSS variables + Tailwind `@theme`); shared
components live in `frontend/components/shared/` and `frontend/components/ui/`.

## Colour palette

| Token | Value | Use |
| --- | --- | --- |
| `--nav` | `#10233b` | Sidebar background |
| `--nav-surface` | `#172f49` | Sidebar account panel, brand chip |
| `--nav-active` | `#21486b` | Active sidebar item |
| `--nav-hover` | `#1a3854` | Sidebar hover |
| `--primary` | `#2563a6` | Primary actions, links, accents, active tabs |
| `--primary-hover` | `#1d4f86` | Primary button hover |
| `--background` | `#f3f6fa` | Application background (cards lift off it) |
| `--card` | `#FFFFFF` | Panels, tables, top bar |
| `--secondary` | `#f7f9fc` | Table headers, subtle surfaces, row hover |
| `--foreground` | `#17263b` | Primary text |
| `--muted-foreground` | `#53657a` | Secondary text, table headers, field labels |
| `--muted-text` | `#718096` | Tertiary text, placeholders, axis labels |
| `--border` | `#e1e7ef` | Standard borders, row separators |
| `--border-strong` | `#cbd5e1` | Input borders, strong separators |
| `--ring` | `#2563a6` | Focus ring |
| `--success` / `--success-bg` | `#16805b` / `#eaf7f0` | Completed, verified, positive figures |
| `--warning` / `--warning-bg` | `#a66b12` / `#fff6e5` | Pending, returned, attention |
| `--critical` / `--critical-bg` | `#c43d43` / `#fdeff0` | Errors, overdue, blocking issues |
| `--info` / `--info-bg` | `#2563a6` / `#edf4fc` | Informational, submitted state |

Colour semantics are strict: blue = primary action/navigation, green =
success, amber = pending/attention, red = errors and overdue work. Colour is
never decorative; every status is also labelled in text.

### Chart palette

`--chart-1…7` (mirrored as hex literals in
`components/charts/palette.ts::CHART_PALETTE`, because SVG attributes cannot
resolve `var()` — keep both in sync):

| Token | Hex | Typical use |
| --- | --- | --- |
| `--chart-1` | `#2b6cb0` | primary series, default bars |
| `--chart-2` | `#6e9fd0` | secondary series, heatmap `partial` |
| `--chart-3` | `#147d79` | teal series (reported manpower) |
| `--chart-4` | `#23966f` | green series |
| `--chart-5` | `#d99a32` | amber series, heatmap `pending` |
| `--chart-6` | `#d65355` | red series, heatmap `missing` |
| `--chart-7` | `#a3b3c6` | neutral series |

Semantic status colours (`palette.ts::STATUS_COLORS`): `completed #16805b`,
`in_progress #2563a6`, `overdue #c43d43`, `planned #a3b3c6`,
`on_hold #a66b12`, `cancelled #718096`. Heatmap states
(`HEAT_STATE_COLORS`): `complete #16805b`, `partial #6e9fd0`,
`pending #d99a32`, `missing #d65355`, `none #e7ecf2`. Chart chrome
(`CHART_TOKENS`): grid/axis `#e1e7ef`, axis text `#718096`, bar track
`#edf2f8`, surface `#ffffff`.

## Typography

- Family: **Inter** (self-hosted via `next/font`, `--font-inter`) with the
  system stack as fallback. No runtime font requests.
- Sentence case everywhere; uppercase reserved for organisational
  abbreviations (ECR, S&T, DPR, CSTE, SSE, OFC, ABS…).

| Role | Size / line-height | Weight |
| --- | --- | --- |
| Page title (`PageHeader h1`) | 26px / 32px | 600 |
| Section heading (`h2`) | 17px / 24px | 600 |
| Panel / chart heading | 15px / 24px | 600 |
| Subsection (`h3`) | 14px / 20px | 600 |
| Body | 14px / 22px | 400 |
| Table data | 14px | 400 |
| Table header | 12.5px | 600, `--muted-foreground` |
| Secondary text | 12–12.5px | 400 |
| Metric values (`MetricStrip`, `StatBoxes`) | 30px / 36px | 600 |
| Dashboard figure (workflow strip) | 24px / 28px | 600 |
| Sidebar nav item | 14px / 20px | 400 (active 500) |

`font-variant-numeric: tabular-nums` (`.num`) applies to counts, dates,
percentages, quantities and every numeric table cell.

## Spacing, size and radius

- Spacing scale: 4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 px.
- Page padding (main): 24px mobile → 40px desktop; section gap 16px; panel body padding 20px.
- Inputs and standard buttons: **40px** (`h-10`); compact toolbar buttons
  and secondary buttons: **32px** (`h-8`); table rows ≈44px (compact 36–40px).
- Radius tokens: **4px** chips/bars, **6px** buttons/inputs/badges
  (`rounded-md`), **8px** panels and table shells (`rounded-lg`), **10px**
  (`rounded-xl`).
- Borders over shadows. Shadows reserved for dropdowns, dialogs, the mobile
  drawer and the sticky entry action bar (`0 1px 3px rgba(23,33,43,.08)`).

## Components

| Component | File | Notes |
| --- | --- | --- |
| `PageHeader`, `Breadcrumbs` | `shared/PageHeader.tsx` | 24px title + subtitle + actions; breadcrumbs only where the top bar has no trail |
| `Panel` | `shared/Panel.tsx` | Borderless white card (structure comes from the grey page behind it) — no header rule, generous padding, `flush` variant for tables |
| `StatBoxes` | `shared/StatBox.tsx` | Big colour-coded work tiles for dashboards (30px tabular numbers on tinted backgrounds); counts link to the matching filtered list |
| `Toolbar`, `Field`, `SelectControl`, `TextInput`, `SearchInput`, `EmptyState`, `LoadingRows` | `shared/Controls.tsx` | Borderless toolbar (filters sit on the page), 40px controls, visible 13px labels |
| `DataTable`, `TableShell`, `NumericCell`, `TextCell` | `shared/Table.tsx` | Sentence-case headers, sticky header, tabular numerals, optional `compact` |
| `MetricStrip`, `ProgressBar` | `shared/MetricStrip.tsx` | Quiet single-surface KPI strip with hairline separators (HQ dashboard, project/admin summaries); 1.5px progress bars with colour bands |
| `DashboardFilters` | `shared/DashboardFilters.tsx` | URL-persisted filter row: range preset + custom dates, division/project/category/status selects, removable chips, Reset, Export — see [UI components](UI_COMPONENTS.md) |
| Chart kit | `charts/` | `ChartPanel`, `InteractiveDonut`, `HorizontalBars`, `StackedBars`, `TrendChart`, `ReportingHeatmap`, `DeadlineTimeline`, `ChartLegend`/`ChartTooltip`/`ChartSkeleton`, `palette.ts` — conventions below and in [UI components](UI_COMPONENTS.md) |
| `StatusBadge`, `DelayBadge`, `statusTone` | `shared/StatusBadge.tsx` | Dot + label chip; single source of status colour |
| `Button` / `buttonVariants` | `ui/button.tsx` | Variants default/outline/secondary/ghost/destructive; sizes xs(24)/sm(32)/default(40) |
| Sidebar/topbar shell | `layout/AppShell.tsx` | Collapsible navy sidebar with per-role nav (`navForRole`), review pill, SSE **New DPR** button, account menu; white top bar |
| Step indicator, import panels | `components/excel/` | Upload → Review → Confirm wizard |

## Navigation

- **Sidebar** (236px expanded / 68px collapsed, preference persisted in
  `localStorage` key `ecr-sidebar-collapsed`): deep navy, **flat lists — no
  section groups**. `AppShell.tsx::navForRole` returns one list per role:

  | Role | Items |
  | --- | --- |
  | CSTE | Dashboard · Divisions · Projects · Reports · Employees |
  | Deputy CSTE | Dashboard · Projects · **Review reports** · Reports · My team |
  | SSE | Dashboard · My projects · My reports |

  Items render only when the session grants a permission, so the list can
  shorten further. Active item: `--nav-active` background, white text.
- **Review count pill:** the Deputy CSTE's *Review reports* item shows a
  numeric pill fed by `/dashboard/pending-actions/` (`awaiting_verification`,
  polled every 60 s, hidden at zero); when the sidebar is collapsed it becomes
  a small amber dot.
- **New DPR button:** SSE sessions get a full-width primary button above the
  account area in the sidebar footer, linking to `/portal/reports/daily/entry`.
- **Account menu** (sidebar footer, initials avatar, name, designation · unit,
  version line): *My profile* and *Sign out* for everyone; **Settings** only
  for the CSTE.
- **Top bar** (56px): sidebar toggle only — the page title below is the
  single source of location, so no breadcrumb trail repeats it. No account
  duplication (the account lives in the sidebar footer).
- Sidebar micro-labels (brand subtitle, designation · unit): 11.5px
  `#8ba0b4`.

**Screen density rules.** Role dashboards open with **StatBoxes** (my
workspace, division pages) or the headquarters **MetricStrip** — quiet
headline counts whose tiles double as links to the filtered lists. Role
dashboards then show at most two content panels (workspace: today's
reporting + projects; division Overview: performance bars + status donut +
project register).

The **analytics views** (headquarters Overview / Reporting / Project
analytics tabs, division Analytics tab) are the deliberate exception: they
are read-only monitoring surfaces built from `ChartPanel`s — KPI strip,
donut, bar lists, trend, coverage heatmap, timeline — arranged as 2/3 + 1/3
or 2-up grids at `xl`, each with an explicit subtitle (metric, unit,
period) and a drill-down target. Their controls are read-only (range,
filters, sort, view toggles) and never write data; counts and rows link
through to the underlying lists instead of duplicating a second table of
the same rows. The reports module follows the same discipline: **role tabs**
(CSTE: Verified · Weekly · Consolidated; Deputy: Pending review · Verified ·
Returned · Weekly; SSE: All my reports · Drafts · Pending review · Returned ·
Verified) plus one filter toolbar and one table.

**Chart conventions.** Charts live behind `ChartPanel` (title, subtitle,
actions slot, 260px default body), use `CHART_PALETTE`/`STATUS_COLORS` for
colour, always print their values in text (legend, end-of-bar number,
tooltip), and render `ChartSkeleton` while loading / `ChartEmptyState` when
empty — never a page-level error. Filters for dashboard screens go through
`DashboardFilters` so state stays in the URL.

## Status indicators

One component (`StatusBadge`) with a single tone map:

| Tone | Labels |
| --- | --- |
| neutral grey | Draft, Planned, Not started, Medium |
| blue (`info`) | Pending review (report `submitted`), In progress |
| amber (`warning`) | Returned for correction, Awaiting review, On hold, High |
| green (`success`) | Verified (report `reviewed` **and** historical `approved`), Completed, Active |
| red (`critical`) | Critical, overdue states |
| grey-muted (`muted`) | Low, Cancelled, Inactive, Expired |

Daily-report labels are exactly: **Draft · Pending review · Verified ·
Returned for correction** — the stored values stay `draft`/`submitted`/
`reviewed`/`returned`/`approved`, so `approved` simply presents as *Verified*.
There is no approval step in the interface.

Presentation is a **small dot plus plain text** — no chip backgrounds, never
colour alone. Tables stay calm because status reads as typography, not badges.

## Responsive breakpoints

Mobile-first with desktop as the primary target:

| Width | Behaviour |
| --- | --- |
| < 1024px | Sidebar hidden; hamburger opens the drawer; grids collapse to one column; tables scroll horizontally inside their shell |
| ≥ 1024px | Persistent sidebar (collapsible), multi-column layouts |
| ≥ 1280px | Full dashboard arrangements (2/3 + 1/3 splits) |

Verified without page-level horizontal overflow at 390×844, 1280×800,
1366×768 and 1440×900. A global `.grid > * { min-width: 0 }` rule keeps
table-heavy grid children from blowing out small screens — wide tables
scroll inside their own shell. The daily entry sheet scrolls horizontally inside
the table only, with a frozen activity column.

## Imagery, logo and progress colour

- **Official logo:** `public/ecr-logo.svg` (East Central Railway badge from
  Wikimedia Commons) with `public/ecr-logo.jpg` as raster reference. Used in
  the sidebar brand, login header, about header and as the favicon
  (`app/icon.svg`). Displayed on a white chip so it stays legible on navy.
- **Photography:** free-license Unsplash imagery in `public/images/` —
  `login-night-web.jpg` (night platform, login panel background at 40% under
  a navy gradient) and `train-sunset-web.jpg` (about-page hero band with a
  left-to-right navy scrim). Photography is decorative (`alt=""`), never
  behind form controls at full strength.
- **Progress colour coding** (`ProgressBar`): grey `#a3b3c6` = nothing
  reported · blue `#2563a6` = under way · green `#16805b` = 100 % complete ·
  amber `#a66b12` = on hold · red `#c43d43` = overdue or over-completed.
  The percentage label matches the bar tone. Call sites pass `overdue` /
  `onHold` from real data (delayed counts, `is_overdue`, `days_overdue`,
  `activity.overdue`, negative balance) — never from decorative rules.

## Accessibility

- WCAG 2.2 AA as a target (contrast checked for all token pairs; text
  ≥ 12px, body 14px).
- Visible `:focus-visible` ring (`2px var(--ring)`) on every interactive
  element; inputs use a 2px `primary/25` ring.
- Semantic HTML: real tables with `scope="col"`, labelled inputs,
  `aria-current` on active nav, `aria-expanded` on collapsibles,
  `role="alert"`/`role="status"` for errors and confirmations.
- Status never relies on colour alone (dot + text label).
- Charts expose a keyboard path (legend buttons, heatmap cell buttons, bar
  row links) plus a text/table reading of every value — see
  [UI components](UI_COMPONENTS.md).
- `prefers-reduced-motion` disables transitions/animations globally.
- Keyboard: tab order follows visual order; dialogs trap focus via
  Base UI; the spreadsheet grid is tab-navigable.

## Motion

One easing for everything: **`--ease-out-quart` = `cubic-bezier(0.25, 1,
0.5, 1)`**.

| Token / rule | Duration | Use |
| --- | --- | --- |
| Base interaction (`button`, `a[href]`) | 140ms | color, background-color, border-color, outline, shadow |
| Component hover/focus | 100–150ms (`duration-150` dominant) | rows, chips, tabs, sidebar items |
| Sidebar width / tab moves | 200ms | `AppShell`, layout shifts |
| Progress bar fill | 300ms | `ProgressBar` width |
| Horizontal bar fill | 400ms | `HorizontalBars` bars (after mount) |
| Page/tab entrance | 200ms `fade-in` (opacity + 4px rise) | `.animate-fade-in` on main content |
| Dropdown/dialog entrance | 160ms `scale-in` | `.animate-scale-in` |
| Loading shimmer | 1.4s linear infinite | `.skeleton` (`ChartSkeleton`, `LoadingRows`) |
| Chart draw | 400ms donut / 500ms trend line | Recharts `animationDuration` |
| Refresh icon | `animate-spin` while fetching | header Refresh button |

No animated counters, no parallax, no decorative motion; `prefers-reduced-motion: reduce`
collapses every animation and transition to 0.01ms globally.
