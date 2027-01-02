/** Response shapes for the CSTE headquarters analytics endpoints (/api/v1/analytics/). */

export interface AnalyticsRange {
  from: string;
  to: string;
  label: string;
}

export interface OverviewKpis {
  total_projects: number;
  in_progress: number;
  completed: number;
  on_hold: number;
  planned: number;
  delayed: number;
  pending_verification: number;
  verified_progress: number | null;
  verified_dprs_in_range: number;
}

export interface DonutItem {
  key: string;
  label: string;
  count: number;
  percent: number;
}

export interface DivisionProgressRow {
  id: number;
  name: string;
  code: string;
  progress: number | null;
  measurable_projects: number;
  delayed_projects: number;
  total_projects: number;
  latest_report_date: string | null;
}

export interface OverviewTrendPoint {
  date: string;
  percent: number | null;
  verified_reports: number;
}

export type Severity = "high" | "medium" | "low";

export interface AttentionItem {
  id: number;
  project_code: string;
  project_name: string;
  division: string;
  division_code: string;
  severity: Severity;
  issue: string;
  date: string | null;
  status: string;
  progress: number | null;
  link: string;
}

export interface OverviewPayload {
  range: AnalyticsRange;
  generated_at: string;
  kpis: OverviewKpis;
  status_donut: { total: number; items: DonutItem[] };
  division_progress: DivisionProgressRow[];
  trend: { label: string; points: OverviewTrendPoint[] };
  attention: AttentionItem[];
  filters: {
    division: number | null;
    project: number | null;
    category: string | null;
    status: string | null;
  };
}

export type HeatState = "complete" | "partial" | "pending" | "missing" | "none";

export interface CoverageCell {
  state: HeatState;
  expected: number;
  submitted: number;
  verified: number;
  returned: number;
  missing: number;
}

export interface CoverageDivision {
  id: number;
  name: string;
  code: string;
  cells: Record<string, CoverageCell>;
}

export interface WorkflowStatusCount {
  key: string;
  label: string;
  count: number;
}

export interface ReportingPayload {
  range: AnalyticsRange;
  generated_at: string;
  coverage: {
    dates: string[];
    note: string;
    divisions: CoverageDivision[];
  };
  workflow: {
    current_status: WorkflowStatusCount[];
    waiting: {
      pending_total: number;
      over_24h: number;
      over_48h: number;
      oldest_hours: number | null;
      oldest_at: string | null;
    };
    in_range: { submitted: number; verified: number; returned: number };
  };
  division_table: {
    id: number;
    name: string;
    code: string;
    expected_yesterday: number;
    submitted_yesterday: number;
    pending: number;
    verified_in_range: number;
    returned_in_range: number;
  }[];
  sse_performance: {
    profile_id: number;
    name: string;
    employee_code: string;
    projects: number;
    submitted_in_range: number;
    verified_in_range: number;
    returned_in_range: number;
    pending: number;
    latest_submission: string | null;
  }[];
}

export interface PortfolioRow {
  id: number;
  name: string;
  code: string;
  completed: number;
  in_progress: number;
  overdue: number;
  planned: number;
  on_hold: number;
  cancelled: number;
}

export interface CategoryRow {
  key: string;
  label: string;
  total: number;
  active: number;
  completed: number;
  overdue: number;
  progress: number | null;
}

export interface MilestoneItem {
  id: number;
  project_code: string;
  project_name: string;
  division_code: string;
  target_date: string | null;
  days_remaining: number | null;
  progress: number | null;
  status: string;
  status_label: string;
}

export interface ProjectsPayload {
  range: AnalyticsRange;
  generated_at: string;
  portfolio_by_division: PortfolioRow[];
  categories: CategoryRow[];
  milestones: {
    overdue: MilestoneItem[];
    next_30: MilestoneItem[];
    missing_target: MilestoneItem[];
  };
  manpower: {
    trend: { date: string; total: number }[];
    by_division: { id: number; name: string; total: number }[];
    note: string;
  };
}
