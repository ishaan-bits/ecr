"""Reconciliation of an uploaded workbook against existing database records.

Classifies every (activity, reporting date) pair so that re-uploads are
idempotent: unchanged values are skipped, blank upload cells never erase
existing data, and approved or foreign records are never overwritten.
"""
from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Optional

from django.db.models import Prefetch

from apps.core.progress import REPORTED_STATUSES, progress_before
from apps.projects.models import Project, ProjectActivity
from apps.reporting.models import DailyProgressReport, EDITABLE_REPORT_STATUSES

STATUS_NEW = "NEW"
STATUS_UNCHANGED = "UNCHANGED"
STATUS_UPDATED = "UPDATED"
STATUS_CONFLICT = "CONFLICT"
STATUS_MISSING = "MISSING_IN_UPLOAD"
STATUS_DUPLICATE = "DUPLICATE"

ACTION_DEFAULT = {
    STATUS_NEW: "import",
    STATUS_UNCHANGED: "skip",
    STATUS_UPDATED: "update",
    STATUS_CONFLICT: "review",
    STATUS_MISSING: "keep_existing",
    STATUS_DUPLICATE: "skip",
}


def _quantize(value) -> Optional[Decimal]:
    if value is None:
        return None
    return Decimal(value).quantize(Decimal("0.001"))


def existing_reports(project: Project, dates: list[date], user) -> dict[date, DailyProgressReport]:
    reports = DailyProgressReport.objects.filter(
        project=project, reporting_date__in=dates
    ).prefetch_related("entries")
    return {report.reporting_date: report for report in reports}


def expected_opening(project: Project, activity: ProjectActivity, start: date) -> Decimal:
    """Opening cumulative the database implies for the reporting week."""
    return _quantize(progress_before(activity, start, statuses=REPORTED_STATUSES)) or Decimal("0.000")


def reconcile(
    *,
    project: Project,
    start: date,
    dates: list[date],
    rows: list[dict],
    user,
    batch_fingerprint: str = "",
    previously_imported_fingerprints: Optional[set[str]] = None,
) -> tuple[list[dict], dict]:
    """Compare uploaded daily values with existing records.

    ``rows`` are preview row dicts carrying ``activity_id``, ``include`` and
    ``daily`` (list of ``{"value": str|None}``).
    Returns (comparisons, stats).
    """
    reports = existing_reports(project, dates, user)
    activity_ids = {
        row.get("activity_id") for row in rows if row.get("activity_id") and row.get("include")
    }
    activities = {
        activity.id: activity
        for activity in ProjectActivity.objects.filter(id__in=activity_ids).select_related("unit")
    }

    comparisons: list[dict] = []
    stats = {"new": 0, "unchanged": 0, "updated": 0, "conflict": 0, "missing": 0}

    for row in rows:
        if not row.get("include") or not row.get("activity_id"):
            continue
        activity = activities.get(row["activity_id"])
        if activity is None:
            continue
        for index, day in enumerate(row.get("daily") or []):
            day_date = dates[index] if index < len(dates) else None
            if day_date is None:
                continue
            uploaded = _quantize((day or {}).get("value"))
            report = reports.get(day_date)
            entry = None
            if report is not None:
                entry = next(
                    (e for e in report.entries.all() if e.activity_id == activity.id), None
                )
            existing = _quantize(entry.quantity_completed) if entry is not None else None

            if uploaded is None and existing is None:
                continue
            if uploaded is None and existing is not None:
                status = STATUS_MISSING
            elif existing is None:
                if report is None or report.status in EDITABLE_REPORT_STATUSES:
                    status = STATUS_NEW
                else:
                    status = STATUS_CONFLICT
            elif uploaded == existing:
                status = STATUS_UNCHANGED
            else:
                owned_draft = (
                    report is not None
                    and report.status in EDITABLE_REPORT_STATUSES
                    and report.submitted_by_id == getattr(user, "id", None)
                )
                status = STATUS_UPDATED if owned_draft else STATUS_CONFLICT

            stats[{"NEW": "new", "UNCHANGED": "unchanged", "UPDATED": "updated",
                   "CONFLICT": "conflict", "MISSING_IN_UPLOAD": "missing"}.get(status, "new")] += 1
            comparisons.append(
                {
                    "activity_id": activity.id,
                    "activity_code": activity.activity_code,
                    "activity_name": activity.activity_name,
                    "unit": activity.unit_symbol,
                    "date": day_date.isoformat(),
                    "existing": str(existing) if existing is not None else None,
                    "uploaded": str(uploaded) if uploaded is not None else None,
                    "difference": (
                        str(uploaded - existing)
                        if uploaded is not None and existing is not None
                        else None
                    ),
                    "status": status,
                    "action": ACTION_DEFAULT[status],
                    "report_id": report.id if report is not None else None,
                    "report_status": report.status if report is not None else None,
                    "row_id": row.get("row_id"),
                    "source_row": row.get("source_row"),
                }
            )

    # Whole-report conflicts (existing non-editable reports on selected dates).
    date_conflicts = []
    for day_date, report in sorted(reports.items()):
        if report.status not in EDITABLE_REPORT_STATUSES:
            date_conflicts.append(
                {
                    "date": day_date.isoformat(),
                    "report_id": report.id,
                    "status": report.status,
                    "status_label": report.get_status_display(),
                }
            )

    if batch_fingerprint and previously_imported_fingerprints:
        pass  # fingerprint reuse surfaced by the caller as an issue
    return comparisons, {"by_status": stats, "existing_reports": date_conflicts}
