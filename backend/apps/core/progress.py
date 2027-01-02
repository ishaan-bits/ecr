"""Centralised physical-progress calculation engine.

Every dashboard, serializer and report reads progress through this module so
that authoritative numbers are computed in exactly one place.

Methodology (demonstration level, not an approved railway methodology):

* Cumulative completed = opening completed quantity
  + sum of eligible daily progress entries recorded after the opening
  balance reference date.
* VERIFIED totals (headquarters monitoring, division dashboards, exports)
  count only reports with status "reviewed" or "approved". Draft, returned
  and pending ("submitted") reports never inflate verified progress.
* REPORTED totals (operational previews: over-completion checks, review
  queues, pending quantities, manpower) additionally include "submitted"."
* Remaining = planned quantity - cumulative completed (may be negative when
  a site has reported more than the planned scope; that is surfaced as an
  over-completion flag rather than silently capped).
* Completion percentage = cumulative / planned * 100 (null when planned is 0).
* Weekly progress = sum of eligible entries inside the selected period.
  Opening weekly quantity = opening balance + eligible entries before the
  period start.
* Project indicative progress = unweighted average of measurable active
  activity percentages, each capped at 100%, rounded to one decimal.
  Units are never summed across activities.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Iterable, Optional

from django.db.models import F, Prefetch, Q, Sum
from django.utils import timezone

# Official monitoring policy — centralised so no caller can drift.
# A report is only ever in ONE status, so nothing is double counted.
VERIFIED_STATUSES = ("reviewed", "approved")
REPORTED_STATUSES = ("submitted", "reviewed", "approved")
# Back-compat alias: historical callers meant "counts towards totals";
# under the three-tier workflow that now means verified-only.
CONTRIBUTING_STATUSES = VERIFIED_STATUSES
ONE_HUNDRED = Decimal("100")


def _as_date(value) -> Optional[date]:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    return value


def eligible_entries_queryset(activity, statuses: Iterable[str] = VERIFIED_STATUSES):
    from apps.reporting.models import DailyProgressEntry

    return DailyProgressEntry.objects.filter(
        activity=activity,
        report__status__in=tuple(statuses),
    )


def _opening_cutoff(activity):
    """Entries strictly after this date count towards cumulative progress."""
    return _as_date(activity.opening_reference_date)


def cumulative_completed(activity, as_of: Optional[date] = None, statuses=VERIFIED_STATUSES):
    """Opening balance + eligible reported progress up to `as_of` (inclusive)."""
    qs = eligible_entries_queryset(activity, statuses).select_related("report")
    cutoff = _opening_cutoff(activity)
    if cutoff is not None:
        qs = qs.filter(report__reporting_date__gt=cutoff)
    if as_of is not None:
        qs = qs.filter(report__reporting_date__lte=as_of)
    total = qs.aggregate(total=Sum("quantity_completed"))["total"]
    opening = activity.opening_completed or Decimal("0")
    return opening + (total or Decimal("0"))


def progress_before(activity, day: date, statuses=VERIFIED_STATUSES):
    """Cumulative completed strictly before `day` (used as 'previously completed')."""
    return cumulative_completed(activity, as_of=day - timedelta(days=1), statuses=statuses)


def period_progress(activity, start: date, end: date, statuses=VERIFIED_STATUSES):
    qs = eligible_entries_queryset(activity, statuses).select_related("report")
    cutoff = _opening_cutoff(activity)
    if cutoff is not None:
        qs = qs.filter(report__reporting_date__gt=cutoff)
    total = qs.filter(
        report__reporting_date__gte=start,
        report__reporting_date__lte=end,
    ).aggregate(total=Sum("quantity_completed"))["total"]
    return total or Decimal("0")


def opening_before_period(activity, start: date, statuses=VERIFIED_STATUSES):
    """Opening balance + eligible progress strictly before `start`."""
    qs = eligible_entries_queryset(activity, statuses).select_related("report")
    cutoff = _opening_cutoff(activity)
    if cutoff is not None:
        qs = qs.filter(report__reporting_date__gt=cutoff)
    total = qs.filter(report__reporting_date__lt=start).aggregate(total=Sum("quantity_completed"))["total"]
    opening = activity.opening_completed or Decimal("0")
    return opening + (total or Decimal("0"))


def completion_percent(cumulative, planned) -> Optional[Decimal]:
    if planned is None:
        return None
    planned = Decimal(planned)
    if planned == 0:
        return None
    value = (Decimal(cumulative) / planned) * ONE_HUNDRED
    return value.quantize(Decimal("0.1"))


def activity_stats(activity, as_of: Optional[date] = None) -> dict:
    """Full progress snapshot for one activity."""
    planned = activity.total_quantity or Decimal("0")
    cumulative = cumulative_completed(activity, as_of=as_of)
    remaining = planned - cumulative
    percent = completion_percent(cumulative, planned)
    target = _as_date(activity.target_date)
    today = as_of or timezone.localdate()
    overdue = bool(
        target is not None
        and target < today
        and (planned == 0 or cumulative < planned)
        and activity.is_active
        and activity.status not in ("completed", "cancelled")
    )
    last_report = (
        eligible_entries_queryset(activity)
        .order_by("-report__reporting_date")
        .values_list("report__reporting_date", flat=True)
        .first()
    )
    return {
        "opening_completed": activity.opening_completed or Decimal("0"),
        "planned_quantity": planned,
        "cumulative_completed": cumulative,
        "remaining_quantity": remaining,
        "completion_percent": percent,
        "over_completed": remaining < 0,
        "target_date": target,
        "overdue": overdue,
        "last_report_date": last_report,
        "measurable": planned > 0,
    }


def project_indicative_progress(project, as_of: Optional[date] = None) -> Optional[Decimal]:
    """Unweighted average of measurable active activity percentages.

    Each activity percentage is capped at 100% before averaging so that a
    single over-completed activity cannot distort the project indicator.
    Returns None when no measurable activity exists.
    """
    activities = project.activities.filter(is_active=True)
    values = []
    for activity in activities:
        stats = activity_stats(activity, as_of=as_of)
        if not stats["measurable"]:
            continue
        percent = stats["completion_percent"]
        if percent is None:
            continue
        values.append(min(percent, ONE_HUNDRED))
    if not values:
        return None
    average = sum(values) / Decimal(len(values))
    return average.quantize(Decimal("0.1"))


def project_is_overdue(project, as_of: Optional[date] = None) -> bool:
    target = _as_date(project.target_date)
    if target is None:
        return False
    today = as_of or timezone.localdate()
    if target >= today:
        return False
    if project.status in ("completed", "cancelled"):
        return False
    if project.status == "completed":
        return False
    return True


def week_bounds(anchor: Optional[date] = None) -> tuple[date, date]:
    """Return (monday, sunday) for the week containing `anchor`."""
    anchor = anchor or timezone.localdate()
    monday = anchor - timedelta(days=anchor.weekday())
    return monday, monday + timedelta(days=6)


def dates_between(start: date, end: date) -> list[date]:
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]



def _eligible_rows(activities, as_of: Optional[date] = None, statuses=VERIFIED_STATUSES):
    """Fetch all eligible progress rows for a set of activities in one query.

    Returns a list of (activity_id, reporting_date, quantity).
    """
    from apps.reporting.models import DailyProgressEntry

    if not activities:
        return []
    ids = [a.id for a in activities]
    qs = DailyProgressEntry.objects.filter(
        activity_id__in=ids,
        report__status__in=tuple(statuses),
    ).values_list("activity_id", "report__reporting_date", "quantity_completed")
    rows = []
    ref_by_id = {}
    for activity in activities:
        ref_by_id[activity.id] = _opening_cutoff(activity)
    for activity_id, reporting_date, quantity in qs:
        cutoff = ref_by_id.get(activity_id)
        if cutoff is not None and reporting_date <= cutoff:
            continue
        if as_of is not None and reporting_date > as_of:
            continue
        rows.append((activity_id, reporting_date, quantity or Decimal("0")))
    return rows


def activity_stats_batch(activities, as_of: Optional[date] = None, statuses=VERIFIED_STATUSES) -> dict:
    """Compute progress stats for many activities with a bounded number of queries.

    Returns {activity_id: stats dict}.
    """
    activities = list(activities)
    rows = _eligible_rows(activities, as_of=as_of, statuses=statuses)
    by_activity: dict = {}
    for activity_id, reporting_date, quantity in rows:
        bucket = by_activity.setdefault(
            activity_id, {"sum": Decimal("0"), "last": None, "dates": []}
        )
        bucket["sum"] += quantity
        bucket["dates"].append(reporting_date)
        if bucket["last"] is None or reporting_date > bucket["last"]:
            bucket["last"] = reporting_date

    result = {}
    today = as_of or timezone.localdate()
    for activity in activities:
        bucket = by_activity.get(activity.id, {"sum": Decimal("0"), "last": None, "dates": []})
        planned = activity.total_quantity or Decimal("0")
        opening = activity.opening_completed or Decimal("0")
        cumulative = opening + bucket["sum"]
        remaining = planned - cumulative
        percent = completion_percent(cumulative, planned)
        target = _as_date(activity.target_date)
        overdue = bool(
            activity.is_active
            and target is not None
            and target < today
            and planned > 0
            and cumulative < planned
            and activity.status not in ("completed", "cancelled")
        )
        result[activity.id] = {
            "activity_id": activity.id,
            "opening_completed": opening,
            "planned_quantity": planned,
            "cumulative_completed": cumulative,
            "remaining_quantity": remaining,
            "completion_percent": percent,
            "over_completed": remaining < 0,
            "target_date": target,
            "overdue": overdue,
            "last_report_date": bucket["last"],
            "measurable": planned > 0,
            "contributing_dates": sorted(set(bucket["dates"])),
        }
    return result


def indicative_progress_from_stats(stats_map: dict) -> Optional[Decimal]:
    """Unweighted average of measurable activity percentages, capped at 100%."""
    values = []
    for stats in stats_map.values():
        if not stats["measurable"]:
            continue
        percent = stats["completion_percent"]
        if percent is None:
            continue
        values.append(min(percent, ONE_HUNDRED))
    if not values:
        return None
    return (sum(values) / Decimal(len(values))).quantize(Decimal("0.1"))


def project_indicative_progress_batch(projects, as_of: Optional[date] = None) -> dict:
    """Return {project_id: indicative progress or None} for a set of projects."""
    from apps.projects.models import ProjectActivity

    projects = list(projects)
    if not projects:
        return {}
    activities = ProjectActivity.objects.filter(
        project_id__in=[p.id for p in projects], is_active=True
    ).select_related("unit")
    stats = activity_stats_batch(activities, as_of=as_of)
    per_project: dict = {p.id: {} for p in projects}
    activity_project = {a.id: a.project_id for a in activities}
    for activity_id, activity_stats in stats.items():
        project_id = activity_project.get(activity_id)
        if project_id is not None:
            per_project[project_id][activity_id] = activity_stats
    return {
        project_id: indicative_progress_from_stats(project_stats)
        for project_id, project_stats in per_project.items()
    }
