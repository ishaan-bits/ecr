# UI components

Shared vocabulary for the operational screens: design tokens, the component
kit in `frontend/components/shared/`, the chart kit in
`frontend/components/charts/`, filter behaviour, breakpoints, motion and
accessibility decisions. Tokens live in `frontend/app/globals.css`
(CSS variables + Tailwind `@theme`); colour values below are the ones the
code actually uses.

## Design tokens

### Colour

| Token | Value | Use |
| --- | --- | --- |
| `--background` | `#f3f6fa` | Application background (cards lift off it) |
| `--foreground` | `#17263b` | Primary text |
| `--card` / `--card-foreground` | `#ffffff` / `#17263b` | Panels, tables, top bar |
| `--secondary` | `#f7f9fc` | Table headers, subtle surfaces, row hover |
| `--muted` | `#eff3f8` | Skeleton fill, quiet surfaces |
| `--muted-foreground` | `#53657a` | Secondary text, table headers, field labels |
| `--muted-text` | `#718096` | Tertiary text, placeholders, axis labels |
| `--accent` / `--accent-foreground` | `#edf4fc` / `#1d4f86` | Tinted accents |
| `--border` | `#e1e7ef` | Standard borders, row separators |
| `--border-strong` / `--input` | `#cbd5e1` | Input borders, strong separators |
| `--ring` | `#2563a6` | Focus ring colour |
| `--primary` / `--primary-hover` / `--primary-foreground` | `#2563a6` / `#1d4f86` / `#ffffff` | Primary actions, links, active tabs |
| `--destructive` | `#c43d43` | Destructive actions |
| `--nav` / `--nav-surface` / `--nav-active` / `--nav-hover` | `#10233b` / `#172f49` / `#21486b` / `#1a3854` | Sidebar chrome |
| `--nav-foreground` / `--nav-muted` | `#d3dde7` / `#8ba0b4` | Sidebar text / micro-labels and icons |
| `--success` / `--success-bg` | `#16805b` / `#eaf7f0` | Completed, verified, positive figures |
| `--warning` / `--warning-bg` | `#a66b12` / `#fff6e5` | Pending, returned, attention |
| `--critical` / `--critical-bg` | `#c43d43` / `#fdeff0` | Errors, overdue, blocking issues |
| `--info` / `--info-bg` | `#2563a6` / `#edf4fc` | Informational, submitted state |

Colour semantics are strict: blue = primary action/navigation, green =
success, amber = pending/attention, red = errors and overdue work. Colour is
never decorative; every status is also labelled in text.

**Chart palette** (`--chart-1…7`, mirrored by
`components/charts/palette.ts::CHART_PALETTE` — SVG attributes cannot
resolve `var()`, so keep both in sync):

| Token | Hex | Typical use |
| --- | --- | --- |
| `--chart-1` | `#2b6cb0` | primary series (verified progress line, default bars) |
| `--chart-2` | `#6e9fd0` | secondary series, heatmap `partial` |
| `--chart-3` | `#147d79` | teal series (reported manpower) |
| `--chart-4` | `#23966f` | green series |
| `--chart-5` | `#d99a32` | amber series, heatmap `pending` |
| `--chart-6` | `#d65355` | red series, heatmap `missing` |
| `--chart-7` | `#a3b3c6` | neutral series |

Semantic status colours used directly by charts (`palette.ts::STATUS_COLORS`):
`completed #16805b`, `in_progress #2563a6`, `overdue #c43d43`,
`planned #a3b3c6`, `on_hold #a66b12`, `cancelled #718096`. Heatmap states
(`ReportingHeatmap.tsx::HEAT_STATE_COLORS`): `complete #16805b`,
`partial #6e9fd0`, `pending #d99a32`, `missing #d65355`, `none #e7ecf2`.
Chart chrome tokens: grid/axis line `#e1e7ef`, axis text `#718096`, bar
track `#edf2f8`, tooltip surface `#ffffff`.

### Typography

- Family: **Inter** (self-hosted via `next/font`, `--font-inter`) with the
  system stack as fallback. Sentence case everywhere.
- Base body: **14px / 1.6**. `font-variant-numeric: tabular-nums` (`.num`)
  applies to counts, dates, percentages and quantities.

| Role | Size / line-height | Weight |
| --- | --- | --- |
| Page title (`PageHeader h1`) | 26px / 32px | 600, `-0.01em` |
| Section heading (`h2`) | 17px / 24px | 600 |
| Panel / chart heading | 15px / 24px | 600 |
| Subsection (`h3`) | 14px / 20px | 600 |
| Body | 14px / 22px | 400 |
| Table data (`DataTable`) | 14px | 400 |
| Table header (`th`) | 12.5px | 600, `--muted-foreground` |
| Labels, hints, chips | 12.5px / 12px | 400–500 |
| Micro (codes, employee IDs) | 11.5px | 400 |
| Metric values (`MetricStrip`, `StatBoxes`) | 30px / 36px | 600, tabular |
| Dashboard figure (workflow strip) | 24px / 28px | 600 |
| Sidebar nav item | 14px / 20px | 400 (active 500) |

### Spacing, size and radius

- Page padding: `px-6 py-6` → `lg:px-10 lg:py-8` (24px → 40px).
- Panel/chart body padding: 20px sides (`px-5`), 12–16px top/bottom;
  section gaps 16px (`space-y-4` / `gap-4`), filter rows 20px (`mb-5`).
- Controls: 40px (`h-10`) standard, 32px (`h-8`) compact toolbar/chart
  actions; table rows ~44px (compact 36–40px).
- Radii (`--radius-*`): **4px** chips/bars, **6px** buttons/inputs/badges
  (`rounded-md`), **8px** panels/table shells (`rounded-lg`), **10px**
  (`rounded-xl`); progress bars and dots are fully rounded.
- Borders over shadows; shadows reserved for dropdowns, dialogs and the
  mobile drawer.

### Motion

| Token / rule | Value | Where |
| --- | --- | --- |
| `--ease-out-quart` | `cubic-bezier(0.25, 1, 0.5, 1)` | single easing for entrances, hovers and layout |
| Base interaction | `140ms` on `button, a[href]` (color/background/border/outline/shadow) | `globals.css` |
| Hover/focus transitions | `duration-150` (most common), `duration-100` | components |
| Sidebar width / tab moves | `duration-200` | `AppShell` |
| Progress bar fill | `duration-300` | `ProgressBar` |
| Horizontal bar fill | `duration-[400ms]` | `HorizontalBars` |
| Page entrance | `fade-in` 200ms (opacity + 4px rise) via `.animate-fade-in` | main content mount |
| Popover/dialog entrance | `scale-in` 160ms via `.animate-scale-in` | dropdowns, dialogs |
| Loading shimmer | `.skeleton` 1.4s linear infinite | `ChartSkeleton`, `LoadingRows` |
| Chart draw | donut 400ms, trend line/area 500ms (Recharts) | chart kit |
| Reduced motion | `prefers-reduced-motion: reduce` → all animations/transitions `0.01ms` | global rule |

## Shared components

| Component | File | Notes |
| --- | --- | --- |
| `PageHeader`, `Breadcrumbs` | `shared/PageHeader.tsx` | 26px title + subtitle + actions; breadcrumbs only where the top bar has no trail |
| `Panel` | `shared/Panel.tsx` | Borderless white card — no header rule, generous padding, `flush` variant for tables |
| `Toolbar`, `Field`, `SelectControl`, `TextInput`, `SearchInput`, `EmptyState`, `LoadingRows` | `shared/Controls.tsx` | Borderless toolbar (filters sit on the page), 40px controls, visible 13px labels, placeholder-first option |
| `DataTable`, `TableShell`, `NumericCell`, `TextCell`, `RowLink` | `shared/Table.tsx` | Sentence-case headers with `scope="col"`, sticky header, tabular numerals, `compact` rows, `minWidth` + horizontal scroll inside `TableShell` |
| `MetricStrip`, `ProgressBar` | `shared/MetricStrip.tsx` | Quiet single-surface KPI strip with hairline separators; 1.5px progress bars with tone bands |
| `StatBoxes` | `shared/StatBox.tsx` | Big colour-coded work tiles; counts link to the matching filtered list |
| `StatusBadge`, `DelayBadge`, `statusTone` | `shared/StatusBadge.tsx` | Dot + label; single source of status colour; `DelayBadge` reads `N days left` / `Due today` / `N days overdue` |
| `Button` / `buttonVariants` | `ui/button.tsx` | Variants default/outline/secondary/ghost/destructive; sizes xs(24)/sm(32)/default(40) |
| `DashboardFilters` | `shared/DashboardFilters.tsx` | URL-persisted dashboard filter row (below) |
| Sidebar/topbar shell | `layout/AppShell.tsx` | Collapsible navy sidebar (`navForRole`), review pill, SSE **New DPR** button, account menu; 56px white top bar |

### `StatBoxes` vs `MetricStrip` — when to use which

| | `StatBoxes` | `MetricStrip` |
| --- | --- | --- |
| Look | separate tinted tiles (neutral/info/success/warning/critical backgrounds) | one quiet surface divided by hairlines |
| Message | "how much work is done, pending, overdue" — operational status | neutral headline counts — an operational summary |
| Tone | tile + number + label all tinted | number tinted only, label always muted |
| Grid | 2 / 3 / 4 / 6 columns by item count | fixed 2 → 3 → 6 columns (`xl:grid-cols-6`) |
| Use on | role dashboards (my-workspace, division Overview/Analytics) | headquarters KPI row, project/admin summary rows |

Both support `href` (whole cell becomes a link) or plain rendering; neither
should be used for more than ~6 items.

## Chart components

All charts live in `frontend/components/charts/` and are exported from
`index.ts`. Shared behaviour: `loading` → `ChartSkeleton` (shimmer shaped
like the chart), empty → `ChartEmptyState` (icon + one muted line, never a
page-level error), default body height **260px**, chrome from
`CHART_TOKENS`.

| Component | Purpose | Key props | Empty / loading | Accessibility |
| --- | --- | --- | --- | --- |
| `ChartPanel` | standard card: title, subtitle, actions slot, body | `title`, `subtitle`, `actions`, `height` (default 260), `bodyClassName` | — | `<section>` + `<h2>` heading semantics |
| `InteractiveDonut` | donut with total in the centre + clickable legend | `data[{key,label,count,color}]`, `total`, `centerLabel`, `onSegmentClick`, `selectedKey`, `loading`, `emptyText` | `ChartSkeleton rows=3` / `ChartEmptyState` | chart is `role="img"` with a summarising `aria-label`; **legend items are focusable buttons** — the keyboard path; tooltip shows count + share |
| `HorizontalBars` | labelled bar rows (division progress, categories, manpower) | `data[{key,label,value,meta,href,onRowClick,color}]`, `max`, `unitLabel`, `valueFormatter`, `sortOptions`/`sortValue`/`onSortChange`, `loading`, `emptyText` | skeleton / empty state | each row is an `<a>`, `<button>` or plain `<div>` — focusable when interactive, with a visible focus ring; value always printed at the end (no colour-only reading) |
| `StackedBars` | vertical stacked columns per row (portfolio by division) | `data[{key,label,segments}]`, `segmentOrder`, `mode: count\|percent`, `onSegmentClick`, `height`, `loading`, `emptyText` | skeleton / empty state | `ChartLegend` below (segment totals in count mode) plus hover tooltip; segment click is pointer-driven — the same numbers are exported to CSV and readable in the legend |
| `TrendChart` | multi-series line/area over dates (verified progress, manpower) | `points[{date,series}]`, `seriesOrder`, `yUnit` (`"%"` pins 0–100), `onPointClick`, `loading`, `emptyText` | skeleton / empty state | `ChartLegend` with latest value; `null` = gap (`connectNulls`); point drill-down is pointer-driven — the equivalent keyboard route is the linked report list (`/portal/reports/daily?date_from=…`) |
| `ReportingHeatmap` | division × day coverage grid | `dates`, `rows[{id,name,code,cells}]`, `onCellClick`, `cellTitle`, `loading`, `emptyText` | skeleton / empty state | cells are `<button>`s (or `role="img"` swatches) with `title` **and** `aria-label` summaries ("SEE · 2 Jan: Missing (0/2 submitted)"); `ChartLegend` is the table-ish key; horizontal scroll keeps it usable on narrow screens |
| `DeadlineTimeline` | overdue lane + forward markers with rows | `items[{id,label,sublabel,date,days_remaining,progress,status}]`, `horizonDays` (default 30), `onOpen`, `loading` | `ChartSkeleton rows=3` / `ChartEmptyState` ("No upcoming deadlines.") | rows are buttons with `title` on markers; axis strip is `aria-hidden`; shows the newest 8 items with a "Showing N of M" note |
| `ChartLegend` | legend / table alternative | `items`, `onClick` (→ focusable buttons), `asTable` (→ real `<table>`), `aria-label` | returns `null` when empty | `<ul>` list or `<table>` with `scope="col"` headers |
| `ChartTooltip` | hover card for Recharts series | `active`, `payload`, `label`, `formatter` | — | `aria-hidden` icon; values also appear in the legend/table |
| `ChartSkeleton` / `ChartEmptyState` | loading shimmer / inline empty text | `height`, `rows` / `text` | — | skeleton is `aria-hidden`; empty text is real text |
| `palette.ts` | `CHART_PALETTE`, `STATUS_COLORS`, `HEAT_STATE_COLORS`, `CHART_TOKENS`, `paletteColor`, `segmentColor` | — | — | — |

### Which screen uses which chart

| Screen | Charts |
| --- | --- |
| HQ → Overview | `HorizontalBars` (division progress), `InteractiveDonut` (status), `TrendChart` (verified progress), attention list, `MetricStrip` |
| HQ → Reporting | `ReportingHeatmap`, inline workflow bar + `ChartLegend`, two `DataTable`s |
| HQ → Project analytics | `StackedBars` (portfolio), `HorizontalBars` (categories, manpower by division), `DeadlineTimeline`, `TrendChart` (manpower), missing-target `DataTable` |
| Division → Overview | `HorizontalBars` (project performance), `InteractiveDonut` (status distribution), `StatBoxes`, register `DataTable` |
| Division → Analytics | `TrendChart` (progress + manpower), `DeadlineTimeline`, `ReportingHeatmap`, SSE + delayed `DataTable`s |
| My workspace | `ChartSkeleton` while the reporting calendar loads; status-dot month grid |
| Monitoring → manpower | raw Recharts bar chart (pre-dates the chart kit) |

## Filter behaviour

- **URL persistence.** `DashboardFilters` keeps `range`, `from`, `to`,
  `division`, `project`, `category`, `status` in the query string and updates
  it with `router.replace` (no history entry, no scroll jump) — back,
  forward, refresh and shared links all keep the same view. Tabs use the same
  mechanism (`?tab=…`).
- **Range resolution.** `resolveRange()` converts a range key to concrete
  local dates (`last30` → `today−29 … today`, `fy` → 1 Apr … 31 Mar of the
  FY containing today); the API clamps `to` back to today before aggregating.
  `custom` uses the supplied bounds and falls back to the 30-day window when
  neither is present. Editing a date input switches `range` to `custom`.
- **Dependent dropdowns.** Project options are re-fetched whenever the
  division changes (`hq-project-options` keyed on `division`); the page, not
  the filter row, owns those option lists and re-derives them from
  `onStateChange`.
- **Dead controls are hidden.** A select renders only when the page enables
  it *and* passes a non-empty option list.
- **Chips and reset.** Every active dimension shows a removable chip
  (`Clear division filter`); **Reset** clears all seven params at once.
- **Local-state filters** (division page category/status, review-queue SSE
  filter, sort/horizon chips) intentionally stay out of the URL where the
  view is not shareable — chart-local toggles (count/percent, 7/15/30-day
  horizon, 7d/30d/90d trend) are component state, while the HQ trend chips
  *do* write `range` because they change the fetched window.

## Responsive breakpoints

| Width | Behaviour |
| --- | --- |
| < 1024px (`lg`) | sidebar hidden — hamburger opens the 260px drawer; grids collapse to one column; tables scroll horizontally inside `TableShell` |
| ≥ 1024px | persistent sidebar (236px expanded / 68px collapsed, preference in `localStorage` key `ecr-sidebar-collapsed`), multi-column layouts |
| ≥ 1280px (`xl`) | full dashboard arrangements: 2/3 + 1/3 chart splits, `MetricStrip` 6-across, `StatBoxes` 4/6-across |
| ≥ 640px (`sm`) | 3-across metric rows, workflow figures 4-across |

Verified without page-level horizontal overflow at 390×844, 1280×800,
1366×768 and 1440×900. A global `.grid > * { min-width: 0 }` rule keeps
table-heavy grid children from blowing out small screens; wide tables and
the heatmap scroll inside their own shell (the daily entry sheet also freezes
its activity column).

## Motion guidelines

- One easing everywhere: `--ease-out-quart`.
- Prefer `duration-150` for hover/focus feedback; `duration-100` for
  micro-states; never animate layout (only color, background, border,
  outline, shadow, and explicit width transitions).
- Entrances: `.animate-fade-in` (200ms) for page/tab content,
  `.animate-scale-in` (160ms) for dropdowns/dialogs. No animated counters,
  no decorative parallax.
- Loading uses the `.skeleton` shimmer (1.4s) or `animate-spin` on the
  refresh icon — never a blocking full-screen spinner for a refetch.
- `prefers-reduced-motion: reduce` collapses every animation and transition
  to 0.01ms globally, including chart draw animations.

## Accessibility decisions

- **Focus:** global `:focus-visible` = `2px solid var(--ring)` with 1px
  offset; inputs add a `primary/25` ring. Every interactive row (metric
  cell, bar row, table row link, attention item) carries its own
  `focus-visible` outline.
- **Non-colour status:** `StatusBadge`/`DelayBadge` always render a dot
  *plus* text; progress bars print the percentage; heatmap and donut expose
  counts in text; the workflow bar's accessible name is the full
  "Label count, …" string.
- **Semantic markup:** real `<table>` with `scope="col"` headers,
  `<section>`/`<h2>` for panels, `<nav aria-label>` for tab strips with
  `aria-current="page"`, `role="progressbar"` with `aria-valuenow/min/max`,
  `role="img"` + `aria-label` for purely visual charts, `aria-hidden` on
  decorative icons/axis strips, `aria-pressed` on toggle chips.
- **Keyboard paths:** every chart that navigates does so through real
  focusable elements — donut legend buttons, heatmap cell buttons,
  horizontal-bar links/buttons, timeline row buttons, table row links.
  Pointer-only affordances (stacked segment click, trend point click) always
  have a keyboard-reachable equivalent (legend/CSV, the linked report list).
- **Tables as alternatives:** every chart prints its values in text —
  donut/trend legends carry counts and latest values, heatmap legends carry
  state keys with per-cell `title`/`aria-label` summaries, bar rows print
  the number at the end — and `ChartLegend` can render as a real `<table>`
  (`asTable`, available for screens that need a full tabular twin). Each
  chart panel also states its unit and period in the subtitle.
- **Reduced motion and contrast:** covered by the global reduced-motion rule
  and token pairs checked for WCAG 2.2 AA (text ≥ 12px, body 14px).
