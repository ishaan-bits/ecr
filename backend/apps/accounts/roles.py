"""Application roles for the demonstration prototype.

These are software roles, not official railway designations.
"""
ROLE_ADMIN = "system_admin"
ROLE_HQ_EXECUTIVE = "hq_executive"
ROLE_HQ_OFFICER = "hq_officer"
ROLE_DIVISIONAL_OFFICER = "divisional_officer"
ROLE_PROJECT_OFFICER = "project_officer"
ROLE_FIELD_ENGINEER = "field_engineer"
ROLE_VIEWER = "viewer"

ROLE_CHOICES = [
    (ROLE_ADMIN, "System Administrator"),
    (ROLE_HQ_EXECUTIVE, "Headquarters Executive"),
    (ROLE_HQ_OFFICER, "Headquarters Officer"),
    (ROLE_DIVISIONAL_OFFICER, "Divisional Officer"),
    (ROLE_PROJECT_OFFICER, "Project Officer"),
    (ROLE_FIELD_ENGINEER, "Field Engineer"),
    (ROLE_VIEWER, "Read-only Viewer"),
]

ROLE_LABELS = dict(ROLE_CHOICES)

HQ_ROLES = {ROLE_ADMIN, ROLE_HQ_EXECUTIVE, ROLE_HQ_OFFICER}

# Roles that may create or modify projects, activities and reports.
WRITE_ROLES = {
    ROLE_ADMIN,
    ROLE_HQ_OFFICER,
    ROLE_DIVISIONAL_OFFICER,
    ROLE_PROJECT_OFFICER,
    ROLE_FIELD_ENGINEER,
}


def role_of(request):
    """Resolve the effective application role for a request.

    Returns None when the caller has no access at all.
    """
    from django.conf import settings

    user = getattr(request, "user", None)
    if user is not None and user.is_authenticated:
        profile = getattr(user, "employee_profile", None)
        if profile is not None and profile.is_active:
            return profile.role
        if user.is_staff:
            return ROLE_ADMIN
        return ROLE_VIEWER
    if settings.DEMO_MODE:
        return ROLE_VIEWER
    return None


def scope_of(request):
    """Return the organisational unit id the caller is restricted to, if any."""
    user = getattr(request, "user", None)
    if user is None or not user.is_authenticated:
        return None
    profile = getattr(user, "employee_profile", None)
    if profile is None:
        return None
    if profile.role in HQ_ROLES:
        return None
    if profile.unit_id is not None and profile.unit.unit_type == "division":
        return profile.unit_id
    return None
