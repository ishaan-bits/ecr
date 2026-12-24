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
