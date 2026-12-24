"""Project-level and portfolio-level dashboard endpoints."""
from datetime import timedelta

from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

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
    for report in project.daily_reports.select_related("submitted_by", "contractor").order_by(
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
    ]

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
        "manpower": services._manpower_for_projects([project]),
    }


@api_view(["GET"])
def headquarters_dashboard(request):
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
    divisions = OrganisationUnit.objects.filter(
        unit_type="division", is_active=True
    ).order_by("order", "name")
    projects = list(Project.objects.select_related("division").all())
    bundle = services.build_project_bundle(projects)
    rows = services._division_rows(projects, bundle, list(divisions))
    hq_unit = OrganisationUnit.objects.filter(unit_type="headquarters", is_active=True).first()
    hq_projects = [p for p in projects if hq_unit and p.division_id == hq_unit.id]
    hq_row = None
    if hq_unit is not None:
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
    return Response({"divisions": payload})


@api_view(["GET"])
def division_detail(request, pk):
    division = _get_division(pk)
    projects = list(Project.objects.filter(division=division).select_related("division"))
    bundle = services.build_project_bundle(projects)
    row = services._division_rows(projects, bundle, [division])[0]
    return Response({**row, "description": division.description, "unit_type": "division"})


@api_view(["GET"])
def division_dashboard(request, pk):
    division = _get_division(pk)
    params = {
        "category": request.query_params.get("category") or None,
        "status": request.query_params.get("status") or None,
    }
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
    from apps.accounts.roles import scope_of

    projects = Project.objects.select_related("division").exclude(status="cancelled")
    scope = scope_of(request)
    if scope is not None:
        projects = projects.filter(division_id=scope)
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
    from apps.accounts.roles import scope_of

    projects = Project.objects.select_related("division")
    scope = scope_of(request)
    if scope is not None:
        projects = projects.filter(division_id=scope)
    division = request.query_params.get("division")
    if division:
        projects = projects.filter(division_id=division)
    days = int(request.query_params.get("days") or 14)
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
    qs = AuditEntry.objects.select_related("project").order_by("-created_at")
    project = request.query_params.get("project")
    if project:
        qs = qs.filter(project_id=project)
    entity_type = request.query_params.get("entity_type")
    if entity_type:
        qs = qs.filter(entity_type=entity_type)
    from apps.accounts.roles import scope_of

    scope = scope_of(request)
    if scope is not None:
        qs = qs.filter(project__division_id=scope)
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


@api_view(["GET"])
def user_directory(request):
    """Demonstration user directory used by the Users and Roles screen."""
    from django.contrib.auth import get_user_model

    from apps.accounts.roles import ROLE_LABELS
    from apps.organisation.models import EmployeeProfile
    from apps.organisation.serializers import EmployeeProfileSerializer

    profiles = list(
        EmployeeProfile.objects.select_related("designation", "unit", "user").filter(
            is_active=True
        )
    )
    rows = EmployeeProfileSerializer(profiles, many=True).data
    usernames = {
        user.id: user.username
        for user in get_user_model().objects.filter(is_active=True)
    }
    for row, profile in zip(rows, profiles):
        row["role_label"] = ROLE_LABELS.get(row["role"], row["role"])
        row["username"] = usernames.get(profile.user_id) if profile.user_id else None
    return Response(
        {
            "results": rows,
            "roles": [{"value": v, "label": l} for v, l in ROLE_LABELS.items()],
            "demo_password_hint": "demo123",
        }
    )
