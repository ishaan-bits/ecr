"""Read-only analytics endpoints.

All three views follow the dashboard pattern: resolve the caller's
jurisdiction first (401 anonymous, 403 missing scope, 404 foreign division),
then hand a plain params dict to the payload builders.
"""
from __future__ import annotations

from rest_framework.decorators import api_view
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.projects.analytics import services
from apps.projects.analytics.scoping import resolve_scope


def _int_param(raw, field: str):
    if not raw:
        return None
    try:
        return int(str(raw).strip())
    except (TypeError, ValueError):
        raise ValidationError(f"{field} must be an integer id.")


def _params(request) -> dict:
    query = request.query_params
    return {
        "range": (query.get("range") or "").strip() or None,
        "from": (query.get("from") or "").strip() or None,
        "to": (query.get("to") or "").strip() or None,
        "division": (query.get("division") or "").strip() or None,
        "project": _int_param(query.get("project"), "project"),
        "category": query.get("category") or None,
        "status": query.get("status") or None,
    }


@api_view(["GET"])
def overview(request):
    scope = resolve_scope(request)
    return Response(services.overview(scope, _params(request)))


@api_view(["GET"])
def reporting(request):
    scope = resolve_scope(request)
    return Response(services.reporting(scope, _params(request)))


@api_view(["GET"])
def portfolio(request):
    scope = resolve_scope(request)
    return Response(services.projects(scope, _params(request)))
