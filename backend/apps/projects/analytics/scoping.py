"""Jurisdiction resolution for the analytics endpoints.

Authorization runs BEFORE any aggregation: the caller's visible divisions and
projects are resolved first, and only then are numbers computed.
"""
from __future__ import annotations

from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.accounts import access
from apps.accounts.permissions import DASHBOARD_VIEW_ZONE, PROJECTS_VIEW
from apps.organisation.models import OrganisationUnit
from apps.projects import services as project_services


def _parse_division(raw):
    try:
        value = int(str(raw).strip())
    except (TypeError, ValueError):
        raise ValidationError("division must be an integer id.")
    division = (
        OrganisationUnit.objects.filter(pk=value, unit_type="division", is_active=True).first()
    )
    if division is None:
        raise NotFound("Division not found.")
    return division


def resolve_scope(request) -> dict:
    """Resolve and authorise the caller's division scope.

    Zone-scoped callers (``dashboard.view_zone``) may omit ``division`` and see
    every division. Every other caller MUST name a division inside their
    visible divisions; a foreign division is reported as 404 (never 403) to
    mirror the existing division endpoints.
    """
    profile = access.profile_of(request.user)
    raw = request.query_params.get("division")
    if not access.can(profile, DASHBOARD_VIEW_ZONE):
        if not raw:
            raise PermissionDenied("A division parameter is required for your scope.")
        division = _parse_division(raw)
        if not access.can_access_division(profile, division.id, PROJECTS_VIEW):
            raise NotFound("Division not found.")
        return {
            "profile": profile,
            "division": division,
            "division_ids": [division.id],
            "zone": False,
        }
    if not raw:
        return {"profile": profile, "division": None, "division_ids": None, "zone": True}
    division = _parse_division(raw)
    return {"profile": profile, "division": division, "division_ids": [division.id], "zone": True}


def scoped_projects(scope: dict, params: dict):
    """The caller's project population for this request, filters applied.

    ``visible_project_ids`` runs last so no aggregation can ever see a project
    outside the caller's jurisdiction.
    """
    qs = project_services._scope_projects(
        divisions=scope["division_ids"],
        category=params.get("category"),
        status=params.get("status"),
    ).select_related("division", "contractor")
    project = params.get("project")
    if project:
        qs = qs.filter(pk=project)
    ids = access.visible_project_ids(scope["profile"], PROJECTS_VIEW)
    if ids is None:
        return qs
    if not ids:
        return qs.none()
    return qs.filter(pk__in=ids)


def scope_divisions(scope: dict) -> list:
    """Divisions in scope: the named one, else every active division."""
    if scope["division"] is not None:
        return [scope["division"]]
    return project_services._scope_divisions()
