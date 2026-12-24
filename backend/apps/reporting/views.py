from datetime import datetime, timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.accounts.roles import scope_of
from apps.core.progress import week_bounds
from apps.projects.audit import log_audit
from apps.projects.models import Project
from apps.projects.views import require_write
from apps.reporting.models import DailyProgressReport, EDITABLE_REPORT_STATUSES
from apps.reporting.services import (
    ReportValidationError,
    blank_report_payload,
    report_payload,
    save_report,
)
from apps.reporting.weekly import build_weekly_report, export_weekly_excel


def _error(exc: ReportValidationError, code: int = status.HTTP_400_BAD_REQUEST):
    return Response(
        {"error": "validation_error", "detail": exc.message, "fields": exc.field_errors},
        status=code,
    )


def _parse_date_param(raw, field: str):
    if not raw:
        return None
    try:
        return datetime.strptime(raw, "%Y-%m-%d").date()
    except ValueError:
        raise ReportValidationError(f"{field} must be in YYYY-MM-DD format.")


@api_view(["GET", "POST"])
def daily_report_list(request):
    if request.method == "POST":
        return _create_daily_report(request)
    qs = DailyProgressReport.objects.select_related(
        "project", "project__division", "submitted_by", "contractor"
    ).order_by("-reporting_date", "-updated_at")

    division = request.query_params.get("division")
    if division:
        qs = qs.filter(project__division_id=division)
    project = request.query_params.get("project")
    if project:
        qs = qs.filter(project_id=project)
    report_status = request.query_params.get("status")
    if report_status:
        qs = qs.filter(status=report_status)
    date_from = _parse_date_param(request.query_params.get("date_from"), "date_from")
    date_to = _parse_date_param(request.query_params.get("date_to"), "date_to")
    if date_from:
        qs = qs.filter(reporting_date__gte=date_from)
    if date_to:
        qs = qs.filter(reporting_date__lte=date_to)
    search = request.query_params.get("search")
    if search:
        qs = qs.filter(
            project__project_code__icontains=search
        ) | qs.filter(project__project_name__icontains=search)
    scope = scope_of(request)
    if scope is not None:
        qs = qs.filter(project__division_id=scope)

    try:
        limit = int(request.query_params.get("limit") or 100)
    except ValueError:
        limit = 100
    limit = max(1, min(limit, 500))
    total = qs.count()
    rows = []
    for report in qs[:limit]:
        rows.append(
            {
                "id": report.id,
                "project": report.project_id,
                "project_code": report.project.project_code,
                "project_name": report.project.project_name,
                "division": report.project.division_id,
                "division_name": report.project.division.name,
                "division_code": report.project.division.code,
                "reporting_date": report.reporting_date.isoformat(),
                "status": report.status,
                "status_label": report.get_status_display(),
                "railway_site_supervisor": report.railway_site_supervisor,
                "agency_site_supervisor": report.agency_site_supervisor,
                "entry_count": report.entries.count(),
                "submitted_by": report.submitted_by.username if report.submitted_by_id else None,
                "updated_at": report.updated_at.isoformat(),
                "is_editable": report.is_editable,
            }
        )
    return Response({"count": total, "results": rows})


@api_view(["GET"])
def daily_report_prepare(request):
    """Return the entry sheet for a project on a date (existing or blank)."""
    project_id = request.query_params.get("project")
    reporting_date = _parse_date_param(request.query_params.get("date"), "date")
    if not project_id:
        return Response(
            {"error": "missing_parameter", "detail": "project query parameter is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if reporting_date is None:
        reporting_date = timezone.localdate()
    try:
        project = Project.objects.select_related("division", "contractor").get(pk=project_id)
    except Project.DoesNotExist:
        return Response(
            {"error": "not_found", "detail": "Project not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    existing = DailyProgressReport.objects.filter(
        project=project, reporting_date=reporting_date
    ).first()
    if existing:
        return Response(report_payload(existing))
    return Response(blank_report_payload(project, reporting_date))


def _create_daily_report(request):
    try:
        require_write(request)
    except Exception as exc:
        return Response(
            {"error": "permission_denied", "detail": str(getattr(exc, "detail", exc))},
            status=status.HTTP_403_FORBIDDEN,
        )
    project_id = request.data.get("project")
    try:
        project = Project.objects.get(pk=project_id)
    except (Project.DoesNotExist, TypeError, ValueError):
        return Response(
            {"error": "validation_error", "detail": "A valid project is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    try:
        reporting_date = _parse_date_param(request.data.get("reporting_date"), "reporting_date")
        if reporting_date is None:
            raise ReportValidationError("reporting_date is required.")
        report = save_report(
            project=project,
            reporting_date=reporting_date,
            entries=request.data.get("entries") or [],
            status=request.data.get("status") or "draft",
            railway_site_supervisor=request.data.get("railway_site_supervisor", ""),
            agency_site_supervisor=request.data.get("agency_site_supervisor", ""),
            general_remarks=request.data.get("general_remarks", ""),
            constraints=request.data.get("constraints", ""),
            contractor_id=request.data.get("contractor"),
            submitted_by=request.user if request.user.is_authenticated else None,
            allow_over_completion=str(
                request.data.get("allow_over_completion", "")
            ).lower()
            in ("1", "true", "yes"),
        )
    except ReportValidationError as exc:
        return _error(exc)

    log_audit(
        request,
        project=project,
        entity_type="daily_report",
        entity_id=report.id,
        action="created",
        summary=f"Daily progress draft saved for {project.project_code} on {reporting_date}",
    )
    return Response(report_payload(report), status=status.HTTP_201_CREATED)


def _get_report(pk):
    try:
        return DailyProgressReport.objects.select_related(
            "project", "project__division", "contractor", "submitted_by"
        ).get(pk=pk)
    except DailyProgressReport.DoesNotExist:
        return None


@api_view(["GET", "PATCH", "PUT"])
def daily_report_detail(request, pk):
    report = _get_report(pk)
    if report is None:
        return Response(
            {"error": "not_found", "detail": "Report not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    if request.method == "GET":
        return Response(report_payload(report))

    try:
        require_write(request)
    except Exception as exc:
        return Response(
            {"error": "permission_denied", "detail": str(getattr(exc, "detail", exc))},
            status=status.HTTP_403_FORBIDDEN,
        )
    if report.status not in EDITABLE_REPORT_STATUSES:
        return Response(
            {
                "error": "not_editable",
                "detail": f"Reports in status '{report.get_status_display()}' cannot be edited.",
            },
            status=status.HTTP_400_BAD_REQUEST,
        )
    if "entries" in request.data or "reporting_date" in request.data:
        try:
            reporting_date = _parse_date_param(
                request.data.get("reporting_date"), "reporting_date"
            )
            report = save_report(
                project=report.project,
                reporting_date=reporting_date or report.reporting_date,
                entries=request.data.get("entries", []),
                status=request.data.get("status") or report.status,
                railway_site_supervisor=request.data.get(
                    "railway_site_supervisor", report.railway_site_supervisor
                ),
                agency_site_supervisor=request.data.get(
                    "agency_site_supervisor", report.agency_site_supervisor
                ),
                general_remarks=request.data.get("general_remarks", report.general_remarks),
                constraints=request.data.get("constraints", report.constraints),
                contractor_id=request.data.get("contractor", report.contractor_id),
                submitted_by=request.user if request.user.is_authenticated else report.submitted_by,
                allow_over_completion=str(
                    request.data.get("allow_over_completion", "")
                ).lower()
                in ("1", "true", "yes"),
                report=report,
            )
        except ReportValidationError as exc:
            return _error(exc)
    else:
        for field in ("railway_site_supervisor", "agency_site_supervisor", "general_remarks", "constraints"):
            if field in request.data:
                setattr(report, field, request.data.get(field) or "")
        if "contractor" in request.data:
            report.contractor_id = request.data.get("contractor") or None
        report.save()

    log_audit(
        request,
        project=report.project,
        entity_type="daily_report",
        entity_id=report.id,
        action="updated",
        summary=f"Daily progress updated for {report.project.project_code} on {report.reporting_date}",
    )
    return Response(report_payload(report))


@api_view(["POST"])
def daily_report_transition(request, pk, target):
    """Simple status transitions: submit / review / return / reopen."""
    try:
        require_write(request)
    except Exception as exc:
        return Response(
            {"error": "permission_denied", "detail": str(getattr(exc, "detail", exc))},
            status=status.HTTP_403_FORBIDDEN,
        )
    report = _get_report(pk)
    if report is None:
        return Response(
            {"error": "not_found", "detail": "Report not found."},
            status=status.HTTP_404_NOT_FOUND,
        )

    allowed = {
        "submit": ({"draft", "returned"}, "submitted"),
        "review": ({"submitted"}, "reviewed"),
        "return": ({"submitted"}, "returned"),
        "reopen": ({"reviewed"}, "draft"),
    }
    if target not in allowed:
        return Response(
            {"error": "invalid_transition", "detail": "Unknown status transition."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    from_states, to_state = allowed[target]
    if report.status not in from_states:
        return Response(
            {
                "error": "invalid_transition",
                "detail": f"Cannot {target} a report in status '{report.get_status_display()}'.",
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    if target == "submit":
        entered = report.entries.exclude(quantity_completed__isnull=True).count()
        if entered == 0:
            return Response(
                {
                    "error": "empty_report",
                    "detail": "Enter at least one activity quantity before submitting.",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        report.submitted_by = request.user if request.user.is_authenticated else None
        report.submitted_at = timezone.now()

    report.status = to_state
    report.save()

    action_labels = {
        "submit": "submitted",
        "review": "reviewed",
        "return": "returned for correction",
        "reopen": "reopened as draft",
    }
    log_audit(
        request,
        project=report.project,
        entity_type="daily_report",
        entity_id=report.id,
        action=target,
        summary=f"Daily progress for {report.project.project_code} on {report.reporting_date} {action_labels[target]}",
    )
    return Response(report_payload(report))


@api_view(["GET"])
def weekly_report(request):
    project_id = request.query_params.get("project")
    if not project_id:
        return Response(
            {"error": "missing_parameter", "detail": "project query parameter is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    try:
        project = Project.objects.select_related("division", "contractor").get(pk=project_id)
    except Project.DoesNotExist:
        return Response(
            {"error": "not_found", "detail": "Project not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    try:
        if request.query_params.get("start"):
            start = _parse_date_param(request.query_params.get("start"), "start")
        else:
            start, _ = week_bounds()
        if request.query_params.get("end"):
            end = _parse_date_param(request.query_params.get("end"), "end")
        else:
            _, end = week_bounds(start)
        payload = build_weekly_report(project, start, end)
    except ReportValidationError as exc:
        return _error(exc)
    except ValueError as exc:
        return Response(
            {"error": "validation_error", "detail": str(exc)},
            status=status.HTTP_400_BAD_REQUEST,
        )
    return Response(payload)


@api_view(["GET"])
def weekly_report_export(request):
    project_id = request.query_params.get("project")
    if not project_id:
        return Response(
            {"error": "missing_parameter", "detail": "project query parameter is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    try:
        project = Project.objects.select_related("division", "contractor").get(pk=project_id)
    except Project.DoesNotExist:
        return Response(
            {"error": "not_found", "detail": "Project not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    try:
        if request.query_params.get("start"):
            start = _parse_date_param(request.query_params.get("start"), "start")
        else:
            start, _ = week_bounds()
        if request.query_params.get("end"):
            end = _parse_date_param(request.query_params.get("end"), "end")
        else:
            _, end = week_bounds(start)
        payload = build_weekly_report(project, start, end)
    except ReportValidationError as exc:
        return _error(exc)
    except ValueError as exc:
        return Response(
            {"error": "validation_error", "detail": str(exc)},
            status=status.HTTP_400_BAD_REQUEST,
        )
    return export_weekly_excel(payload)


@api_view(["GET"])
def reporting_templates(request):
    from apps.reporting.models import ReportField, ReportTemplate

    templates = ReportTemplate.objects.filter(is_active=True).prefetch_related("fields")
    rows = [
        {
            "id": t.id,
            "code": t.code,
            "name": t.name,
            "description": t.description,
            "version": t.version,
            "reporting_frequency": t.reporting_frequency,
            "applicable_categories": t.applicable_categories,
            "fields": [
                {
                    "field_key": f.field_key,
                    "label": f.label,
                    "data_type": f.data_type,
                    "required": f.required,
                    "unit": f.unit,
                    "display_order": f.display_order,
                }
                for f in t.fields.all()
            ],
        }
        for t in templates
    ]
    return Response({"results": rows})
