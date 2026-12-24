"""Display choices only. Authority comes from current scoped assignments."""
from apps.accounts.permissions import (
    DEFAULT_ROLES, ROLE_ADMIN, ROLE_DATA_ENTRY, ROLE_DIVISIONAL_HEAD,
    ROLE_DIVISIONAL_OFFICER, ROLE_FIELD_ENGINEER, ROLE_HQ_EXECUTIVE,
    ROLE_HQ_OFFICER, ROLE_PROJECT_SUPERVISOR, ROLE_VIEWER,
)

ROLE_CHOICES = [(code, values[0]) for code, values in DEFAULT_ROLES.items()]
ROLE_LABELS = dict(ROLE_CHOICES)
