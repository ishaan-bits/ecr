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
    REPORTED_STATUSES,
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


def _metrics(projects: list, bundle: dict, reports_pending: dict, pending_verification: int = 0) -> dict:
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
        "pending_verification": pending_verification,
    }


def _pending_verification_count(projects: list) -> int:
    """Submitted reports awaiting Deputy CSTE verification (scope-limited)."""
    if not projects:
        return 0
    return DailyProgressReport.objects.filter(
        project_id__in=[p.pk for p in projects], status="submitted"
    ).count()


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
            status__in=REPORTED_STATUSES,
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


def _division_staff(division_ids: list) -> dict:
    """Active Deputy CSTE name and SSE count per division."""
    from apps.accounts.models import UserRoleAssignment

    out = {i: {"deputy_cste": None, "sse_count": 0} for i in division_ids}
    if not division_ids:
        return out
    grants = UserRoleAssignment.objects.filter(
        is_active=True,
        role__is_active=True,
        role__code__in=("deputy_cste", "sse"),
        unit_id__in=division_ids,
        profile__is_active=True,
        profile__user__is_active=True,
    ).select_related("profile")
    for grant in grants:
        if grant.role.code == "deputy_cste":
            if out[grant.unit_id]["deputy_cste"] is None:
                out[grant.unit_id]["deputy_cste"] = grant.profile.display_name
        else:
            out[grant.unit_id]["sse_count"] += 1
    return out


def _pending_by_division(division_ids: list) -> dict:
    """Reports awaiting review (status=submitted) per division."""
    if not division_ids:
        return {}
    rows = (
        DailyProgressReport.objects.filter(
            status="submitted", project__division_id__in=division_ids
        )
        .values("project__division_id")
        .annotate(n=Count("id"))
    )
    return {r["project__division_id"]: r["n"] for r in rows}


def _assigned_sse_map(projects: list) -> dict:
    """{project_id: [SSE display names]} from active project assignments."""
    from apps.accounts.models import ProjectAssignment

    if not projects:
        return {}
    rows = ProjectAssignment.objects.filter(
        is_active=True,
        project_id__in=[p.pk for p in projects],
        profile__role_assignments__role__code="sse",
        profile__role_assignments__is_active=True,
        profile__is_active=True,
    ).values_list("project_id", "profile__display_name")
    out: dict = {}
    for project_id, name in rows:
        names = out.setdefault(project_id, [])
        if name not in names:
            names.append(name)
    return out


def _division_sse_list(division_id: int) -> list:
    from apps.accounts.models import UserRoleAssignment

    grants = UserRoleAssignment.objects.filter(
        is_active=True,
        role__is_active=True,
        role__code="sse",
        unit_id=division_id,
        profile__is_active=True,
        profile__user__is_active=True,
    ).select_related("profile")
    return [
        {
            "id": g.profile_id,
            "display_name": g.profile.display_name,
            "employee_code": g.profile.employee_code,
        }
        for g in grants
    ]


def _division_rows(projects: list, bundle: dict, divisions: list) -> list:
    division_ids = [d.id for d in divisions]
    staff = _division_staff(division_ids)
    pending = _pending_by_division(division_ids)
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
                "deputy_cste": staff[division.id]["deputy_cste"],
                "sse_count": staff[division.id]["sse_count"],
                "pending_reports": pending.get(division.id, 0),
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


def _recent_reports(projects, limit: int = 8, statuses=None) -> list:
    qs = DailyProgressReport.objects.select_related(
        "project", "project__division", "submitted_by", "contractor"
    ).order_by("-reporting_date", "-updated_at")
    qs = qs.filter(project_id__in=[p.pk for p in projects])
    if statuses:
        qs = qs.filter(status__in=statuses)
    qs = qs.prefetch_related('entries')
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


def mean_indicative(values: Iterable[Optional[Decimal]]) -> Optional[float]:
    """Unweighted mean of per-project indicative progress values.

    ``None`` (no measurable activity) entries are skipped; the result keeps
    the one-decimal precision used everywhere else. Shared by the dashboards
    and the analytics endpoints so both always report the same figure.
    """
    present = [v for v in values if v is not None]
    if not present:
        return None
    return float(
        (sum(present) / Decimal(len(present))).quantize(Decimal("0.1"))
    )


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
        "metrics": _metrics(
            projects, bundle, expectation,
            pending_verification=_pending_verification_count(projects),
        ),
        "report_expectation": expectation,
        "divisions": _division_rows(projects, bundle, divisions if not division_ids else [d for d in divisions if d.id in set(division_ids)]),
        "status_distribution": _status_distribution(projects),
        "attention": _attention_rows(projects, bundle),
        "upcoming_deadlines": _upcoming_deadlines(projects, bundle),
        "recent_reports": _recent_reports(projects),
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

    project_ids = [p.pk for p in projects]
    # Oldest submission first so reviewers clear the backlog FIFO.
    pending_qs = (
        DailyProgressReport.objects.filter(project_id__in=project_ids, status="submitted")
        .select_related("project", "submitted_by", "submitted_by__employee_profile")
        .order_by("submitted_at", "reporting_date")
    )

    def _submitter_name(user):
        if user is None:
            return None
        profile = getattr(user, "employee_profile", None)
        return profile.display_name if profile else user.get_username()

    pending_review = [
        {
            "id": r.id,
            "project_id": r.project_id,
            "project_code": r.project.project_code,
            "project_name": r.project.project_name,
            "submitted_by": _submitter_name(r.submitted_by),
            "reporting_date": r.reporting_date.isoformat(),
            "submitted_at": r.submitted_at.isoformat() if r.submitted_at else None,
            "status": r.status,
            "status_label": r.get_status_display(),
        }
        for r in pending_qs[:20]
    ]
    returned_count = DailyProgressReport.objects.filter(
        project_id__in=project_ids, status="returned"
    ).count()
    staff = _division_staff([division.id])[division.id]
    sse_map = _assigned_sse_map(projects)

    project_rows = [_project_row(p, bundle) for p in sorted(projects, key=lambda x: x.project_code)]
    for row in project_rows:
        row["assigned_sse"] = sse_map.get(row["id"], [])

    return {
        "generated_at": timezone.now().isoformat(),
        "division": {
            "id": division.id,
            "name": division.name,
            "code": division.code,
            "description": division.description,
        },
        "deputy_cste": staff["deputy_cste"],
        "sse_list": _division_sse_list(division.id),
        "pending_review": pending_review,
        "returned_count": returned_count,
        "metrics": _metrics(
            projects, bundle, expectation,
            pending_verification=len(pending_review),
        ),
        "report_expectation": expectation,
        "status_distribution": _status_distribution(projects),
        "indicative_progress": _float(indicative_progress_from_stats(_activity_stats_for_projects(projects))),
        "projects": project_rows,
        "recent_reports": _recent_reports(
            projects, limit=8, statuses=("reviewed", "approved")
        ),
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
            report__status__in=REPORTED_STATUSES,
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
