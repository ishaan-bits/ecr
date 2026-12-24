from django.conf import settings
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.accounts.roles import ROLE_LABELS
from apps.projects.models import (
    PROJECT_CATEGORIES,
    PROJECT_PRIORITIES,
    PROJECT_STATUSES,
    ACTIVITY_STATUSES,
    UnitOfMeasure,
)
from apps.reporting.models import REPORT_STATUSES
from apps.organisation.models import UNIT_TYPES


@api_view(["GET"])
@permission_classes([AllowAny])
def options(request):
    """Configuration options used by frontend filters and forms.

    These values are demonstration configuration and can be extended without
    changing the frontend structure.
    """
    return Response(
        {
            "project_categories": [
                {"value": value, "label": label} for value, label in PROJECT_CATEGORIES
            ],
            "project_statuses": [
                {"value": value, "label": label} for value, label in PROJECT_STATUSES
            ],
            "project_priorities": [
                {"value": value, "label": label} for value, label in PROJECT_PRIORITIES
            ],
            "activity_statuses": [
                {"value": value, "label": label} for value, label in ACTIVITY_STATUSES
            ],
            "report_statuses": [
                {"value": value, "label": label} for value, label in REPORT_STATUSES
            ],
            "unit_types": [{"value": value, "label": label} for value, label in UNIT_TYPES],
            "roles": [{"value": value, "label": label} for value, label in ROLE_LABELS.items()],
            "units_of_measure": [
                {"id": u.id, "code": u.code, "name": u.name, "symbol": u.symbol}
                for u in UnitOfMeasure.objects.filter(is_active=True).order_by("order", "code")
            ],
            "demo_mode": settings.DEMO_MODE,
            "demo_role_switching": settings.DEMO_ROLE_SWITCHING,
        }
    )


@api_view(["GET"])
@permission_classes([AllowAny])
def health(request):
    from django.db import connection

    from apps.projects.models import Project

    try:
        connection.ensure_connection()
        database = "ok"
    except Exception:  # pragma: no cover - defensive
        database = "unavailable"
    return Response(
        {
            "status": "ok",
            "service": "ecr-st-management-api",
            "database": database,
            "demo_mode": settings.DEMO_MODE,
            "project_count": Project.objects.count(),
        }
    )
