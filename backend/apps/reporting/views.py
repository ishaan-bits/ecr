from datetime import datetime, timedelta

from django.db import transaction
from django.db.models import Count
from rest_framework.exceptions import ValidationError
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.accounts import access
from apps.accounts.permissions import (
    DPR_CREATE,
    DPR_EDIT_OWN_DRAFT,
    DPR_RETURN,
    DPR_SUBMIT,
    DPR_VERIFY,
    DPR_VIEW,
    WEEKLY_EXPORT,
    WEEKLY_VIEW,
)
from apps.core.progress import week_bounds
from apps.projects.audit import log_audit
from apps.projects.models import Project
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


def _not_found():
    return Response(
        {"error": "not_found", "detail": "Report not found."},
        status=status.HTTP_404_NOT_FOUND,
    )


def _visible_project_ids(request, code=DPR_VIEW):
    profile = access.profile_of(request.user)
    return access.visible_project_ids(profile, code)


def _project_visible(request, project, code=DPR_VIEW) -> bool:
    """Out-of-jurisdiction projects are reported as 404, never 403."""
    ids = _visible_project_ids(request, code)
    return ids is None or project.id in ids


def _parse_date_param(raw, field: str):
    if not raw:
        return None
    try:
        return datetime.strptime(raw, "%Y-%m-%d").date()
    except (ValueError, TypeError):
        raise ValidationError(f"{field} must be in YYYY-MM-DD format.")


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
    if report_status == "verified":
        qs = qs.filter(status__in=("reviewed", "approved"))
    elif report_status:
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
    profile = access.profile_of(request.user)
    qs = access.filter_reports(qs, profile).annotate(entry_count=Count('entries'))
    if request.query_params.get('mine') == '1':
        qs = qs.filter(submitted_by=request.user)
    if request.query_params.get('queue') == 'drafts':
        qs = qs.filter(submitted_by=request.user, status__in=EDITABLE_REPORT_STATUSES)
    if request.query_params.get('queue') == 'review':
        qs = access.filter_reports(
            qs.exclude(submitted_by=request.user).filter(status="submitted"),
            profile,
            DPR_VERIFY,
        )
    may_edit = access.can_any(profile, DPR_EDIT_OWN_DRAFT)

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
                'entry_count': report.entry_count,
                'reviewer_remark': report.reviewer_remark,
                'constraints': report.constraints,
                "submitted_by": report.submitted_by.username if report.submitted_by_id else None,
                "updated_at": report.updated_at.isoformat(),
                'is_editable': report.is_editable and may_edit and report.submitted_by_id == request.user.pk,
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
    except (Project.DoesNotExist, ValueError):
        return Response(
            {"error": "not_found", "detail": "Project not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    existing = access.filter_reports(DailyProgressReport.objects.filter(
        project=project, reporting_date=reporting_date), access.profile_of(request.user)).first()
    if existing:
        return Response(report_payload(existing))
    if not _project_visible(request, project, DPR_VIEW):
        return Response(
            {"error": "not_found", "detail": "Project not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    access.require(request, DPR_CREATE, project=project)
    return Response(blank_report_payload(project, reporting_date))


def _validate_entry(request, project):
    if 'contractor' in request.data and request.data['contractor'] != project.contractor_id:
        raise ValidationError('The contractor must match the selected project.')
    entries = request.data.get('entries', [])
    if not isinstance(entries, list):
        raise ValidationError('Entries must be a list.')
    if any(isinstance(e, dict) and e.get('manpower') not in (None, '') for e in entries):
        access.require(request, 'manpower.record', project=project)


@transaction.atomic
def _create_daily_report(request):
    project_id = request.data.get("project")
    try:
        project = Project.objects.get(pk=project_id)
    except (Project.DoesNotExist, TypeError, ValueError):
        return Response(
            {"error": "validation_error", "detail": "A valid project is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not _project_visible(request, project, DPR_VIEW):
        # Out of jurisdiction: indistinguishable from a missing project.
        return Response(
            {"error": "not_found", "detail": "Project not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    access.require(request, DPR_CREATE, project=project)
    _validate_entry(request, project)
    if request.data.get('status', 'draft') != 'draft':
        raise ValidationError('Create a draft before submitting.')
    try:
        reporting_date = _parse_date_param(request.data.get("reporting_date"), "reporting_date")
        if reporting_date is None:
            raise ReportValidationError("reporting_date is required.")
        report = save_report(
            project=project,
            reporting_date=reporting_date,
            entries=request.data.get("entries") or [],
            status='draft',
            railway_site_supervisor=request.data.get("railway_site_supervisor", ""),
            agency_site_supervisor=request.data.get("agency_site_supervisor", ""),
            general_remarks=request.data.get("general_remarks", ""),
            constraints=request.data.get("constraints", ""),
            contractor_id=request.data.get("contractor"),
            submitted_by=request.user,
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


def _get_report(request, pk):
    try:
        return access.filter_reports(DailyProgressReport.objects.all(), access.profile_of(request.user)).select_related(
            "project", "project__division", "contractor", "submitted_by"
        ).get(pk=pk)
    except DailyProgressReport.DoesNotExist:
        return None


@api_view(["GET", "PATCH", "PUT"])
@transaction.atomic
def daily_report_detail(request, pk):
    report = _get_report(request, pk)
    if report is None:
        return _not_found()
    if request.method == "GET":
        return Response(report_payload(report))

    if report.status not in EDITABLE_REPORT_STATUSES:
        return Response(
            {
                "error": "not_editable",
                "detail": f"Reports in status '{report.get_status_display()}' cannot be edited.",
            },
            status=status.HTTP_400_BAD_REQUEST,
        )
    profile = access.profile_of(request.user)
    owns = report.submitted_by_id == request.user.id
    if not owns or not access.can(profile, DPR_EDIT_OWN_DRAFT, project=report.project, owner_user_id=report.submitted_by_id):
        return Response(
            {
                "error": "permission_denied",
                "detail": "Only the creator can edit this draft.",
            },
            status=status.HTTP_403_FORBIDDEN,
        )
    _validate_entry(request, report.project)
    if request.data.get('status', report.status) != report.status:
        raise ValidationError('Use a report transition to change status.')
    if request.data.get('reporting_date', str(report.reporting_date)) != str(report.reporting_date):
        raise ValidationError('The reporting date cannot be changed.')
    if 'entries' in request.data:
        try:
            reporting_date = _parse_date_param(
                request.data.get("reporting_date"), "reporting_date"
            )
            report = save_report(
                project=report.project,
                reporting_date=reporting_date or report.reporting_date,
                entries=request.data.get("entries", []),
                status=report.status,
                railway_site_supervisor=request.data.get(
                    "railway_site_supervisor", report.railway_site_supervisor
                ),
                agency_site_supervisor=request.data.get(
                    "agency_site_supervisor", report.agency_site_supervisor
                ),
                general_remarks=request.data.get("general_remarks", report.general_remarks),
                constraints=request.data.get("constraints", report.constraints),
                contractor_id=request.data.get("contractor", report.contractor_id),
                submitted_by=request.user,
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
@transaction.atomic
def daily_report_transition(request, pk, target):
    """Status transitions for the three-tier workflow.

    Draft/returned -> submit (SSE) -> pending review ->
    review (Deputy CSTE verifies, final) or return for correction.

    Verification is final: the historical approve/reopen endpoints remain
    for compatibility but can no longer move a report.
    """
    report = _get_report(request, pk)
    if report is None:
        return _not_found()

    allowed = {
        "submit": ({"draft", "returned"}, "submitted", DPR_SUBMIT),
        "review": ({"submitted"}, "reviewed", DPR_VERIFY),
        "return": ({"submitted"}, "returned", DPR_RETURN),
    }
    if target not in allowed:
        if target in ("approve", "reopen"):
            return Response(
                {
                    "error": "invalid_transition",
                    "detail": "This workflow has no approval stage; verified reports are final.",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(
            {"error": "invalid_transition", "detail": "Unknown status transition."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    from_states, to_state, code = allowed[target]
    if report.status not in from_states:
        return Response(
            {
                "error": "invalid_transition",
                "detail": f"Cannot {target} a report in status '{report.get_status_display()}'.",
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    profile = access.profile_of(request.user)
    if not access.can(profile, code, project=report.project, owner_user_id=report.submitted_by_id):
        return Response(
            {"error": "permission_denied", "detail": "You are not allowed to perform this action."},
            status=status.HTTP_403_FORBIDDEN,
        )

    is_own = report.submitted_by_id == request.user.id
    if target == "submit":
        if not is_own:
            return Response(
                {"error": "permission_denied", "detail": "Only the creator can submit this report."},
                status=status.HTTP_403_FORBIDDEN,
            )
        entered = report.entries.exclude(quantity_completed__isnull=True).count()
        if entered == 0:
            return Response(
                {
                    "error": "empty_report",
                    "detail": "Enter at least one activity quantity before submitting.",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        report.submitted_by = request.user
        report.submitted_at = timezone.now()
    elif is_own and target in ("review", "return"):
        # No self-verification or self-return.
        return Response(
            {
                "error": "permission_denied",
                "detail": "You cannot review or return your own submission.",
            },
            status=status.HTTP_403_FORBIDDEN,
        )

    if target == "return":
        remark = request.data.get('remark')
        if not isinstance(remark, str) or not remark.strip() or len(remark) > 400:
            raise ValidationError('Provide a correction remark (1–400 characters).')
        report.reviewer_remark = remark.strip()
    report.status = to_state
    report.save()

    action_labels = {
        "submit": "submitted",
        "review": "verified",
        "return": "returned for correction",
    }
    log_audit(
        request,
        project=report.project,
        entity_type="daily_report",
        entity_id=report.id,
        action=target,
        summary=f"Daily progress for {report.project.project_code} on {report.reporting_date} {action_labels[target]}"
                + (f': {report.reviewer_remark}' if target == 'return' else ''),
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
    except (Project.DoesNotExist, ValueError):
        return Response(
            {"error": "not_found", "detail": "Project not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    if not _project_visible(request, project, WEEKLY_VIEW):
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
    except (Project.DoesNotExist, ValueError):
        return Response(
            {"error": "not_found", "detail": "Project not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    if not _project_visible(request, project, WEEKLY_VIEW):
        return Response(
            {"error": "not_found", "detail": "Project not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    access.require(request, WEEKLY_EXPORT, project=project)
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
    access.require_any(request, DPR_VIEW)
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
