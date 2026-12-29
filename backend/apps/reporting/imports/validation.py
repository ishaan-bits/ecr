"""Validation of an assembled Excel import preview.

Issues carry three severities:

* ``error``   — must be resolved before the affected data can be imported;
* ``warning`` — requires acknowledgement or review;
* ``info``    — does not block the import.
"""
from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Optional

from apps.projects.models import Project, ProjectActivity
from apps.reporting.imports.base import (
    ExtractedWorkbook,
    Issue,
    SEVERITY_ERROR,
    SEVERITY_INFO,
    SEVERITY_WARNING,
)
from apps.reporting.imports.reconciliation import expected_opening

BLOCKING_DUPLICATE_CLASSES = {"serial_conflict", "quantity_conflict", "incomplete"}


def _issue(severity, code, message, **kwargs) -> Issue:
    return Issue(severity=severity, code=code, message=message, **kwargs)


def validate_preview(
    *,
    workbook: ExtractedWorkbook,
    project: Optional[Project],
    project_match_method: str,
    rows: list[dict],
    period_start: Optional[date],
    selected_dates: list[date],
    user_can_initialize_opening: bool,
) -> list[Issue]:
    """Return the full issue list for the current preview state."""
    issues: list[Issue] = list(workbook.issues)

    if project is None:
        issues.append(
            _issue(
                SEVERITY_ERROR,
                "project_unmatched",
                "We could not match this workbook to one of your assigned projects. "
                "Select the correct project to continue.",
                resolution="Choose a project from the list.",
            )
        )
    elif project_match_method == "ambiguous":
        issues.append(
            _issue(
                SEVERITY_WARNING,
                "project_ambiguous",
                "More than one project matches this workbook. Confirm the project before importing.",
                resolution="Select the intended project.",
            )
        )

    if period_start is None:
        issues.append(
            _issue(
                SEVERITY_ERROR,
                "missing_period",
                "The reporting period could not be read from the workbook. "
                "Please confirm the reporting dates before importing.",
                resolution="Set the reporting dates.",
            )
        )

    for row in rows:
        source_row = row.get("source_row")
        description = row.get("description") or ""
        row_id = row.get("row_id")
        duplicate_class = row.get("duplicate_class") or ""
        resolution = row.get("duplicate_resolution") or ""

        if duplicate_class in BLOCKING_DUPLICATE_CLASSES and not resolution:
            issues.append(
                _issue(
                    SEVERITY_ERROR,
                    "duplicate_unresolved",
                    f"Row {source_row} — Duplicate entry needs a decision: "
                    "use this row, ignore it, or map it to another activity.",
                    source_row=source_row,
                    activity=description,
                    row_id=row_id,
                    resolution="Choose how to treat this row.",
                )
            )

        if not row.get("include"):
            continue

        if not row.get("activity_id"):
            if row.get("unit_mismatch"):
                # A near-name hit was found but its unit contradicts the
                # workbook hint: never auto-match, tell the reviewer why.
                near = (row.get("candidates") or [{}])[0]
                issues.append(
                    _issue(
                        SEVERITY_ERROR,
                        "unit_mismatch",
                        f"Row {source_row} — The workbook unit ({row.get('unit_hint') or '—'}) "
                        f"differs from the suggested activity unit "
                        f"({near.get('unit_symbol') or '—'}). "
                        "Map this row to the correct activity or exclude it.",
                        source_row=source_row,
                        activity=description,
                        row_id=row_id,
                        resolution="Pick the matching activity, or exclude this row.",
                    )
                )
            else:
                issues.append(
                    _issue(
                        SEVERITY_ERROR,
                        "activity_unmatched",
                        f"Row {source_row} — This activity could not be matched to the selected project. "
                        "Please select the correct activity.",
                        source_row=source_row,
                        activity=description,
                        row_id=row_id,
                        resolution="Pick the matching activity, or exclude this row.",
                    )
                )
            continue

        if row.get("unit_mismatch"):
            issues.append(
                _issue(
                    SEVERITY_WARNING,
                    "unit_mismatch",
                    f"Row {source_row} — The workbook unit ({row.get('unit_hint') or '—'}) "
                    f"differs from the project activity unit ({row.get('unit_symbol') or '—'}). "
                    "Confirm this is the same activity.",
                    source_row=source_row,
                    activity=description,
                    row_id=row_id,
                    resolution="Map to a different activity if this is not the same work.",
                )
            )

        if row.get("scope_unresolved"):
            issues.append(
                _issue(
                    SEVERITY_ERROR,
                    "scope_unresolved",
                    f"Row {source_row} — Total scope could not be calculated. "
                    "Please enter or confirm the value.",
                    source_row=source_row,
                    activity=description,
                    row_id=row_id,
                    resolution="Enter the confirmed total scope in the review table.",
                )
            )

        # Over-completion against the workbook's own figures.
        scope = _as_decimal(row.get("total_scope"))
        cumulative = _as_decimal(row.get("calculated_cumulative"))
        if scope is not None and cumulative is not None and scope > 0 and cumulative > scope:
            issues.append(
                _issue(
                    SEVERITY_WARNING,
                    "over_completion",
                    f"Row {source_row} — Reported cumulative progress ({cumulative}) "
                    f"exceeds the total scope ({scope}). Review before importing.",
                    source_row=source_row,
                    activity=description,
                    row_id=row_id,
                    resolution="Correct the daily quantities or confirm over-completion.",
                )
            )

    # Day-level reporting status. Daily cells are indexed by week position,
    # so derive each selected date's index from the period start.
    if period_start is not None:
        for day_date in selected_dates:
            day_index = (day_date - period_start).days
            if day_index < 0 or day_index > 6:
                continue
            has_value = any(
                row.get("include")
                and day_index < len(row.get("daily") or [])
                and (row["daily"][day_index] or {}).get("value") is not None
                for row in rows
            )
            if not has_value:
                issues.append(
                    _issue(
                        SEVERITY_INFO,
                        "day_not_reported",
                        f"{day_date.strftime('%d %b %Y')} has no reported progress. "
                        "No report will be created for this date unless information is entered.",
                        cell=f"Day {day_index + 1}",
                        resolution="Enter values for this date or leave it unselected.",
                    )
                )

    # Opening balance reconciliation.
    if project is not None and period_start is not None:
        activity_ids = {
            row.get("activity_id")
            for row in rows
            if row.get("include") and row.get("activity_id")
        }
        activities = ProjectActivity.objects.filter(id__in=activity_ids).select_related("unit")
        for activity in activities:
            uploaded_opening = None
            source_row = None
            description = None
            for row in rows:
                if row.get("activity_id") == activity.id and row.get("include"):
                    uploaded_opening = _as_decimal(row.get("opening_cumulative"))
                    source_row = row.get("source_row")
                    description = row.get("description")
                    break
            if uploaded_opening is None:
                continue
            db_opening = expected_opening(project, activity, period_start)
            if uploaded_opening == db_opening:
                continue
            if db_opening == Decimal("0.000") and uploaded_opening > Decimal("0.000"):
                if user_can_initialize_opening:
                    issues.append(
                        _issue(
                            SEVERITY_INFO,
                            "opening_initialization",
                            f"Row {source_row} — {description or activity.activity_name}: "
                            f"an opening balance of {uploaded_opening} {activity.unit_symbol} "
                            f"will be recorded up to {(period_start - timedelta(days=1)).isoformat()}.",
                            source_row=source_row,
                            activity=description,
                            resolution="Confirm the import to record this opening balance.",
                        )
                    )
                else:
                    issues.append(
                        _issue(
                            SEVERITY_WARNING,
                            "opening_initialization_denied",
                            f"Row {source_row} — {description or activity.activity_name}: "
                            f"the workbook reports an opening balance of {uploaded_opening} "
                            f"{activity.unit_symbol} but the application has no recorded progress "
                            "before this week. Ask your reporting officer or administrator to "
                            "authorise the opening balance.",
                            source_row=source_row,
                            activity=description,
                            resolution="Continue without the opening balance or request authorisation.",
                        )
                    )
            else:
                issues.append(
                    _issue(
                        SEVERITY_WARNING,
                        "opening_mismatch",
                        f"Row {source_row} — {description or activity.activity_name}: the workbook "
                        f"opening cumulative ({uploaded_opening}) differs from the recorded progress "
                        f"({db_opening}). Existing records will not be changed.",
                        source_row=source_row,
                        activity=description,
                        resolution="Verify the historical quantities.",
                    )
                )

    return issues


def count_by_severity(issues: list[Issue]) -> dict:
    counts = {"error": 0, "warning": 0, "info": 0}
    for issue in issues:
        counts[issue.severity] = counts.get(issue.severity, 0) + 1
    return counts


def has_blocking_errors(issues: list[Issue]) -> bool:
    return any(issue.severity == SEVERITY_ERROR for issue in issues)


def _as_decimal(value) -> Optional[Decimal]:
    if value is None or value == "":
        return None
    try:
        return Decimal(str(value))
    except Exception:
        return None
