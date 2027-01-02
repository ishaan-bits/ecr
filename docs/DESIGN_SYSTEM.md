# Design System

Visual language of the ECR S&T Management System. Tokens live in
`frontend/app/globals.css` (CSS variables + Tailwind `@theme`); shared
components live in `frontend/components/shared/` and `frontend/components/ui/`.

## Colour palette

| Token | Value | Use |
| --- | --- | --- |
| `--nav` | `#102438` | Sidebar background |
| `--nav-surface` | `#172F46` | Sidebar account panel, brand chip |
| `--nav-active` | `#23506F` | Active sidebar item |
| `--nav-hover` | `#1A3852` | Sidebar hover |
| `--primary` | `#245F93` | Primary actions, links, accents, active tabs |
| `--primary-hover` | `#1C4D78` | Primary button hover |
| `--background` | `#F1F4F8` | Application background (cards lift off it) |
| `--card` | `#FFFFFF` | Panels, tables, top bar |
| `--secondary` | `#F7F9FC` | Table headers, subtle surfaces, row hover |
| `--foreground` | `#14202E` | Primary text |
| `--muted-foreground` | `#495869` | Secondary text, table headers, field labels |
| (muted) | `#68778A` | Tertiary text, placeholders, axis labels |
| `--border` | `#DCE3EB` | Standard borders, row separators |
| `--border-strong` | `#C5CFDA` | Input borders, strong separators |
| `--success` / `--success-bg` | `#18794E` / `#EDF8F1` | Completed, verified, positive figures |
| `--warning` / `--warning-bg` | `#996515` / `#FFF7E6` | Pending, returned, attention |
| `--critical` / `--critical-bg` | `#B42318` / `#FEF1F0` | Errors, overdue, blocking issues |
| `--info` / `--info-bg` | `#245F93` / `#EFF6FC` | Informational, submitted state |

Colour semantics are strict: blue = primary action/navigation, green =
success, amber = pending/attention, red = errors and overdue work. Colour is
never decorative; every status is also labelled in text.

Charts use `--chart-1…5` (`#245F93`, `#527EA3`, `#18794E`, `#996515`,
`#68778A`) with grid lines `#E1E6EC` and axis text `#68778A`.

## Typography

- Family: **Inter** (self-hosted via `next/font`, `--font-inter`) with the
  system stack as fallback. No runtime font requests.
- Sentence case everywhere; uppercase reserved for organisational
  abbreviations (ECR, S&T, DPR, CSTE, SSE, OFC, ABS…).

| Role | Size / line-height | Weight |
| --- | --- | --- |
| Page title (`PageHeader h1`) | 24px / 32px | 600 |
| Section heading (`h2`) | 16px / 24px | 600 |
| Panel heading | 15px / 24px | 600 |
| Subsection (`h3`) | 14px / 20px | 600 |
| Body | 14px / 21px | 400 |
| Table data | 13.5px | 400 |
| Table header | 12.5px | 600, `#526174` |
| Secondary text | 12–12.5px | 400 |
| Metric values | 26px / 32px | 600 |
| Sidebar item | 13.5px | 400 (active 500) |

`font-variant-numeric: tabular-nums` (`.num`) applies to counts, dates,
percentages, quantities and every numeric table cell.

## Spacing, size and radius

- Spacing scale: 4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 px.
- Page padding (main): 24px mobile → 40px desktop; section gap 20–24px; panel body padding 20px.
- Inputs and standard buttons: **40px** (`h-10`); compact toolbar buttons
  and secondary buttons: **32px** (`h-8`); table rows ≈44px (compact 36–40px).
- Radius: **4px** chips/bars, **6px** buttons/inputs/badges
  (`rounded-md`), **12px** panels (`rounded-xl`), 8px table shells.
- Borders over shadows. Shadows reserved for dropdowns, dialogs and the
  sticky action bar (`0 1px 3px rgba(23,33,43,.08)`).

## Components

| Component | File | Notes |
| --- | --- | --- |
| `PageHeader`, `Breadcrumbs` | `shared/PageHeader.tsx` | 24px title + subtitle + actions; breadcrumbs only where the top bar has no trail |
| `Panel` | `shared/Panel.tsx` | Borderless white card (structure comes from the grey page behind it) — no header rule, generous padding, `flush` variant for tables |
| `StatBoxes` | `shared/StatBox.tsx` | Big colour-coded work boxes for dashboards (36px tabular numbers on tinted tiles); counts link to the matching filtered list |
| `Toolbar`, `Field`, `SelectControl`, `TextInput`, `SearchInput`, `EmptyState`, `LoadingRows` | `shared/Controls.tsx` | Borderless toolbar (filters sit on the page), 40px controls, visible 13px labels |
| `DataTable`, `TableShell`, `NumericCell`, `TextCell` | `shared/Table.tsx` | Sentence-case headers, sticky header, tabular numerals, optional `compact` |
| `MetricStrip`, `ProgressBar` | `shared/MetricStrip.tsx` | Quiet inline strip (admin pages); 1.5px progress bars with colour bands |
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
- Section labels: 11.5px semibold `#8BA0B4`, sentence case.

**Screen density rules.** Every role dashboard opens with **StatBoxes** —
big colour-coded tiles (work done in green, pending in amber, overdue in
red, under way in blue) whose counts double as links to the filtered lists.
Below them: at most two content panels (HQ: division performance +
attention; project overview: activity progress + project information;
workspace: today's reporting + projects; division: the project register).
Detail that has its own page (deadlines, recent reports, manpower, status
mix, verification queues) is never duplicated on a dashboard — the boxes
link to it instead. The reports module follows the same rule: **role tabs**
(CSTE: Verified · Weekly · Consolidated; Deputy: Pending review · Verified ·
Returned · Weekly; SSE: All my reports · Drafts · Pending review · Returned ·
Verified) plus one filter toolbar and one table — never a second table of the
same rows on a dashboard.

## Status indicators

One component (`StatusBadge`) with a single tone map:

| Tone | Labels |
| --- | --- |
| neutral grey | Draft, Planned, Not started, Medium |
| blue (`info`) | Pending review (report `submitted`), In progress, Low |
| amber (`warning`) | Returned for correction, Awaiting review, On hold, High |
| green (`success`) | Verified (report `reviewed` **and** historical `approved`), Completed, Active |
| red (`critical`) | Critical, overdue states |
| grey-muted (`muted`) | Cancelled, Inactive, Expired |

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
- **Progress colour coding** (`ProgressBar`): grey `#C2CAD3` = nothing
  reported · blue `#245F93` = under way · green `#18794E` = 100 % complete ·
  amber `#996515` = on hold · red `#B42318` = overdue or over-completed.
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
- `prefers-reduced-motion` disables transitions/animations globally.
- Keyboard: tab order follows visual order; dialogs trap focus via
  Base UI; the spreadsheet grid is tab-navigable.

## Interaction

Transitions 120–180ms on hover/focus/tabs/sidebar only. No page entrance
animations, no animated counters, no decorative motion.
