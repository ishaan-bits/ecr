"""Project-level and portfolio-level dashboard endpoints."""
from datetime import timedelta

from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.exceptions import NotFound
from rest_framework.response import Response

from apps.accounts import access
from apps.accounts.permissions import (
    DASHBOARD_VIEW_DIVISION,
    DASHBOARD_VIEW_ZONE,
    PROJECTS_VIEW,
    AUDIT_VIEW, DPR_VIEW, MANPOWER_VIEW, ACTIVITIES_VIEW,
)
from apps.core.progress import (
    CONTRIBUTING_STATUSES,
    activity_stats_batch,
    dates_between,
    week_bounds,
)
from apps.organisation.models import OrganisationUnit
from apps.projects import services
from apps.projects.models import Project, ProjectActivity, AuditEntry
from apps.projects.serializers import ProjectSerializer, ProjectActivitySerializer
from apps.reporting.models import DailyProgressReport


def project_dashboard(project, request):
    access.require(request, ACTIVITIES_VIEW, project=project)
    activities = list(project.activities.select_related("unit", "project").all())
    stats_map = activity_stats_batch(activities)
    indicative = None
    measurable = [
        s["completion_percent"]
        for s in stats_map.values()
        if s["measurable"] and s["completion_percent"] is not None
    ]
    if measurable:
        from decimal import Decimal

        from apps.core.progress import ONE_HUNDRED

        capped = [min(p, ONE_HUNDRED) for p in measurable]
        indicative = float(
            (sum(capped) / Decimal(len(capped))).quantize(Decimal("0.1"))
        )

    today = timezone.localdate()
    recent_reports = []
    profile = access.profile_of(request.user)
    for report in access.filter_reports(project.daily_reports.all(), profile).select_related("submitted_by", "contractor").prefetch_related('entries').order_by(
        "-reporting_date"
    )[:8]:
        recent_reports.append(
            {
                "id": report.id,
                "reporting_date": report.reporting_date.isoformat(),
                "status": report.status,
                "status_label": report.get_status_display(),
                "entry_count": report.entries.count(),
                "updated_at": report.updated_at.isoformat(),
                "submitted_by": report.submitted_by.username if report.submitted_by_id else None,
            }
        )

    upcoming = [
        {
            "activity_id": a.id,
            "activity_code": a.activity_code,
            "activity_name": a.activity_name,
            "target_date": a.target_date.isoformat() if a.target_date else None,
            "days_remaining": (a.target_date - today).days if a.target_date else None,
            "completion_percent": float(stats_map[a.id]["completion_percent"])
            if stats_map.get(a.id) and stats_map[a.id]["completion_percent"] is not None
            else None,
        }
        for a in activities
        if a.target_date and a.is_active and a.target_date >= today and a.status != "completed"
    ]
    upcoming.sort(key=lambda r: r["days_remaining"] if r["days_remaining"] is not None else 9999)

    delayed = [
        {
            "activity_id": a.id,
            "activity_code": a.activity_code,
            "activity_name": a.activity_name,
            "target_date": stats_map[a.id]["target_date"].isoformat()
            if stats_map[a.id]["target_date"]
            else None,
            "remaining_quantity": float(stats_map[a.id]["remaining_quantity"]),
            "completion_percent": float(stats_map[a.id]["completion_percent"])
            if stats_map[a.id]["completion_percent"] is not None
            else None,
            "unit": a.unit.symbol or a.unit.code,
        }
        for a in activities
        if stats_map.get(a.id) and stats_map[a.id]["overdue"]
    ]

    history = [
        {
            "id": entry.id,
            "entity_type": entry.entity_type,
            "entity_id": entry.entity_id,
            "action": entry.action,
            "summary": entry.summary,
            "actor": entry.actor,
            "created_at": entry.created_at.isoformat(),
        }
        for entry in project.audit_entries.order_by("-created_at")[:20]
    ] if access.can(profile, AUDIT_VIEW, project=project) else []

    return {
        "project": ProjectSerializer(project, context={"request": request}).data,
        "indicative_progress": indicative,
        "activities": ProjectActivitySerializer(
            activities, many=True, context={"activity_stats_map": stats_map, "request": request}
        ).data,
        "recent_reports": recent_reports,
        "upcoming_activities": upcoming[:8],
        "delayed_activities": delayed[:8],
        "history": history,
        "manpower": services._manpower_for_projects([project] if access.can(profile, MANPOWER_VIEW, project=project) else []),
    }


def _scoped_projects(request, code=PROJECTS_VIEW):
    """All non-cancelled projects the caller may see for ``code``."""
    qs = Project.objects.select_related("division", "contractor").exclude(status="cancelled")
    ids = access.visible_project_ids(access.profile_of(request.user), code)
    if ids is None:
        return qs
    if not ids:
        return qs.none()
    return qs.filter(id__in=ids)


@api_view(["GET"])
def headquarters_dashboard(request):
    # Zone-wide oversight: division-scoped staff never reach this payload.
    access.require(request, DASHBOARD_VIEW_ZONE)
    access.require(request, PROJECTS_VIEW)
    access.require(request, DPR_VIEW)
    params = {
        "division_ids": _split_ids(request.query_params.get("division")),
        "category": request.query_params.get("category") or None,
        "status": request.query_params.get("status") or None,
        "search": request.query_params.get("search") or None,
    }
    return Response(services.headquarters_dashboard(params))


def _split_ids(raw):
    if not raw:
        return None
    values = []
    for part in str(raw).split(","):
        part = part.strip()
        if part.isdigit():
            values.append(int(part))
    return values or None


@api_view(["GET"])
def division_list(request):
    profile = access.profile_of(request.user)
    ids = access.visible_project_ids(profile, PROJECTS_VIEW)
    projects = list(_scoped_projects(request))
    div_ids = access.visible_division_ids(profile, PROJECTS_VIEW)
    if div_ids is None:
        divisions = list(
            OrganisationUnit.objects.filter(unit_type="division", is_active=True).order_by(
                "order", "name"
            )
        )
    else:
        divisions = list(
            OrganisationUnit.objects.filter(
                unit_type="division", is_active=True, id__in=div_ids
            ).order_by("order", "name")
        )
    bundle = services.build_project_bundle(projects)
    rows = services._division_rows(projects, bundle, divisions)
    hq_unit = OrganisationUnit.objects.filter(unit_type="headquarters", is_active=True).first()
    hq_projects = [p for p in projects if hq_unit and p.division_id == hq_unit.id]
    hq_row = None
    if hq_unit is not None and (ids is None or hq_projects):
        progress_values = [
            bundle["progress_map"].get(p.id)
            for p in hq_projects
            if bundle["progress_map"].get(p.id) is not None
        ]
        hq_row = {
            "id": hq_unit.id,
            "name": hq_unit.name,
            "code": hq_unit.code,
            "unit_type": "headquarters",
            "total_projects": len(hq_projects),
            "active_projects": sum(1 for p in hq_projects if p.status == "in_progress"),
            "completed_projects": sum(1 for p in hq_projects if p.status == "completed"),
            "delayed_projects": sum(
                1 for p in hq_projects if bundle["overdue_map"].get(p.id)
            ),
            "indicative_progress": services._float(
                sum(progress_values) / len(progress_values) if progress_values else None
            ),
            "latest_report_date": None,
        }
    payload = []
    for row in rows:
        payload.append({**row, "unit_type": "division"})
    if hq_row:
        payload.append(hq_row)
    # Real divisions only (the HQ card is NOT a sixth division).
    return Response({"divisions": payload, "division_count": len(rows)})


@api_view(["GET"])
def division_detail(request, pk):
    division = _get_division(pk)
    if not access.can_access_division(
        access.profile_of(request.user), division.id, PROJECTS_VIEW
    ):
        raise NotFound("Division not found.")
    projects = list(_scoped_projects(request).filter(division=division))
    bundle = services.build_project_bundle(projects)
    row = services._division_rows(projects, bundle, [division])[0]
    return Response({**row, "description": division.description, "unit_type": "division"})


@api_view(["GET"])
def division_dashboard(request, pk):
    division = _get_division(pk)
    if not access.can_access_division(
        access.profile_of(request.user), division.id, DASHBOARD_VIEW_DIVISION
    ):
        raise NotFound("Division not found.")
    params = {
        "category": request.query_params.get("category") or None,
        "status": request.query_params.get("status") or None,
    }
    for code in (PROJECTS_VIEW, DPR_VIEW, MANPOWER_VIEW, ACTIVITIES_VIEW):
        access.require(request, code, division_id=division.id)
    return Response(services.division_dashboard(division, params))


def _get_division(pk):
    try:
        return OrganisationUnit.objects.get(pk=pk, unit_type="division")
    except OrganisationUnit.DoesNotExist:
        from rest_framework.exceptions import NotFound

        raise NotFound("Division not found.")


@api_view(["GET"])
def deadlines(request):
    """Overdue and upcoming targets, derived purely from stored dates."""
    projects = _scoped_projects(request)
    division = request.query_params.get("division")
    if division:
        projects = projects.filter(division_id=division)
    category = request.query_params.get("category")
    if category:
        projects = projects.filter(category=category)
    delay_status = request.query_params.get("delay_status") or "all"
    projects = list(projects)
    bundle = services.build_project_bundle(projects)
    today = timezone.localdate()

    overdue_projects = []
    upcoming_projects = []
    missing_target = []
    for project in projects:
        if project.target_date is None:
            missing_target.append(
                {
                    "id": project.id,
                    "project_code": project.project_code,
                    "project_name": project.project_name,
                    "division_code": project.division.code,
                    "status": project.status,
                    "status_label": project.get_status_display(),
                    "type": "missing_target",
                }
            )
            continue
        row = {
            "id": project.id,
            "project_code": project.project_code,
            "project_name": project.project_name,
            "division": project.division.name,
            "division_code": project.division.code,
            "status": project.status,
            "status_label": project.get_status_display(),
            "target_date": project.target_date.isoformat(),
            "indicative_progress": services._float(bundle["progress_map"].get(project.id)),
        }
        if bundle["overdue_map"].get(project.id):
            overdue_projects.append({**row, "days_overdue": (today - project.target_date).days})
        elif project.target_date >= today and project.status not in ("completed", "cancelled"):
            upcoming_projects.append(
                {**row, "days_remaining": (project.target_date - today).days}
            )
    overdue_projects.sort(key=lambda r: -r["days_overdue"])
    upcoming_projects.sort(key=lambda r: r["days_remaining"])

    activities = ProjectActivity.objects.filter(
        project_id__in=[p.id for p in projects], is_active=True
    ).select_related("unit", "project")
    stats = activity_stats_batch(activities)
    overdue_activities = []
    for activity in activities:
        s = stats[activity.id]
        if not s["overdue"]:
            continue
        overdue_activities.append(
            {
                "activity_id": activity.id,
                "activity_code": activity.activity_code,
                "activity_name": activity.activity_name,
                "project_id": activity.project_id,
                "project_code": activity.project.project_code,
                "division_code": activity.project.division.code,
                "unit": activity.unit.symbol or activity.unit.code,
                "target_date": s["target_date"].isoformat() if s["target_date"] else None,
                "days_overdue": (today - s["target_date"]).days if s["target_date"] else None,
                "remaining_quantity": float(s["remaining_quantity"]),
                "completion_percent": services._float(s["completion_percent"]),
            }
        )
    overdue_activities.sort(key=lambda r: -(r["days_overdue"] or 0))

    if delay_status == "overdue":
        upcoming_projects = []
    elif delay_status == "upcoming":
        overdue_projects = []
        overdue_activities = []

    return Response(
        {
            "generated_at": timezone.now().isoformat(),
            "overdue_projects": overdue_projects,
            "upcoming_projects": upcoming_projects[:20],
            "missing_target_date": missing_target,
            "overdue_activities": overdue_activities[:30],
            "counts": {
                "overdue_projects": len(overdue_projects),
                "upcoming_projects": len(upcoming_projects),
                "missing_target_date": len(missing_target),
                "overdue_activities": len(overdue_activities),
            },
        }
    )


@api_view(["GET"])
def manpower(request):
    access.require_any(request, MANPOWER_VIEW)
    projects = _scoped_projects(request, MANPOWER_VIEW)
    division = request.query_params.get("division")
    if division:
        projects = projects.filter(division_id=division)
    try:
        days = int(request.query_params.get("days") or 14)
    except ValueError:
        days = 14
    days = max(1, min(days, 90))
    projects = list(projects)

    from django.db.models import Sum

    from apps.reporting.models import DailyProgressEntry

    since = timezone.localdate() - timedelta(days=days - 1)
    rows = (
        DailyProgressEntry.objects.filter(
            report__project_id__in=[p.id for p in projects],
            report__status__in=CONTRIBUTING_STATUSES,
            report__reporting_date__gte=since,
            manpower__isnull=False,
        )
        .values("report__project_id", "report__reporting_date")
        .annotate(total=Sum("manpower"))
        .order_by("-report__reporting_date")
    )
    project_names = {p.id: p for p in projects}
    by_project: dict = {}
    by_day: dict = {}
    for row in rows:
        project_id = row["report__project_id"]
        project = project_names.get(project_id)
        if project is None:
            continue
        entry = by_project.setdefault(
            project_id,
            {
                "project_id": project_id,
                "project_code": project.project_code,
                "project_name": project.project_name,
                "division_code": project.division.code,
                "days": 0,
                "total_activity_deployments": 0,
                "latest_date": None,
            },
        )
        entry["days"] += 1
        entry["total_activity_deployments"] += row["total"] or 0
        if entry["latest_date"] is None:
            entry["latest_date"] = row["report__reporting_date"].isoformat()
        day_key = row["report__reporting_date"].isoformat()
        by_day[day_key] = by_day.get(day_key, 0) + (row["total"] or 0)

    return Response(
        {
            "generated_at": timezone.now().isoformat(),
            "window_days": days,
            "projects": sorted(
                by_project.values(), key=lambda r: -r["total_activity_deployments"]
            ),
            "daily_totals": [
                {"date": key, "manpower": value}
                for key, value in sorted(by_day.items(), reverse=True)
            ],
            "note": "Figures are activity-level manpower deployments reported in daily "
            "progress entries. The same workers may be reported on more than one "
            "activity; these are not unique worker counts.",
        }
    )


@api_view(["GET"])
def activity_history(request):
    access.require_any(request, AUDIT_VIEW)
    qs = AuditEntry.objects.select_related("project").order_by("-created_at")
    project = request.query_params.get("project")
    if project:
        qs = qs.filter(project_id=project)
    entity_type = request.query_params.get("entity_type")
    if entity_type:
        qs = qs.filter(entity_type=entity_type)
    profile = access.profile_of(request.user)
    ids = access.visible_project_ids(profile, AUDIT_VIEW)
    if not access.can(profile, 'users.view'):
        qs = qs.exclude(project_id=None)
    if not access.can_any(profile, PROJECTS_VIEW):
        qs = qs.filter(project_id=None)
    if ids is not None:
        qs = qs.filter(project_id__in=ids)
    try:
        limit = int(request.query_params.get("limit") or 50)
    except ValueError:
        limit = 50
    limit = max(1, min(limit, 200))
    rows = [
        {
            "id": entry.id,
            "project_id": entry.project_id,
            "project_code": entry.project.project_code if entry.project_id else None,
            "entity_type": entry.entity_type,
            "entity_id": entry.entity_id,
            "action": entry.action,
            "summary": entry.summary,
            "actor": entry.actor,
            "created_at": entry.created_at.isoformat(),
        }
        for entry in qs[:limit]
    ]
    return Response({"results": rows, "count": len(rows)})


# ---------------------------------------------------------------------------
# Session dashboard helpers
# ---------------------------------------------------------------------------
@api_view(["GET"])
def dashboard_me(request):
    """Lightweight dashboard resolver payload for the signed-in session."""
    from apps.accounts.views import (
        _division_of,
        _unit_payload,
        _workspace_and_destination,
        resolve_active_assignment,
    )

    profile = access.profile_of(request.user)
    assignment = resolve_active_assignment(request, profile)
    workspace, destination = _workspace_and_destination(profile, assignment)
    division = _division_of(profile)
    permissions = sorted(access.effective_codes(assignment))
    return Response(
        {
            "workspace": workspace,
            "destination": destination,
            "division": _unit_payload(division),
            "assignment": None
            if assignment is None
            else {
                "id": assignment.id,
                "role": assignment.role.code,
                "role_name": assignment.role.name,
                "scope_type": assignment.scope_type,
                "unit": _unit_payload(assignment.unit),
                'project': {'id': assignment.project_id, 'project_code': assignment.project.project_code,
                            'project_name': assignment.project.project_name} if assignment.project_id else None,
            },
            "permissions": permissions,
        }
    )


@api_view(["GET"])
def pending_actions(request):
    """Counts of workflow items awaiting the signed-in user's action."""
    from apps.accounts.permissions import DPR_APPROVE, DPR_SUBMIT, DPR_VERIFY

    profile = access.profile_of(request.user)
    user = request.user

    def _count_for(code, qs):
        return access.filter_reports(qs, profile, code).count()

    base = access.filter_reports(DailyProgressReport.objects.all(), profile)
    own_drafts = access.filter_reports(base, profile, DPR_SUBMIT).filter(
        submitted_by=user, status__in=("draft", "returned")
    )
    to_submit = own_drafts.count()

    awaiting_verification = _count_for(
        DPR_VERIFY,
        base.filter(status="submitted").exclude(submitted_by=user),
    )
    awaiting_approval = _count_for(
        DPR_APPROVE,
        base.filter(status="reviewed").exclude(submitted_by=user),
    )
    projects = list(_scoped_projects(request))
    expectation = services._report_expectation(projects, None)
    todays_status = dict(base.filter(reporting_date=timezone.localdate()).values_list('project_id', 'status'))
    return Response(
        {
            'today': timezone.localdate(),
            'today_status': todays_status,
            'returned': own_drafts.filter(status='returned').count(),
            'expectation': expectation,
            "to_submit": to_submit,
            "awaiting_verification": awaiting_verification,
            "awaiting_approval": awaiting_approval,
            "total": to_submit + awaiting_verification + awaiting_approval,
        }
    )
