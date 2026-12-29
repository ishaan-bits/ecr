"""Central permission catalogue and provisional role-permission matrix.

Permission codes use a ``module.action`` convention. They are stored on
``RolePermission`` rows so administrators can adjust them without code
changes; the tables here are the *seed defaults* only.

The matrix is a PROVISIONAL demonstration configuration. It is not an
officially confirmed statement of railway delegation of authority.
"""
from __future__ import annotations

# --- Dashboard -------------------------------------------------------------
DASHBOARD_VIEW_ZONE = "dashboard.view_zone"
DASHBOARD_VIEW_DIVISION = "dashboard.view_division"
DASHBOARD_VIEW_SECTION = "dashboard.view_section"
DASHBOARD_VIEW_PROJECT = "dashboard.view_project"
DASHBOARD_VIEW_PERSONAL = "dashboard.view_personal"

# --- Organisation ----------------------------------------------------------
ORGANISATION_VIEW = "organisation.view"
ORGANISATION_MANAGE = "organisation.manage"
ORGANISATION_VIEW_REPORTING = "organisation.view_reporting_structure"

# --- Projects --------------------------------------------------------------
PROJECTS_VIEW = "projects.view"
PROJECTS_CREATE = "projects.create"
PROJECTS_EDIT = "projects.edit"
PROJECTS_ARCHIVE = "projects.archive"
PROJECTS_ASSIGN_PERSONNEL = "projects.assign_personnel"
PROJECTS_UPDATE_DEADLINE = "projects.update_deadline"
PROJECTS_VIEW_PROGRESS = "projects.view_progress"

# --- Activities ------------------------------------------------------------
ACTIVITIES_VIEW = "activities.view"
ACTIVITIES_CREATE = "activities.create"
ACTIVITIES_EDIT = "activities.edit"
ACTIVITIES_ARCHIVE = "activities.archive"
ACTIVITIES_UPDATE_SCOPE = "activities.update_scope"

# --- Daily progress reports ------------------------------------------------
DPR_VIEW = "dpr.view"
DPR_CREATE = "dpr.create"
DPR_EDIT_OWN_DRAFT = "dpr.edit_own_draft"
DPR_SUBMIT = "dpr.submit"
DPR_VERIFY = "dpr.verify"
DPR_RETURN = "dpr.return"
DPR_APPROVE = "dpr.approve"
DPR_VIEW_HISTORY = "dpr.view_history"
DPR_EXPORT = "dpr.export"

# --- Weekly reports --------------------------------------------------------
WEEKLY_VIEW = "weekly.view"
WEEKLY_GENERATE = "weekly.generate"
WEEKLY_REVIEW = "weekly.review"
WEEKLY_EXPORT = "weekly.export"

# --- Excel import ----------------------------------------------------------
EXCEL_IMPORT_UPLOAD = "excel_import.upload"
EXCEL_IMPORT_PREVIEW = "excel_import.preview"
EXCEL_IMPORT_CONFIRM = "excel_import.confirm"
EXCEL_IMPORT_INITIALIZE_OPENING = "excel_import.initialize_opening_balance"
EXCEL_IMPORT_VIEW_OWN_HISTORY = "excel_import.view_own_history"
EXCEL_IMPORT_VIEW_SCOPED_HISTORY = "excel_import.view_scoped_history"

# --- Contractors -----------------------------------------------------------
CONTRACTORS_VIEW = "contractors.view"
CONTRACTORS_CREATE = "contractors.create"
CONTRACTORS_EDIT = "contractors.edit"

# --- Manpower --------------------------------------------------------------
MANPOWER_VIEW = "manpower.view"
MANPOWER_RECORD = "manpower.record"
MANPOWER_EDIT = "manpower.edit"

# --- Administration --------------------------------------------------------
USERS_VIEW = "users.view"
USERS_CREATE = "users.create"
USERS_EDIT = "users.edit"
USERS_DEACTIVATE = "users.deactivate"
USERS_RESET_PASSWORD = "users.reset_password"
ROLES_VIEW = "roles.view"
ROLES_ASSIGN = "roles.assign"
PERMISSIONS_MANAGE = "permissions.manage"
SETTINGS_MANAGE = "settings.manage"

# --- Audit -----------------------------------------------------------------
AUDIT_VIEW = "audit.view"
AUDIT_EXPORT = "audit.export"

# Every known permission code -> human label.
PERMISSION_LABELS: dict[str, str] = {
    DASHBOARD_VIEW_ZONE: "View headquarters dashboard",
    DASHBOARD_VIEW_DIVISION: "View division dashboard",
    DASHBOARD_VIEW_SECTION: "View section dashboard",
    DASHBOARD_VIEW_PROJECT: "View project dashboard",
    DASHBOARD_VIEW_PERSONAL: "View personal workspace",
    ORGANISATION_VIEW: "View organisation structure",
    ORGANISATION_MANAGE: "Manage organisation structure",
    ORGANISATION_VIEW_REPORTING: "View reporting structure",
    PROJECTS_VIEW: "View projects",
    PROJECTS_CREATE: "Create projects",
    PROJECTS_EDIT: "Edit projects",
    PROJECTS_ARCHIVE: "Archive projects",
    PROJECTS_ASSIGN_PERSONNEL: "Assign personnel to projects",
    PROJECTS_UPDATE_DEADLINE: "Update project deadlines",
    PROJECTS_VIEW_PROGRESS: "View project progress",
    ACTIVITIES_VIEW: "View activities",
    ACTIVITIES_CREATE: "Create activities",
    ACTIVITIES_EDIT: "Edit activities",
    ACTIVITIES_ARCHIVE: "Archive activities",
    ACTIVITIES_UPDATE_SCOPE: "Update activity scope",
    DPR_VIEW: "View daily progress reports",
    DPR_CREATE: "Create daily progress reports",
    DPR_EDIT_OWN_DRAFT: "Edit own draft reports",
    DPR_SUBMIT: "Submit daily progress reports",
    DPR_VERIFY: "Verify daily progress reports",
    DPR_RETURN: "Return reports for correction",
    DPR_APPROVE: "Approve daily progress reports",
    DPR_VIEW_HISTORY: "View report history",
    DPR_EXPORT: "Export daily progress reports",
    WEEKLY_VIEW: "View weekly reports",
    WEEKLY_GENERATE: "Generate weekly reports",
    WEEKLY_REVIEW: "Review weekly reports",
    WEEKLY_EXPORT: "Export weekly reports",
    EXCEL_IMPORT_UPLOAD: "Upload Excel progress workbooks",
    EXCEL_IMPORT_PREVIEW: "Preview Excel workbook extracts",
    EXCEL_IMPORT_CONFIRM: "Confirm Excel imports",
    EXCEL_IMPORT_INITIALIZE_OPENING: "Initialize opening balances from an Excel import",
    EXCEL_IMPORT_VIEW_OWN_HISTORY: "View own Excel import history",
    EXCEL_IMPORT_VIEW_SCOPED_HISTORY: "View Excel import history in jurisdiction",
    CONTRACTORS_VIEW: "View contractors",
    CONTRACTORS_CREATE: "Create contractors",
    CONTRACTORS_EDIT: "Edit contractors",
    MANPOWER_VIEW: "View manpower information",
    MANPOWER_RECORD: "Record manpower",
    MANPOWER_EDIT: "Edit manpower records",
    USERS_VIEW: "View employee accounts",
    USERS_CREATE: "Create employee accounts",
    USERS_EDIT: "Edit employee accounts",
    USERS_DEACTIVATE: "Deactivate employee accounts",
    USERS_RESET_PASSWORD: "Reset employee passwords",
    ROLES_VIEW: "View roles and permissions",
    ROLES_ASSIGN: "Assign roles",
    PERMISSIONS_MANAGE: "Manage role permissions",
    SETTINGS_MANAGE: "Manage application settings",
    AUDIT_VIEW: "View audit history",
    AUDIT_EXPORT: "Export audit history",
}

# Permissions that are scope-independent: any active assignment whose role
# grants them satisfies the check regardless of the assignment's data scope.
# They cover administration and configuration actions only.
SCOPE_AGNOSTIC_CODES: frozenset[str] = frozenset(
    {
        USERS_VIEW,
        USERS_CREATE,
        USERS_EDIT,
        USERS_DEACTIVATE,
        USERS_RESET_PASSWORD,
        ROLES_VIEW,
        ROLES_ASSIGN,
        PERMISSIONS_MANAGE,
        SETTINGS_MANAGE,
        ORGANISATION_MANAGE,
    }
)

# Codes that only a ZONE-scoped assignment can satisfy (zone-wide views).
ZONE_ONLY_CODES: frozenset[str] = frozenset({DASHBOARD_VIEW_ZONE})

# Modules shown in the administrative permission matrix.
PERMISSION_MODULES: list[tuple[str, list[str]]] = [
    ("Dashboard", [
        DASHBOARD_VIEW_ZONE,
        DASHBOARD_VIEW_DIVISION,
        DASHBOARD_VIEW_PROJECT,
        DASHBOARD_VIEW_PERSONAL,
    ]),
    ("Organisation", [ORGANISATION_VIEW, ORGANISATION_VIEW_REPORTING, ORGANISATION_MANAGE]),
    ("Projects", [
        PROJECTS_VIEW,
        PROJECTS_CREATE,
        PROJECTS_EDIT,
        PROJECTS_ARCHIVE,
        PROJECTS_UPDATE_DEADLINE,
        PROJECTS_VIEW_PROGRESS,
    ]),
    ("Activities", [ACTIVITIES_VIEW, ACTIVITIES_CREATE, ACTIVITIES_EDIT, ACTIVITIES_ARCHIVE]),
    ("Daily Reports", [
        DPR_VIEW,
        DPR_CREATE,
        DPR_EDIT_OWN_DRAFT,
        DPR_SUBMIT,
        DPR_VERIFY,
        DPR_RETURN,
        DPR_APPROVE,
        DPR_EXPORT,
    ]),
    ("Weekly Reports", [WEEKLY_VIEW, WEEKLY_GENERATE, WEEKLY_EXPORT]),
    ("Excel Import", [
        EXCEL_IMPORT_UPLOAD,
        EXCEL_IMPORT_PREVIEW,
        EXCEL_IMPORT_CONFIRM,
        EXCEL_IMPORT_INITIALIZE_OPENING,
        EXCEL_IMPORT_VIEW_OWN_HISTORY,
        EXCEL_IMPORT_VIEW_SCOPED_HISTORY,
    ]),
    ("Manpower", [MANPOWER_VIEW, MANPOWER_RECORD]),
    ("Contractors", [CONTRACTORS_VIEW, CONTRACTORS_CREATE, CONTRACTORS_EDIT]),
    ("Employees", [USERS_VIEW, USERS_CREATE, USERS_EDIT, USERS_DEACTIVATE, USERS_RESET_PASSWORD]),
    ("Administration", [ROLES_VIEW, ROLES_ASSIGN, PERMISSIONS_MANAGE, SETTINGS_MANAGE, AUDIT_VIEW]),
]

# ---------------------------------------------------------------------------
# Provisional default role codes and their seeded permissions.
# ---------------------------------------------------------------------------
ROLE_HQ_EXECUTIVE = "hq_executive"
ROLE_HQ_OFFICER = "hq_officer"
ROLE_DIVISIONAL_HEAD = "divisional_head"
ROLE_DIVISIONAL_OFFICER = "divisional_officer"
ROLE_PROJECT_SUPERVISOR = "project_officer"
ROLE_FIELD_ENGINEER = "field_engineer"
ROLE_DATA_ENTRY = "data_entry_operator"
ROLE_VIEWER = "viewer"
ROLE_ADMIN = "system_admin"

# role code -> (name, description, [permission codes])
DEFAULT_ROLES: dict[str, tuple[str, str, list[str]]] = {
    ROLE_HQ_EXECUTIVE: (
        "Headquarters Executive",
        "Zonal oversight of S&T projects and divisional performance (illustrative: PCSTE).",
        [
            DASHBOARD_VIEW_ZONE,
            DASHBOARD_VIEW_DIVISION,
            ORGANISATION_VIEW,
            ORGANISATION_VIEW_REPORTING,
            PROJECTS_VIEW,
            PROJECTS_VIEW_PROGRESS,
            ACTIVITIES_VIEW,
            DPR_VIEW,
            DPR_VIEW_HISTORY,
            DPR_EXPORT,
            WEEKLY_VIEW,
            WEEKLY_GENERATE,
            WEEKLY_EXPORT,
            EXCEL_IMPORT_VIEW_SCOPED_HISTORY,
            MANPOWER_VIEW,
            CONTRACTORS_VIEW,
            AUDIT_VIEW,
        ],
    ),
    ROLE_HQ_OFFICER: (
        "Headquarters Officer",
        "Headquarters portfolio review within authorised units (illustrative: CSE, CCE, CSTE, Dy. CSTE).",
        [
            DASHBOARD_VIEW_ZONE,
            DASHBOARD_VIEW_DIVISION,
            ORGANISATION_VIEW,
            PROJECTS_VIEW,
            PROJECTS_VIEW_PROGRESS,
            ACTIVITIES_VIEW,
            DPR_VIEW,
            DPR_VERIFY,
            DPR_RETURN,
            DPR_VIEW_HISTORY,
            DPR_EXPORT,
            WEEKLY_VIEW,
            WEEKLY_GENERATE,
            WEEKLY_EXPORT,
            EXCEL_IMPORT_VIEW_SCOPED_HISTORY,
            MANPOWER_VIEW,
            CONTRACTORS_VIEW,
        ],
    ),
    ROLE_DIVISIONAL_HEAD: (
        "Divisional Head",
        "Full divisional S&T oversight (illustrative: Sr. DSTE).",
        [
            DASHBOARD_VIEW_DIVISION,
            ORGANISATION_VIEW,
            ORGANISATION_VIEW_REPORTING,
            PROJECTS_VIEW,
            PROJECTS_CREATE,
            PROJECTS_EDIT,
            PROJECTS_UPDATE_DEADLINE,
            PROJECTS_VIEW_PROGRESS,
            ACTIVITIES_VIEW,
            ACTIVITIES_CREATE,
            ACTIVITIES_EDIT,
            DPR_VIEW,
            DPR_VERIFY,
            DPR_RETURN,
            DPR_APPROVE,
            DPR_VIEW_HISTORY,
            DPR_EXPORT,
            WEEKLY_VIEW,
            WEEKLY_GENERATE,
            WEEKLY_EXPORT,
            EXCEL_IMPORT_VIEW_SCOPED_HISTORY,
            MANPOWER_VIEW,
            CONTRACTORS_VIEW,
            AUDIT_VIEW,
        ],
    ),
    ROLE_DIVISIONAL_OFFICER: (
        "Divisional Officer",
        "Divisional progress monitoring and report verification (illustrative: DSTE, ADSTE).",
        [
            DASHBOARD_VIEW_DIVISION,
            ORGANISATION_VIEW,
            PROJECTS_VIEW,
            PROJECTS_VIEW_PROGRESS,
            ACTIVITIES_VIEW,
            DPR_VIEW,
            DPR_VERIFY,
            DPR_RETURN,
            DPR_VIEW_HISTORY,
            DPR_EXPORT,
            WEEKLY_VIEW,
            WEEKLY_GENERATE,
            WEEKLY_EXPORT,
            EXCEL_IMPORT_VIEW_SCOPED_HISTORY,
            MANPOWER_VIEW,
            CONTRACTORS_VIEW,
        ],
    ),
    ROLE_PROJECT_SUPERVISOR: (
        "Section / Project Supervisor",
        "Supervision of assigned projects and field submissions (illustrative: SSE).",
        [
            DASHBOARD_VIEW_PROJECT,
            ORGANISATION_VIEW,
            PROJECTS_VIEW,
            PROJECTS_VIEW_PROGRESS,
            ACTIVITIES_VIEW,
            DPR_VIEW,
            DPR_CREATE,
            DPR_EDIT_OWN_DRAFT,
            DPR_SUBMIT,
            DPR_VERIFY,
            DPR_RETURN,
            DPR_VIEW_HISTORY,
            WEEKLY_VIEW,
            MANPOWER_VIEW,
            MANPOWER_RECORD,
            EXCEL_IMPORT_UPLOAD,
            EXCEL_IMPORT_PREVIEW,
            EXCEL_IMPORT_CONFIRM,
            EXCEL_IMPORT_INITIALIZE_OPENING,
            EXCEL_IMPORT_VIEW_OWN_HISTORY,
        ],
    ),
    ROLE_FIELD_ENGINEER: (
        "Field Engineer",
        "Daily progress entry on assigned projects (illustrative: JE).",
        [
            DASHBOARD_VIEW_PERSONAL,
            PROJECTS_VIEW,
            PROJECTS_VIEW_PROGRESS,
            ACTIVITIES_VIEW,
            DPR_VIEW,
            DPR_CREATE,
            DPR_EDIT_OWN_DRAFT,
            DPR_SUBMIT,
            DPR_VIEW_HISTORY,
            WEEKLY_VIEW,
            MANPOWER_RECORD,
            EXCEL_IMPORT_UPLOAD,
            EXCEL_IMPORT_PREVIEW,
            EXCEL_IMPORT_CONFIRM,
            EXCEL_IMPORT_INITIALIZE_OPENING,
            EXCEL_IMPORT_VIEW_OWN_HISTORY,
        ],
    ),
    ROLE_DATA_ENTRY: (
        "Data Entry Operator",
        "Data entry on explicitly assigned units or projects.",
        [
            DASHBOARD_VIEW_PERSONAL,
            PROJECTS_VIEW,
            ACTIVITIES_VIEW,
            DPR_VIEW,
            DPR_CREATE,
            DPR_EDIT_OWN_DRAFT,
            DPR_SUBMIT,
            DPR_VIEW_HISTORY,
            EXCEL_IMPORT_UPLOAD,
            EXCEL_IMPORT_PREVIEW,
            EXCEL_IMPORT_CONFIRM,
            EXCEL_IMPORT_INITIALIZE_OPENING,
            EXCEL_IMPORT_VIEW_OWN_HISTORY,
        ],
    ),
    ROLE_VIEWER: (
        "Read-only Viewer",
        "Read-only access to explicitly authorised records.",
        [
            DASHBOARD_VIEW_DIVISION,
            ORGANISATION_VIEW,
            PROJECTS_VIEW,
            PROJECTS_VIEW_PROGRESS,
            ACTIVITIES_VIEW,
            DPR_VIEW,
            WEEKLY_VIEW,
            MANPOWER_VIEW,
            CONTRACTORS_VIEW,
        ],
    ),
    ROLE_ADMIN: (
        "System Administrator",
        "Application and account administration. Does NOT carry engineering "
        "report approval authority.",
        [
            USERS_VIEW,
            USERS_CREATE,
            USERS_EDIT,
            USERS_DEACTIVATE,
            USERS_RESET_PASSWORD,
            ROLES_VIEW,
            ROLES_ASSIGN,
            PERMISSIONS_MANAGE,
            SETTINGS_MANAGE,
            ORGANISATION_VIEW,
            ORGANISATION_MANAGE,
            ORGANISATION_VIEW_REPORTING,
            AUDIT_VIEW,
        ],
    ),
}


def permissions_for_role(role_code: str) -> list[str]:
    entry = DEFAULT_ROLES.get(role_code)
    return list(entry[2]) if entry else []

# Every known permission code (stable order for API payloads).
ALL_CODES: list[str] = list(PERMISSION_LABELS)
