"""Dashboard aggregation services.

All dashboard numbers are derived from database records. No value is
hard-coded in the frontend.
"""
from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Iterable, Optional

from django.db.models import Count, Max, Q, Sum
from django.utils import timezone

from apps.core.progress import (
    CONTRIBUTING_STATUSES,
    activity_stats_batch,
    indicative_progress_from_stats,
    project_indicative_progress_batch,
    project_is_overdue,
)
from apps.projects.models import Project, ProjectActivity, PROJECT_STATUSES
from apps.reporting.models import DailyProgressReport

STATUS_LABELS = dict(PROJECT_STATUSES)


def _scope_projects(divisions=None, category=None, status=None, search=None, date_from=None, date_to=None):
    qs = Project.objects.all()
    if divisions:
        qs = qs.filter(division_id__in=divisions)
    if category:
        qs = qs.filter(category=category)
    if status:
        qs = qs.filter(status=status)
    if search:
        qs = qs.filter(Q(project_code__icontains=search) | Q(project_name__icontains=search))
    if date_from:
        qs = qs.filter(start_date__gte=date_from) if date_from else qs
    if date_to:
        qs = qs.filter(start_date__lte=date_to)
    return qs


def build_project_bundle(projects: Iterable[Project]) -> dict:
    """Compute shared derived values for a set of projects with few queries."""
    projects = list(projects)
    ids = [p.id for p in projects]
    bundle = {
        "progress_map": {},
        "overdue_map": {},
        "activity_count_map": {},
        "total_activity_count_map": {},
        "latest_report_map": {},
    }
    if not ids:
        return bundle

    bundle["progress_map"] = project_indicative_progress_batch(projects)
    bundle["overdue_map"] = {p.id: project_is_overdue(p) for p in projects}

    activities = ProjectActivity.objects.filter(project_id__in=ids)
    for activity in activities:
        bundle["total_activity_count_map"][activity.project_id] = (
            bundle["total_activity_count_map"].get(activity.project_id, 0) + 1
        )
        if activity.is_active:
            bundle["activity_count_map"][activity.project_id] = (
                bundle["activity_count_map"].get(activity.project_id, 0) + 1
            )

    report_rows = (
        DailyProgressReport.objects.filter(project_id__in=ids, status__in=CONTRIBUTING_STATUSES)
        .values("project_id")
        .annotate(latest=Max("reporting_date"))
    )
    for row in report_rows:
        bundle["latest_report_map"][row["project_id"]] = row["latest"]
    for p in projects:
        bundle["latest_report_map"].setdefault(p.id, None)
        bundle["activity_count_map"].setdefault(p.id, 0)
        bundle["total_activity_count_map"].setdefault(p.id, 0)
    return bundle


def _metrics(projects: list, bundle: dict, reports_pending: dict) -> dict:
    total = len(projects)
    active = sum(1 for p in projects if p.status == "in_progress")
    completed = sum(1 for p in projects if p.status == "completed")
    planned = sum(1 for p in projects if p.status == "planned")
    on_hold = sum(1 for p in projects if p.status == "on_hold")
    delayed = sum(1 for p in projects if bundle["overdue_map"].get(p.id))
    return {
        "total_projects": total,
        "active_projects": active,
        "completed_projects": completed,
        "planned_projects": planned,
        "on_hold_projects": on_hold,
        "delayed_projects": delayed,
        "reports_expected": reports_pending["expected"],
        "reports_submitted": reports_pending["submitted"],
        "reports_pending": reports_pending["pending"],
    }


def _report_expectation(projects: list, scope_divisions: Optional[list], as_of: Optional[date] = None) -> dict:
    """Reports expected for the previous day.

    Expectation rule (documented demonstration rule): every project that is
    currently in progress is expected to file a daily progress report for the
    previous calendar day. Projects without a submitted or reviewed report for
    that date are counted as pending.
    """
    today = as_of or timezone.localdate()
    expected_date = today - timedelta(days=1)
    active_ids = [p.id for p in projects if p.status == "in_progress"]
    if not active_ids:
        return {"expected": 0, "submitted": 0, "pending": 0, "date": expected_date.isoformat()}
    filed = set(
        DailyProgressReport.objects.filter(
            project_id__in=active_ids,
            reporting_date=expected_date,
            status__in=CONTRIBUTING_STATUSES,
        ).values_list("project_id", flat=True)
    )
    expected = len(active_ids)
    submitted = len(filed)
    return {
        "expected": expected,
        "submitted": submitted,
        "pending": max(expected - submitted, 0),
        "date": expected_date.isoformat(),
    }


def _division_rows(projects: list, bundle: dict, divisions: list) -> list:
    rows = []
    for division in divisions:
        scoped = [p for p in projects if p.division_id == division.id]
        progress_values = [
            bundle["progress_map"].get(p.id)
            for p in scoped
            if bundle["progress_map"].get(p.id) is not None
        ]
        indicative = None
        if progress_values:
            indicative = float(
                (sum(progress_values) / Decimal(len(progress_values))).quantize(Decimal("0.1"))
            )
        latest_dates = [
            bundle["latest_report_map"].get(p.id)
            for p in scoped
            if bundle["latest_report_map"].get(p.id) is not None
        ]
        rows.append(
            {
                "id": division.id,
                "name": division.name,
                "code": division.code,
                "total_projects": len(scoped),
                "active_projects": sum(1 for p in scoped if p.status == "in_progress"),
                "completed_projects": sum(1 for p in scoped if p.status == "completed"),
                "delayed_projects": sum(1 for p in scoped if bundle["overdue_map"].get(p.id)),
                "indicative_progress": indicative,
                "latest_report_date": max(latest_dates).isoformat() if latest_dates else None,
            }
        )
    return rows


def _status_distribution(projects: list) -> list:
    counts: dict = {}
    for project in projects:
        counts[project.status] = counts.get(project.status, 0) + 1
    return [
        {"status": key, "label": STATUS_LABELS.get(key, key), "count": counts.get(key, 0)}
        for key, _ in PROJECT_STATUSES
        if counts.get(key, 0) > 0 or key in ("in_progress", "planned", "completed")
    ]


def _attention_rows(projects: list, bundle: dict, limit: int = 8) -> list:
    rows = []
    today = timezone.localdate()
    for project in projects:
        reason = None
        if bundle["overdue_map"].get(project.id):
            reason = "Target date passed"
        elif project.status == "on_hold":
            reason = "Work on hold"
        elif project.status == "in_progress" and project.target_date and (
            project.target_date - today
        ).days <= 30 and (project.target_date - today).days >= 0:
            reason = "Completion due within 30 days"
        if not reason:
            continue
        rows.append(
            {
                "id": project.id,
                "project_code": project.project_code,
                "project_name": project.project_name,
                "division": project.division.name,
                "division_code": project.division.code,
                "status": project.status,
                "status_label": STATUS_LABELS.get(project.status, project.status),
                "target_date": project.target_date.isoformat() if project.target_date else None,
                "indicative_progress": _float(bundle["progress_map"].get(project.id)),
                "reason": reason,
                "priority": project.priority,
            }
        )
    order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    rows.sort(key=lambda r: (0 if "passed" in r["reason"] else 1, order.get(r["priority"], 9)))
    return rows[:limit]


def _upcoming_deadlines(projects: list, bundle: dict, days: int = 45, limit: int = 8) -> list:
    today = timezone.localdate()
    horizon = today + timedelta(days=days)
    rows = []
    for project in projects:
        if project.target_date is None or project.status in ("completed", "cancelled"):
            continue
        if today <= project.target_date <= horizon:
            rows.append(
                {
                    "id": project.id,
                    "project_code": project.project_code,
                    "project_name": project.project_name,
                    "division_code": project.division.code,
                    "target_date": project.target_date.isoformat(),
                    "days_remaining": (project.target_date - today).days,
                    "indicative_progress": _float(bundle["progress_map"].get(project.id)),
                }
            )
    rows.sort(key=lambda r: r["days_remaining"])
    return rows[:limit]


def _recent_reports(scope_divisions: Optional[list], limit: int = 8) -> list:
    qs = DailyProgressReport.objects.select_related(
        "project", "project__division", "submitted_by", "contractor"
    ).order_by("-reporting_date", "-updated_at")
    if scope_divisions:
        qs = qs.filter(project__division_id__in=scope_divisions)
    rows = []
    for report in qs[:limit]:
        rows.append(
            {
                "id": report.id,
                "project_id": report.project_id,
                "project_code": report.project.project_code,
                "project_name": report.project.project_name,
                "division": report.project.division.name,
                "division_code": report.project.division.code,
                "reporting_date": report.reporting_date.isoformat(),
                "status": report.status,
                "status_label": report.get_status_display(),
                "updated_at": report.updated_at.isoformat(),
                "entry_count": report.entries.count(),
            }
        )
    return rows


def _float(value) -> Optional[float]:
    return float(value) if value is not None else None


def headquarters_dashboard(params: dict) -> dict:
    divisions = list(_scope_divisions())
    division_ids = params.get("division_ids") or None
    projects = list(
        _scope_projects(
            divisions=division_ids,
            category=params.get("category"),
            status=params.get("status"),
            search=params.get("search"),
        ).select_related("division", "contractor", "responsible_officer")
    )
    bundle = build_project_bundle(projects)
    expectation = _report_expectation(projects, division_ids)

    return {
        "generated_at": timezone.now().isoformat(),
        "metrics": _metrics(projects, bundle, expectation),
        "report_expectation": expectation,
        "divisions": _division_rows(projects, bundle, divisions if not division_ids else [d for d in divisions if d.id in set(division_ids)]),
        "status_distribution": _status_distribution(projects),
        "attention": _attention_rows(projects, bundle),
        "upcoming_deadlines": _upcoming_deadlines(projects, bundle),
        "recent_reports": _recent_reports(division_ids),
        "filters": {
            "division": division_ids,
            "category": params.get("category"),
            "status": params.get("status"),
        },
    }


def _scope_divisions():
    from apps.organisation.models import OrganisationUnit

    return list(
        OrganisationUnit.objects.filter(unit_type="division", is_active=True).order_by("order", "name")
    )


def division_dashboard(division, params: dict) -> dict:
    projects = list(
        _scope_projects(
            divisions=[division.id],
            category=params.get("category"),
            status=params.get("status"),
        ).select_related("division", "contractor", "responsible_officer")
    )
    bundle = build_project_bundle(projects)
    expectation = _report_expectation(projects, [division.id])

    delayed_activities = _delayed_activities(projects, limit=10)
    today = timezone.localdate()
    upcoming = _upcoming_deadlines(projects, bundle, days=60, limit=10)

    return {
        "generated_at": timezone.now().isoformat(),
        "division": {
            "id": division.id,
            "name": division.name,
            "code": division.code,
            "description": division.description,
        },
        "metrics": _metrics(projects, bundle, expectation),
        "report_expectation": expectation,
        "status_distribution": _status_distribution(projects),
        "indicative_progress": _float(indicative_progress_from_stats(_activity_stats_for_projects(projects))),
        "projects": [
            _project_row(p, bundle) for p in sorted(projects, key=lambda x: x.project_code)
        ],
        "recent_reports": _recent_reports([division.id], limit=8),
        "upcoming_deadlines": upcoming,
        "delayed_activities": delayed_activities,
        "manpower_summary": _manpower_for_projects(projects),
        "filters": {"category": params.get("category"), "status": params.get("status")},
    }


def _project_row(project: Project, bundle: dict) -> dict:
    return {
        "id": project.id,
        "project_code": project.project_code,
        "project_name": project.project_name,
        "category": project.category,
        "category_label": project.get_category_display(),
        "status": project.status,
        "status_label": project.get_status_display(),
        "priority": project.priority,
        "target_date": project.target_date.isoformat() if project.target_date else None,
        "start_date": project.start_date.isoformat() if project.start_date else None,
        "indicative_progress": _float(bundle["progress_map"].get(project.id)),
        "is_overdue": bundle["overdue_map"].get(project.id, False),
        "active_activity_count": bundle["activity_count_map"].get(project.id, 0),
        "total_activity_count": bundle["total_activity_count_map"].get(project.id, 0),
        "latest_report_date": _iso(bundle["latest_report_map"].get(project.id)),
        "contractor_name": project.contractor.agency_name if project.contractor_id else None,
        "section_name": project.section_name,
    }


def _iso(value: Optional[date]):
    return value.isoformat() if value else None


def _activity_stats_for_projects(projects: list) -> dict:
    if not projects:
        return {}
    activities = ProjectActivity.objects.filter(
        project_id__in=[p.id for p in projects], is_active=True
    ).select_related("unit", "project")
    return activity_stats_batch(activities)


def _delayed_activities(projects: list, limit: int = 10) -> list:
    if not projects:
        return []
    activities = ProjectActivity.objects.filter(
        project_id__in=[p.id for p in projects], is_active=True
    ).select_related("unit", "project")
    stats = activity_stats_batch(activities)
    rows = []
    for activity in activities:
        stats_row = stats.get(activity.id)
        if not stats_row or not stats_row["overdue"]:
            continue
        rows.append(
            {
                "activity_id": activity.id,
                "activity_code": activity.activity_code,
                "activity_name": activity.activity_name,
                "project_id": activity.project_id,
                "project_code": activity.project.project_code,
                "unit": activity.unit.symbol or activity.unit.code,
                "target_date": _iso(stats_row["target_date"]),
                "remaining_quantity": float(stats_row["remaining_quantity"]),
                "completion_percent": _float(stats_row["completion_percent"]),
            }
        )
    rows.sort(key=lambda r: r["target_date"] or "9999-12-31")
    return rows[:limit]


def _manpower_for_projects(projects: list) -> dict:
    """Summarise reported manpower.

    Activity-level manpower is reported per entry. The same workers may appear
    on multiple activities, so the totals are labelled as activity-level
    deployments and are not presented as unique worker counts.
    """
    from apps.reporting.models import DailyProgressEntry

    if not projects:
        return {"entries": [], "total_activity_deployments": 0, "days_covered": 0}
    rows = (
        DailyProgressEntry.objects.filter(
            report__project_id__in=[p.id for p in projects],
            report__status__in=CONTRIBUTING_STATUSES,
            manpower__isnull=False,
        )
        .values("report__reporting_date")
        .annotate(total=Sum("manpower"))
        .order_by("-report__reporting_date")[:10]
    )
    entries = [
        {"date": row["report__reporting_date"].isoformat(), "manpower": row["total"]}
        for row in rows
    ]
    total = sum(e["manpower"] for e in entries)
    return {
        "entries": entries,
        "total_activity_deployments": total,
        "days_covered": len(entries),
        "note": "Activity-level deployments reported in daily progress entries; "
        "the same workers may be counted on more than one activity.",
    }
