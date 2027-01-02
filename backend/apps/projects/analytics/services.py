"""Analytics payload builders.

Every number is derived from stored records after
:func:`apps.projects.analytics.scoping.scoped_projects` has applied the
caller's jurisdiction. Verified progress always reuses the central engine in
:mod:`apps.core.progress` (VERIFIED_STATUSES only) so the analytics endpoints
can never disagree with the dashboards.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, time, timedelta
from decimal import Decimal

from django.db.models import Count, Max, Sum
from django.utils import timezone

from apps.core.progress import (
    ONE_HUNDRED,
    REPORTED_STATUSES,
    VERIFIED_STATUSES,
    completion_percent,
    dates_between,
)
from apps.projects import services as project_services
from apps.projects.analytics.ranges import (
    OVERVIEW_PRESETS,
    REPORTING_PRESETS,
    resolve_range,
)
from apps.projects.analytics.scoping import scope_divisions, scoped_projects
from apps.projects.models import ProjectActivity
from apps.reporting.models import REPORT_STATUSES, DailyProgressEntry, DailyProgressReport

# Mutually exclusive buckets: each project is counted exactly once, in order.
DONUT_ORDER = ("cancelled", "completed", "overdue", "on_hold", "in_progress", "planned")
DONUT_LABELS = {
    "cancelled": "Cancelled",
    "completed": "Completed",
    "overdue": "Overdue",
    "on_hold": "On Hold",
    "in_progress": "In Progress",
    "planned": "Planned",
}

SEVERITY_RANK = {"high": 0, "medium": 1, "low": 2}
TREND_LABEL = "Reconstructed from currently verified records"
MANPOWER_NOTE = "Activity-level deployments from reported entries — not unique workers."
COVERAGE_NOTE = (
    "Provisional coverage: expected counts use currently in-progress projects "
    "and their start dates."
)
TREND_MAX_DAYS = 90


def _float(value):
    return float(value) if value is not None else None


def _iso(value):
    return value.isoformat() if value else None


def _effective_submitted_at(report):
    """Age reference for the review queue: submitted_at, else reporting_date + 1 day."""
    if report.submitted_at is not None:
        return report.submitted_at
    return timezone.make_aware(
        datetime.combine(report.reporting_date + timedelta(days=1), time.min)
    )


def _donut_bucket(project, date_to) -> str:
    """Single mutually exclusive bucket per project (see DONUT_ORDER)."""
    if project.status == "cancelled":
        return "cancelled"
    if project.status == "completed":
        return "completed"
    if project.target_date is not None and project.target_date < date_to:
        return "overdue"
    if project.status == "on_hold":
        return "on_hold"
    if project.status == "in_progress":
        return "in_progress"
    return "planned"


def _group_by_division(projects) -> dict:
    grouped: dict = {}
    for project in projects:
        grouped.setdefault(project.division_id, []).append(project)
    return grouped


# --------------------------------------------------------------------------- #
# Overview
# --------------------------------------------------------------------------- #
def overview(scope: dict, params: dict) -> dict:
    range_info = resolve_range(params, default="30d", presets=OVERVIEW_PRESETS)
    date_from, date_to = range_info["from"], range_info["to"]
    projects = list(scoped_projects(scope, params))
    bundle = project_services.build_project_bundle(projects)
    ids = [p.id for p in projects]
    total = len(projects)

    progress_values = [
        bundle["progress_map"].get(p.id)
        for p in projects
        if bundle["progress_map"].get(p.id) is not None
    ]
    verified_dprs = 0
    if ids:
        verified_dprs = DailyProgressReport.objects.filter(
            project_id__in=ids,
            status__in=VERIFIED_STATUSES,
            reporting_date__gte=date_from,
            reporting_date__lte=date_to,
        ).count()
        pending_verification = DailyProgressReport.objects.filter(
            project_id__in=ids, status="submitted"
        ).count()
    else:
        pending_verification = 0

    kpis = {
        "total_projects": total,
        "in_progress": sum(1 for p in projects if p.status == "in_progress"),
        "completed": sum(1 for p in projects if p.status == "completed"),
        "on_hold": sum(1 for p in projects if p.status == "on_hold"),
        "planned": sum(1 for p in projects if p.status == "planned"),
        "delayed": sum(1 for p in projects if bundle["overdue_map"].get(p.id)),
        "pending_verification": pending_verification,
        "verified_progress": project_services.mean_indicative(progress_values),
        "verified_dprs_in_range": verified_dprs,
    }

    return {
        "range": range_info,
        "generated_at": timezone.now().isoformat(),
        "kpis": kpis,
        "status_donut": _status_donut(projects, date_to),
        "division_progress": _division_progress(projects, bundle, scope),
        "trend": _trend(projects, date_from, date_to),
        "attention": _attention(projects, bundle, date_from, date_to),
        "filters": {
            "division": scope["division"].id if scope["division"] else None,
            "project": params.get("project"),
            "category": params.get("category"),
            "status": params.get("status"),
        },
    }


def _status_donut(projects: list, date_to) -> dict:
    total = len(projects)
    counts = Counter(_donut_bucket(p, date_to) for p in projects)
    items = [
        {
            "key": key,
            "label": DONUT_LABELS[key],
            "count": counts.get(key, 0),
            "percent": round(counts.get(key, 0) / total * 100, 1),
        }
        for key in DONUT_ORDER
        if counts.get(key, 0) > 0
    ]
    return {"total": total, "items": items}


def _division_progress(projects: list, bundle: dict, scope: dict) -> list:
    """Division rows for the divisions in scope (headquarters is never one)."""
    divisions = scope_divisions(scope)
    rows = []
    for row in project_services._division_rows(projects, bundle, divisions):
        scoped = [p for p in projects if p.division_id == row["id"]]
        measurable = sum(
            1 for p in scoped if bundle["progress_map"].get(p.id) is not None
        )
        rows.append(
            {
                "id": row["id"],
                "name": row["name"],
                "code": row["code"],
                "progress": row["indicative_progress"],
                "measurable_projects": measurable,
                "delayed_projects": row["delayed_projects"],
                "total_projects": row["total_projects"],
                "latest_report_date": row["latest_report_date"],
            }
        )
    rows.sort(key=lambda r: (r["progress"] is None, -(r["progress"] or 0.0)))
    return rows


def _trend(projects: list, date_from, date_to) -> dict:
    """Reconstructed cumulative VERIFIED indicative progress, day by day.

    This is a reconstruction from the currently verified records: a report
    that is still pending or returned never moves the line.
    """
    dates = dates_between(date_from, date_to)
    if len(dates) > TREND_MAX_DAYS:
        dates = dates[-TREND_MAX_DAYS:]
    points = []
    if not dates:
        return {"label": TREND_LABEL, "points": points}

    ids = [p.id for p in projects]
    verified_counts = Counter(
        DailyProgressReport.objects.filter(
            project_id__in=ids,
            status__in=VERIFIED_STATUSES,
            reporting_date__gte=dates[0],
            reporting_date__lte=dates[-1],
        ).values_list("reporting_date", flat=True)
    )

    activities = ProjectActivity.objects.filter(project_id__in=ids, is_active=True)
    meta = {
        a.id: {
            "project_id": a.project_id,
            "opening": a.opening_completed or Decimal("0"),
            "ref": a.opening_reference_date,
            "planned": a.total_quantity or Decimal("0"),
        }
        for a in activities
    }

    entries: dict = defaultdict(list)
    if meta:
        rows = DailyProgressEntry.objects.filter(
            activity_id__in=list(meta),
            report__status__in=VERIFIED_STATUSES,
            report__reporting_date__lte=dates[-1],
        ).values_list("activity_id", "report__reporting_date", "quantity_completed")
        for activity_id, reporting_date, quantity in rows:
            ref = meta[activity_id]["ref"]
            if ref is not None and reporting_date <= ref:
                continue
            entries[activity_id].append((reporting_date, quantity or Decimal("0")))
    for activity_id in entries:
        entries[activity_id].sort(key=lambda row: row[0])

    cumulative = {activity_id: m["opening"] for activity_id, m in meta.items()}
    cursor = {activity_id: 0 for activity_id in meta}

    for day in dates:
        for activity_id, rows in entries.items():
            index = cursor[activity_id]
            while index < len(rows) and rows[index][0] <= day:
                cumulative[activity_id] += rows[index][1]
                index += 1
            cursor[activity_id] = index

        per_project: dict = defaultdict(list)
        for activity_id, m in meta.items():
            percent = completion_percent(cumulative[activity_id], m["planned"])
            if percent is None:
                continue
            per_project[m["project_id"]].append(min(percent, ONE_HUNDRED))

        project_percentages = [
            (sum(values) / Decimal(len(values))).quantize(Decimal("0.1"))
            for values in per_project.values()
            if values
        ]
        percent = None
        if project_percentages:
            percent = float(
                (
                    sum(project_percentages) / Decimal(len(project_percentages))
                ).quantize(Decimal("0.1"))
            )
        points.append(
            {
                "date": day.isoformat(),
                "percent": percent,
                "verified_reports": verified_counts.get(day, 0),
            }
        )
    return {"label": TREND_LABEL, "points": points}


def _attention(projects: list, bundle: dict, date_from, date_to) -> list:
    """Up to eight transparent, data-only flags sorted high -> low."""
    today = timezone.localdate()
    ids = [p.id for p in projects]
    by_id = {p.id: p for p in projects}
    rows: dict = {}

    def add(project, severity, issue, date_value, link):
        if project is None or project.id in rows:
            return
        rows[project.id] = {
            "id": project.id,
            "project_code": project.project_code,
            "project_name": project.project_name,
            "division": project.division.name,
            "division_code": project.division.code,
            "severity": severity,
            "issue": issue,
            "date": _iso(date_value),
            "status": project.status,
            "progress": _float(bundle["progress_map"].get(project.id)),
            "link": link,
        }

    # --- high -------------------------------------------------------------
    for project in projects:
        if bundle["overdue_map"].get(project.id):
            add(
                project,
                "high",
                "Target date passed",
                project.target_date,
                f"/portal/projects/{project.id}",
            )

    if ids:
        returned = DailyProgressReport.objects.filter(
            project_id__in=ids,
            status="returned",
            reporting_date__gte=date_from,
            reporting_date__lte=date_to,
        ).values_list("project_id", flat=True)
        for project_id in sorted(set(returned)):
            add(
                by_id.get(project_id),
                "high",
                "Report returned for correction",
                None,
                "/portal/reports?tab=returned",
            )

        now = timezone.now()
        oldest_by_division: dict = {}
        waiting = DailyProgressReport.objects.filter(
            project_id__in=ids, status="submitted"
        ).select_related("project")
        for report in waiting:
            submitted_at = _effective_submitted_at(report)
            if now - submitted_at <= timedelta(hours=48):
                continue
            division_id = report.project.division_id
            current = oldest_by_division.get(division_id)
            if current is None or submitted_at < current[0]:
                oldest_by_division[division_id] = (submitted_at, report)
        for _, report in oldest_by_division.values():
            add(
                by_id.get(report.project_id),
                "high",
                "Awaiting verification over 48 hours",
                None,
                "/portal/reports/review",
            )

    # --- medium -----------------------------------------------------------
    if ids:
        verified_counts = dict(
            DailyProgressReport.objects.filter(
                project_id__in=ids, status__in=VERIFIED_STATUSES
            )
            .values_list("project_id")
            .annotate(n=Count("id"))
        )
        window_start = today - timedelta(days=13)
        for project in projects:
            if project.status != "in_progress":
                continue
            if verified_counts.get(project.id, 0) < 5:
                continue
            latest = bundle["latest_report_map"].get(project.id)
            if latest is not None and latest >= window_start:
                continue
            add(
                project,
                "medium",
                "No verified progress for 14 days",
                None,
                f"/portal/projects/{project.id}",
            )

    yesterday = today - timedelta(days=1)
    for division_id, group in _group_by_division(projects).items():
        expectation = project_services._report_expectation(group, [division_id])
        if expectation["pending"] <= 0:
            continue
        filed = set(
            DailyProgressReport.objects.filter(
                project_id__in=[p.id for p in group],
                reporting_date=yesterday,
                status__in=REPORTED_STATUSES,
            ).values_list("project_id", flat=True)
        )
        candidates = sorted(
            (
                p
                for p in group
                if p.status == "in_progress" and p.id not in filed
            ),
            key=lambda p: p.project_code,
        )
        if candidates:
            add(
                candidates[0],
                "medium",
                "Expected report missing",
                yesterday,
                "/portal/reports/daily",
            )

    for project in projects:
        if project.status != "in_progress" or project.target_date is None:
            continue
        days_remaining = (project.target_date - today).days
        if not 0 <= days_remaining <= 15:
            continue
        progress = bundle["progress_map"].get(project.id)
        if progress is not None and progress >= Decimal("75"):
            continue
        add(
            project,
            "medium",
            "Deadline approaching with work remaining",
            project.target_date,
            f"/portal/projects/{project.id}",
        )

    # --- low --------------------------------------------------------------
    for project in projects:
        if project.status == "in_progress" and project.target_date is None:
            add(project, "low", "Target date missing", None, f"/portal/projects/{project.id}")
    for project in projects:
        if project.status == "on_hold":
            add(project, "low", "Work on hold", None, f"/portal/projects/{project.id}")

    ordered = sorted(
        rows.values(),
        key=lambda r: (
            SEVERITY_RANK[r["severity"]],
            r["progress"] is None,
            r["progress"] if r["progress"] is not None else 0.0,
            r["project_code"],
        ),
    )
    return ordered[:8]


# --------------------------------------------------------------------------- #
# Reporting
# --------------------------------------------------------------------------- #
def reporting(scope: dict, params: dict) -> dict:
    range_info = resolve_range(params, default="14d", presets=REPORTING_PRESETS)
    date_from, date_to = range_info["from"], range_info["to"]
    today = timezone.localdate()
    projects = list(scoped_projects(scope, params))
    ids = [p.id for p in projects]
    all_dates = dates_between(date_from, date_to)
    dates = [d for d in all_dates if d <= today]
    divisions = scope_divisions(scope)

    return {
        "range": range_info,
        "generated_at": timezone.now().isoformat(),
        "coverage": _coverage(projects, divisions, dates),
        "workflow": _workflow(projects, dates),
        "division_table": _division_table(projects, divisions, dates),
        "sse_performance": _sse_performance(scope, ids, dates),
    }


def _coverage(projects: list, divisions: list, dates: list) -> dict:
    ids = [p.id for p in projects]
    reports_by_date: dict = defaultdict(list)
    if ids and dates:
        rows = DailyProgressReport.objects.filter(
            project_id__in=ids, reporting_date__in=dates
        ).values_list("project_id", "reporting_date", "status")
        for project_id, reporting_date, status in rows:
            reports_by_date[reporting_date].append((project_id, status))

    division_rows = []
    for division in divisions:
        active = [
            p for p in projects if p.division_id == division.id and p.status == "in_progress"
        ]
        cells = {}
        for day in dates:
            expected_ids = {
                p.id
                for p in active
                if (p.start_date is None or p.start_date <= day)
                and (p.actual_completion_date is None or p.actual_completion_date >= day)
            }
            expected = len(expected_ids)
            filed = verified = returned = 0
            for project_id, status in reports_by_date.get(day, ()):
                if project_id not in expected_ids:
                    continue
                if status in REPORTED_STATUSES:
                    filed += 1
                if status in VERIFIED_STATUSES:
                    verified += 1
                if status == "returned":
                    returned += 1
            missing = max(expected - filed, 0)
            if expected == 0:
                state = "none"
            elif filed == 0:
                state = "missing"
            elif verified >= expected:
                state = "complete"
            elif filed >= expected:
                state = "pending"
            else:
                state = "partial"
            cells[day.isoformat()] = {
                "state": state,
                "expected": expected,
                "submitted": filed,
                "verified": verified,
                "returned": returned,
                "missing": missing,
            }
        division_rows.append(
            {
                "id": division.id,
                "name": division.name,
                "code": division.code,
                "cells": cells,
            }
        )
    return {"dates": [d.isoformat() for d in dates], "note": COVERAGE_NOTE, "divisions": division_rows}


def _workflow(projects: list, dates: list) -> dict:
    ids = [p.id for p in projects]

    status_counts: Counter = Counter()
    in_range = {"submitted": 0, "verified": 0, "returned": 0}
    if ids and dates:
        status_counts = Counter(
            DailyProgressReport.objects.filter(
                project_id__in=ids, reporting_date__in=dates
            ).values_list("status", flat=True)
        )
        in_range = {
            "submitted": status_counts.get("submitted", 0),
            "verified": status_counts.get("reviewed", 0)
            + status_counts.get("approved", 0),
            "returned": status_counts.get("returned", 0),
        }

    now = timezone.now()
    ages = []
    if ids:
        waiting = DailyProgressReport.objects.filter(
            project_id__in=ids, status="submitted"
        ).only("id", "reporting_date", "submitted_at")
        for report in waiting:
            ages.append((now - _effective_submitted_at(report), report))
    ages.sort(key=lambda row: row[0], reverse=True)

    oldest_hours = None
    oldest_at = None
    if ages:
        oldest = ages[0]
        oldest_hours = round(oldest[0].total_seconds() / 3600, 1)
        oldest_at = _effective_submitted_at(oldest[1]).isoformat()

    # "approved" is a historical alias of "Verified" — merge it so the
    # workflow chart never shows two entries with the same label.
    merged_counts = dict(status_counts)
    merged_counts["reviewed"] = merged_counts.get("reviewed", 0) + merged_counts.pop(
        "approved", 0
    )
    display_statuses = [(k, l) for k, l in REPORT_STATUSES if k != "approved"]
    return {
        "current_status": [
            {"key": key, "label": label, "count": merged_counts.get(key, 0)}
            for key, label in display_statuses
        ],
        "waiting": {
            "pending_total": len(ages),
            "over_24h": sum(1 for age, _ in ages if age > timedelta(hours=24)),
            "over_48h": sum(1 for age, _ in ages if age > timedelta(hours=48)),
            "oldest_hours": oldest_hours,
            "oldest_at": oldest_at,
        },
        "in_range": in_range,
    }


def _division_table(projects: list, divisions: list, dates: list) -> list:
    ids = [p.id for p in projects]
    status_by_division: dict = defaultdict(Counter)
    range_by_division: dict = defaultdict(Counter)
    if ids:
        for row in (
            DailyProgressReport.objects.filter(project_id__in=ids)
            .values("project__division_id", "status")
            .annotate(n=Count("id"))
        ):
            status_by_division[row["project__division_id"]][row["status"]] = row["n"]
        if dates:
            for row in (
                DailyProgressReport.objects.filter(
                    project_id__in=ids, reporting_date__in=dates
                )
                .values("project__division_id", "status")
                .annotate(n=Count("id"))
            ):
                range_by_division[row["project__division_id"]][row["status"]] = row["n"]

    rows = []
    for division in divisions:
        scoped = [p for p in projects if p.division_id == division.id]
        expectation = project_services._report_expectation(scoped, [division.id])
        statuses = status_by_division.get(division.id, Counter())
        ranged = range_by_division.get(division.id, Counter())
        rows.append(
            {
                "id": division.id,
                "name": division.name,
                "code": division.code,
                "expected_yesterday": expectation["expected"],
                "submitted_yesterday": expectation["submitted"],
                "pending": statuses.get("submitted", 0),
                "verified_in_range": ranged.get("reviewed", 0)
                + ranged.get("approved", 0),
                "returned_in_range": ranged.get("returned", 0),
            }
        )
    return rows


def _sse_performance(scope: dict, ids: list, dates: list) -> list:
    """Per-SSE filing figures; only meaningful when a division is in scope."""
    if scope["division"] is None:
        return []
    from apps.accounts.models import ProjectAssignment

    visible = set(ids)
    rows = []
    for grant in project_services._division_sse_list(scope["division"].id):
        profile_id = grant["id"]
        assigned = set(
            ProjectAssignment.objects.filter(
                profile_id=profile_id, is_active=True
            ).values_list("project_id", flat=True)
        )
        owned = assigned & visible
        base = DailyProgressReport.objects.filter(
            project_id__in=owned, submitted_by__employee_profile=profile_id
        )
        counts = Counter()
        if dates:
            counts = Counter(
                base.filter(reporting_date__in=dates).values_list("status", flat=True)
            )
        pending = base.filter(status="submitted")
        rows.append(
            {
                "profile_id": profile_id,
                "name": grant["display_name"],
                "employee_code": grant["employee_code"],
                "projects": len(assigned),
                "submitted_in_range": counts.get("submitted", 0),
                "verified_in_range": counts.get("reviewed", 0) + counts.get("approved", 0),
                "returned_in_range": counts.get("returned", 0),
                "pending": pending.count(),
                "latest_submission": _iso(
                    pending.aggregate(latest=Max("reporting_date"))["latest"]
                ),
            }
        )
    return rows


# --------------------------------------------------------------------------- #
# Projects portfolio
# --------------------------------------------------------------------------- #
def projects(scope: dict, params: dict) -> dict:
    range_info = resolve_range(params, default="30d", presets=OVERVIEW_PRESETS)
    date_from, date_to = range_info["from"], range_info["to"]
    today = timezone.localdate()
    scoped = list(scoped_projects(scope, params))
    bundle = project_services.build_project_bundle(scoped)
    ids = [p.id for p in scoped]
    divisions = scope_divisions(scope)

    return {
        "range": range_info,
        "generated_at": timezone.now().isoformat(),
        "portfolio_by_division": _portfolio(scoped, divisions, date_to),
        "categories": _categories(scoped, bundle, date_to),
        "milestones": _milestones(scoped, bundle, today),
        "manpower": _manpower(scoped, divisions, date_from, date_to),
    }


def _portfolio(projects: list, divisions: list, date_to) -> list:
    rows = []
    for division in divisions:
        counts = Counter(
            _donut_bucket(p, date_to)
            for p in projects
            if p.division_id == division.id
        )
        rows.append(
            {
                "id": division.id,
                "name": division.name,
                "code": division.code,
                "completed": counts.get("completed", 0),
                "in_progress": counts.get("in_progress", 0),
                "overdue": counts.get("overdue", 0),
                "planned": counts.get("planned", 0),
                "on_hold": counts.get("on_hold", 0),
                "cancelled": counts.get("cancelled", 0),
            }
        )
    return rows


def _categories(projects: list, bundle: dict, date_to) -> list:
    grouped: dict = defaultdict(list)
    for project in projects:
        grouped[project.category].append(project)

    rows = []
    for key, members in grouped.items():
        rows.append(
            {
                "key": key,
                "label": members[0].get_category_display(),
                "total": len(members),
                "active": sum(1 for p in members if p.status == "in_progress"),
                "completed": sum(1 for p in members if p.status == "completed"),
                "overdue": sum(
                    1 for p in members if _donut_bucket(p, date_to) == "overdue"
                ),
                "progress": project_services.mean_indicative(
                    [bundle["progress_map"].get(p.id) for p in members]
                ),
            }
        )
    rows.sort(key=lambda r: (-r["total"], r["key"]))
    return rows


def _milestones(projects: list, bundle: dict, today) -> dict:
    overdue_rows = []
    upcoming_rows = []
    missing_rows = []
    for project in projects:
        progress = _float(bundle["progress_map"].get(project.id))
        base = {
            "id": project.id,
            "project_code": project.project_code,
            "project_name": project.project_name,
            "division_code": project.division.code,
            "target_date": _iso(project.target_date),
            "days_remaining": None,
            "progress": progress,
            "status": project.status,
            "status_label": project.get_status_display(),
        }
        if project.target_date is None:
            if project.status == "in_progress":
                missing_rows.append(base)
            continue
        days_remaining = (project.target_date - today).days
        row = {**base, "days_remaining": days_remaining}
        if bundle["overdue_map"].get(project.id):
            overdue_rows.append(row)
        elif (
            0 < days_remaining <= 30
            and project.status not in ("completed", "cancelled")
        ):
            upcoming_rows.append(row)

    overdue_rows.sort(key=lambda r: r["days_remaining"])
    upcoming_rows.sort(key=lambda r: r["days_remaining"])
    return {
        "overdue": overdue_rows[:10],
        "next_30": upcoming_rows[:10],
        "missing_target": missing_rows[:10],
    }


def _manpower(projects: list, divisions: list, date_from, date_to) -> dict:
    ids = [p.id for p in projects]
    dates = dates_between(date_from, date_to)
    trend = [{"date": day.isoformat(), "total": 0} for day in dates]
    index = {day.isoformat(): position for position, day in enumerate(dates)}
    division_total = {d.id: 0 for d in divisions}
    project_division = {p.id: p.division_id for p in projects}

    if ids and dates:
        rows = (
            DailyProgressEntry.objects.filter(
                report__project_id__in=ids,
                report__status__in=REPORTED_STATUSES,
                report__reporting_date__gte=date_from,
                report__reporting_date__lte=date_to,
                manpower__isnull=False,
            )
            .values("report__project_id", "report__reporting_date")
            .annotate(total=Sum("manpower"))
        )
        for row in rows:
            total = row["total"] or 0
            position = index.get(row["report__reporting_date"].isoformat())
            if position is not None:
                trend[position]["total"] += total
            division_id = project_division.get(row["report__project_id"])
            if division_id in division_total:
                division_total[division_id] += total

    return {
        "trend": trend,
        "by_division": [
            {"id": d.id, "name": d.name, "total": division_total.get(d.id, 0)}
            for d in divisions
        ],
        "note": MANPOWER_NOTE,
    }
