/** Shared API data shapes (mirrors the Django REST Framework serializers). */

export type Option = { value: string; label: string };

export interface SettingsOptions {
  project_categories: Option[];
  project_statuses: Option[];
  project_priorities: Option[];
  activity_statuses: Option[];
  report_statuses: Option[];
  unit_types: Option[];
  roles: Option[];
  units_of_measure: { id: number; code: string; name: string; symbol: string }[];
  demo_mode: boolean;
  demo_role_switching: boolean;
}

export interface EmployeeProfile {
  email?: string;
  unit?: number;
  section?: number | null;
  section_name?: string | null;
  division?: { name: string } | null;
  project_assignments?: {project_id: number; project__project_code: string; responsibility: string}[];
  id: number;
  display_name: string;
  employee_code: string;
  role: string;
  role_label: string;
  designation: string | number | null;
  designation_name?: string | null;
  designation_abbreviation: string | null;
  unit_name: string | null;
  unit_code: string | null;
  admin_manager?: string | null;
  functional_manager?: string | null;
  admin_manager_name?: string | null;
  functional_manager_name?: string | null;
  username?: string | null;
  is_active?: boolean;
}

export interface SessionAssignment {
  id: number;
  role: { code: string; name: string };
  role_code: string;
  role_label: string;
  scope_type: string;
  scope_label: string;
  unit: { id: number; name: string; code: string; unit_type: string } | null;
  project: { id: number; project_code: string; project_name: string } | null;
  start_date: string | null;
  end_date: string | null;
  is_primary: boolean;
  is_active: boolean;
  is_current: boolean;
}

export interface SessionWorkspace {
  type: string;
  label: string;
  division_id?: number;
  division_name?: string;
  division_code?: string;
  project_id?: number;
  project_code?: string;
  project_name?: string;
}

export interface SessionInfo {
  authenticated: boolean;
  role: string | null;
  role_label: string;
  user: EmployeeProfile | null;
  assignments: SessionAssignment[];
  active_assignment_id?: number | null;
  permissions: string[];
  permission_catalog?: { code: string; label: string }[] | null;
  workspace: SessionWorkspace | null;
  default_destination: string | null;
  must_change_password: boolean;
  session_expires_at?: string | null;
  demo_mode: boolean;
  demo_role_switching?: boolean;
  roles?: Option[];
}

export interface OrganisationUnit {
  id: number;
  name: string;
  code: string;
  unit_type: string;
  unit_type_label: string;
  parent: number | null;
  parent_code?: string | null;
  description: string;
  order: number;
  is_active: boolean;
}

export interface HierarchyNode extends OrganisationUnit {
  children: HierarchyNode[];
  employees: {
    id: number;
    display_name: string;
    role: string;
    designation_name: string | null;
    designation_abbreviation: string | null;
    admin_manager_name?: string | null;
    functional_manager_name?: string | null;
  }[];
}

export interface Contractor {
  id: number;
  agency_name: string;
  agency_code: string;
  contact_person: string;
  contact_info: string;
  specialties: string;
  is_active: boolean;
  remarks: string;
  project_count?: number;
}

export interface Project {
  id: number;
  project_code: string;
  project_name: string;
  category: string;
  category_label: string;
  description: string;
  division: number;
  division_name: string;
  division_code: string;
  responsible_unit: number | null;
  responsible_unit_name: string | null;
  section_name: string;
  contractor: number | null;
  contractor_name: string | null;
  railway_site_supervisor: string;
  agency_site_supervisor: string;
  responsible_officer: number | null;
  responsible_officer_name: string | null;
  start_date: string | null;
  target_date: string | null;
  actual_completion_date: string | null;
  status: string;
  status_label: string;
  priority: string;
  priority_label: string;
  remarks: string;
  indicative_progress: number | null;
  is_overdue: boolean;
  active_activity_count: number;
  total_activity_count: number;
  latest_report_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectActivity {
  id: number;
  project: number;
  project_code?: string;
  project_name?: string;
  division_name?: string;
  activity_code: string;
  activity_name: string;
  activity_category: string;
  description: string;
  unit: number;
  unit_symbol: string;
  unit_code: string;
  unit_name: string;
  total_quantity: number;
  opening_completed: number;
  opening_completed_display: number;
  planned_quantity_display: number;
  cumulative_completed: number;
  remaining_quantity: number;
  completion_percent: number | null;
  over_completed: boolean;
  opening_reference_date: string | null;
  target_date: string | null;
  actual_completion_date: string | null;
  status: string;
  display_order: number;
  remarks: string;
  is_active: boolean;
  overdue: boolean;
  last_report_date: string | null;
}

export interface DivisionRow {
  id: number;
  name: string;
  code: string;
  unit_type?: string;
  total_projects: number;
  active_projects: number;
  completed_projects: number;
  delayed_projects: number;
  indicative_progress: number | null;
  latest_report_date: string | null;
}

export interface DashboardMetrics {
  total_projects: number;
  active_projects: number;
  completed_projects: number;
  planned_projects: number;
  on_hold_projects: number;
  delayed_projects: number;
  reports_expected: number;
  reports_submitted: number;
  reports_pending: number;
}

export interface HeadquartersDashboard {
  generated_at: string;
  metrics: DashboardMetrics;
  report_expectation: {
    expected: number;
    submitted: number;
    pending: number;
    date: string;
  };
  divisions: DivisionRow[];
  status_distribution: { status: string; label: string; count: number }[];
  attention: {
    id: number;
    project_code: string;
    project_name: string;
    division: string;
    division_code: string;
    status: string;
    status_label: string;
    target_date: string | null;
    indicative_progress: number | null;
    reason: string;
    priority: string;
  }[];
  upcoming_deadlines: {
    id: number;
    project_code: string;
    project_name: string;
    division_code: string;
    target_date: string;
    days_remaining: number;
    indicative_progress: number | null;
  }[];
  recent_reports: RecentReport[];
  filters: { division: number[] | null; category: string | null; status: string | null };
}

export interface RecentReport {
  id: number;
  project_id: number;
  project_code: string;
  project_name: string;
  division: string;
  division_code: string;
  reporting_date: string;
  status: string;
  status_label: string;
  updated_at: string;
  entry_count: number;
}

export interface DivisionDashboard {
  generated_at: string;
  division: { id: number; name: string; code: string; description: string };
  metrics: DashboardMetrics;
  report_expectation: { expected: number; submitted: number; pending: number; date: string };
  status_distribution: { status: string; label: string; count: number }[];
  indicative_progress: number | null;
  projects: ProjectRow[];
  recent_reports: RecentReport[];
  upcoming_deadlines: HeadquartersDashboard["upcoming_deadlines"];
  delayed_activities: DelayedActivity[];
  manpower_summary: ManpowerSummary;
}

export interface ProjectRow {
  id: number;
  project_code: string;
  project_name: string;
  category: string;
  category_label: string;
  status: string;
  status_label: string;
  priority: string;
  target_date: string | null;
  start_date: string | null;
  indicative_progress: number | null;
  is_overdue: boolean;
  active_activity_count: number;
  total_activity_count: number;
  latest_report_date: string | null;
  contractor_name: string | null;
  section_name: string;
}

export interface DelayedActivity {
  activity_id: number;
  activity_code: string;
  activity_name: string;
  project_id?: number;
  project_code: string;
  unit: string;
  target_date: string | null;
  days_overdue?: number;
  remaining_quantity: number;
  completion_percent: number | null;
}

export interface ManpowerSummary {
  entries: { date: string; manpower: number }[];
  total_activity_deployments: number;
  days_covered: number;
  note: string;
}

export interface DailyReportRow {
  id: number;
  activity_id: number;
  activity_code: string;
  activity_name: string;
  unit_code: string;
  unit_symbol: string;
  total_quantity: number;
  opening_completed: number;
  previously_completed: number;
  entered_quantity: number | null;
  manpower: number | null;
  entry_remarks: string;
  cumulative_completed: number;
  remaining_quantity: number;
  completion_percent: number | null;
  over_completed: boolean;
  target_date: string | null;
  activity_status: string;
}

export interface DailyReportHeader {
  reviewer_remark?: string;
  id: number;
  project: number;
  project_code: string;
  project_name: string;
  division: number;
  division_name: string;
  division_code: string;
  reporting_date: string;
  status: string;
  status_label: string;
  railway_site_supervisor: string;
  agency_site_supervisor: string;
  contractor: number | null;
  contractor_name: string | null;
  general_remarks: string;
  constraints: string;
  submitted_by: string | null;
  submitted_at: string | null;
  is_editable: boolean;
  created_at: string;
  updated_at: string;
}

export interface DailyReportPayload {
  report: DailyReportHeader | null;
  project?: {
    id: number;
    project_code: string;
    project_name: string;
    division: number;
    division_name: string;
    division_code: string;
    railway_site_supervisor?: string;
    agency_site_supervisor?: string;
    contractor?: number | null;
    contractor_name?: string | null;
  };
  reporting_date?: string;
  rows: DailyReportRow[];
  summary: {
    activities: number;
    activities_entered: number;
    total_manpower: number;
    over_completed_rows: number;
  };
}

export interface DailyReportListItem {
  reviewer_remark?: string;
  constraints?: string;
  id: number;
  project: number;
  project_code: string;
  project_name: string;
  division: number;
  division_name: string;
  division_code: string;
  reporting_date: string;
  status: string;
  status_label: string;
  railway_site_supervisor: string;
  agency_site_supervisor: string;
  entry_count: number;
  submitted_by: string | null;
  updated_at: string;
  is_editable: boolean;
}

export interface WeeklyReportPayload {
  project: {
    id: number;
    project_code: string;
    project_name: string;
    division: number;
    division_name: string;
    division_code: string;
    category: string;
    category_label: string;
    contractor_name: string | null;
    railway_site_supervisor: string;
    agency_site_supervisor: string;
    target_date: string | null;
    status: string;
    status_label: string;
  };
  period: { start: string; end: string; dates: string[] };
  rows: {
    activity_id: number;
    activity_code: string;
    activity_name: string;
    unit_code: string;
    unit_symbol: string;
    total_quantity: number;
    opening_completed: number;
    opening_week: number;
    daily: Record<string, number>;
    period_total: number;
    cumulative_completed: number;
    remaining_quantity: number;
    completion_percent: number | null;
    target_date: string | null;
    remarks: string;
    over_completed: boolean;
  }[];
  summary: {
    activities: number;
    indicative_progress: number | null;
    measurable_activities: number;
    activities_with_progress: number;
  };
  methodology: string;
}

export interface DeadlinesPayload {
  generated_at: string;
  overdue_projects: {
    id: number;
    project_code: string;
    project_name: string;
    division: string;
    division_code: string;
    status: string;
    status_label: string;
    target_date: string;
    indicative_progress: number | null;
    days_overdue: number;
  }[];
  upcoming_projects: {
    id: number;
    project_code: string;
    project_name: string;
    division: string;
    division_code: string;
    status: string;
    status_label: string;
    target_date: string;
    indicative_progress: number | null;
    days_remaining: number;
  }[];
  missing_target_date: {
    id: number;
    project_code: string;
    project_name: string;
    division_code: string;
    status: string;
    status_label: string;
    type: string;
  }[];
  overdue_activities: (DelayedActivity & { division_code: string; days_overdue: number })[];
  counts: {
    overdue_projects: number;
    upcoming_projects: number;
    missing_target_date: number;
    overdue_activities: number;
  };
}

export interface ManpowerPayload {
  generated_at: string;
  window_days: number;
  projects: {
    project_id: number;
    project_code: string;
    project_name: string;
    division_code: string;
    days: number;
    total_activity_deployments: number;
    latest_date: string | null;
  }[];
  daily_totals: { date: string; manpower: number }[];
  note: string;
}

export interface HistoryEntry {
  id: number;
  project_id: number | null;
  project_code: string | null;
  entity_type: string;
  entity_id: string;
  action: string;
  summary: string;
  actor: string;
  created_at: string;
}

export interface ProjectDashboard {
  project: Project;
  indicative_progress: number | null;
  activities: ProjectActivity[];
  recent_reports: {
    id: number;
    reporting_date: string;
    status: string;
    status_label: string;
    entry_count: number;
    updated_at: string;
    submitted_by: string | null;
  }[];
  upcoming_activities: {
    activity_id: number;
    activity_code: string;
    activity_name: string;
    target_date: string | null;
    days_remaining: number | null;
    completion_percent: number | null;
  }[];
  delayed_activities: DelayedActivity[];
  history: {
    id: number;
    entity_type: string;
    entity_id: string;
    action: string;
    summary: string;
    actor: string;
    created_at: string;
  }[];
  manpower: ManpowerSummary;
}

/* -------------------------------------------------------------------------- */
/* Excel import (upload → review → resolve → confirm)                          */
/* -------------------------------------------------------------------------- */

export type ExcelIssueSeverity = "error" | "warning" | "info";

export interface ExcelIssue {
  severity: ExcelIssueSeverity;
  code: string;
  message: string;
  source_row: number | null;
  cell: string | null;
  activity: string | null;
  row_id: string | null;
  resolution: string | null;
}

export interface ExcelDayValue {
  /** 1-based day number inside the reporting week. */
  index: number;
  date: string;
  value: string | null;
  reported: boolean;
}

export interface ExcelCandidate {
  id: number;
  activity_code: string;
  activity_name: string;
  unit_symbol: string;
  score: number;
}

export type ExcelMatchStatus = "saved_mapping" | "exact" | "fuzzy" | "unmatched" | "manual";

export interface ExcelRow {
  row_id: string;
  source_row: number | null;
  serial: string | null;
  description: string | null;
  normalized_description: string;
  unit_hint: string;
  include: boolean;
  duplicate_class: string;
  duplicate_resolution: string;
  duplicate_with_rows: number[];
  total_scope: string | null;
  scope_unresolved: boolean;
  opening_cumulative: string | null;
  tdc_date: string | null;
  tdc_text: string;
  remarks: string;
  activity_id: number | null;
  activity_code: string | null;
  activity_name: string | null;
  unit_symbol: string | null;
  match_status: ExcelMatchStatus;
  candidates: ExcelCandidate[];
  unit_mismatch: boolean;
  daily: ExcelDayValue[];
  weekly_total: string;
  calculated_cumulative: string;
  calculated_balance: string;
  status: "error" | "warning" | "ok";
}

export interface ExcelProjectRef {
  id: number;
  project_code: string;
  project_name: string;
  division: number;
  division_name: string;
  division_code: string;
  section_name: string | null;
}

export interface ExcelBatch {
  id: number;
  status: string;
  status_label: string;
  filename: string;
  worksheet: string;
  fingerprint: string;
  template_code: string;
  template_version: string;
  reporting_start: string | null;
  reporting_end: string | null;
  uploaded_at: string;
  confirmed_at: string | null;
  total_detected_rows: number;
  imported_rows: number;
  skipped_rows: number;
  warning_count: number;
  error_count: number;
  linked_report_ids: number[];
  uploaded_by: string;
  project: number | null;
}

export interface ExcelPeriodDay {
  index: number;
  date: string;
  column: string;
  reported: boolean;
  selected: boolean;
}

export interface ExcelPeriod {
  start: string | null;
  end: string | null;
  reference_date: string | null;
  previous_cumulative_date: string | null;
  cumulative_header_date: string | null;
  period_raw: string | null;
  days: ExcelPeriodDay[];
}

export interface ExcelSummary {
  activities: number;
  activities_matched: number;
  days_with_entries: number;
  days_total: number;
  days_selected: number;
  manpower_categories: number;
  additional_rows: number;
  errors: number;
  warnings: number;
  info: number;
}

export type ExcelReconciliationStatus =
  | "NEW"
  | "UNCHANGED"
  | "UPDATED"
  | "CONFLICT"
  | "MISSING_IN_UPLOAD"
  | "DUPLICATE";

export interface ExcelReconciliationItem {
  activity_id: number;
  activity_name: string;
  date: string;
  status: ExcelReconciliationStatus;
  uploaded: string | null;
  existing: string | null;
  report_status: string | null;
  source_row: number | null;
  row_id: string | null;
  action?: string;
}

export interface ExcelConflictOption {
  key: string;
  activity_name: string;
  date: string;
  existing: string | null;
  uploaded: string | null;
  report_status: string;
}

export interface ExcelManpowerRow {
  label: string;
  category: string;
  values: (number | null)[];
}

export interface ExcelAgency {
  fields: Record<string, string>;
  parsed: Record<string, { name: string; phone: string }>;
}

export interface ExcelActivityCandidate {
  id: number;
  activity_code: string;
  activity_name: string;
  unit_symbol: string;
  total_quantity: string;
}

export interface ExcelPreview {
  batch: ExcelBatch;
  template: {
    code: string;
    version: string;
    worksheet: string;
    title: string;
    project_identifier: string;
    filename: string;
  };
  project: ExcelProjectRef | null;
  project_match_method: string;
  project_candidates: (ExcelProjectRef & { score: number })[];
  period: ExcelPeriod;
  summary: ExcelSummary;
  rows: ExcelRow[];
  manpower: ExcelManpowerRow[];
  agency: ExcelAgency;
  issues: ExcelIssue[];
  reconciliation: ExcelReconciliationItem[];
  conflict_options: ExcelConflictOption[];
  existing_reports: { date: string; status: string; status_label: string; entries: number }[];
  activity_candidates: ExcelActivityCandidate[];
  can_confirm: boolean;
  can_initialize_opening: boolean;
}

export interface ExcelHistoryItem {
  id: number;
  status: string;
  status_label: string;
  filename: string;
  worksheet: string;
  project: ExcelProjectRef | null;
  reporting_start: string | null;
  reporting_end: string | null;
  uploaded_by: string;
  uploaded_at: string;
  confirmed_at: string | null;
  imported_rows: number;
  warning_count: number;
  error_count: number;
  linked_report_count: number;
}

export interface ExcelLinkedReport {
  id: number;
  date: string;
  status: string;
  status_label: string;
  created: boolean;
  entries: number;
}

export interface ExcelConfirmResult {
  batch: ExcelBatch;
  already_imported: boolean;
  reports: ExcelLinkedReport[];
  imported_entries?: number;
  skipped_entries?: number;
}

/** GET /reports/excel/<id>/ for imported or cancelled batches. */
export interface ExcelReadonlyResult {
  batch: ExcelBatch;
  reports: ExcelLinkedReport[];
  readonly: true;
}

/** Corrections accepted by PATCH /reports/excel/<id>/. */
export interface ExcelCorrections {
  project_id?: number | null;
  selected_dates?: string[];
  initialize_opening?: boolean;
  conflict_resolutions?: Record<string, "keep_existing" | "">;
  rows?: Record<
    string,
    {
      include?: boolean;
      duplicate_resolution?: "" | "use" | "ignore" | "map";
      activity_id?: number | null;
      total_scope?: string | null;
      opening_cumulative?: string | null;
      remarks?: string;
      daily?: Record<string, string | number | null>;
    }
  >;
  agency?: Record<string, string>;
  manpower?: Record<string, Record<string, number | null>>;
}
