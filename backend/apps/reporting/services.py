"""Daily progress report services: row building, validation and persistence."""
from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Optional

from django.db import transaction
from django.utils import timezone

from apps.core.progress import (
    REPORTED_STATUSES,
    activity_stats_batch,
    completion_percent,
    progress_before,
)
from apps.projects.models import Project, ProjectActivity
from apps.reporting.models import (
    DailyProgressEntry,
    DailyProgressReport,
    EDITABLE_REPORT_STATUSES,
)


class ReportValidationError(Exception):
    def __init__(self, message, field_errors=None):
        super().__init__(message)
        self.message = message
        self.field_errors = field_errors or {}


def _parse_date(value) -> date:
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    try:
        return datetime.strptime(str(value), "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise ReportValidationError("Reporting date must be in YYYY-MM-DD format.")


def _to_decimal(value, field: str) -> Optional[Decimal]:
    if value is None or value == "":
        return None
    try:
        number = Decimal(str(value))
    except (InvalidOperation, TypeError):
        raise ReportValidationError(f"{field} must be a number.", {field: "Not a valid number."})
    if number < 0:
        raise ReportValidationError(
            f"{field} cannot be negative.", {field: "Negative quantities are not allowed."}
        )
    return number


def build_rows(project: Project, reporting_date: date, entries_by_activity=None) -> list[dict]:
    """Build the spreadsheet-style rows for one project on one reporting date."""
    activities = list(project.activities.select_related("unit").filter(is_active=True).order_by(
        "display_order", "activity_code"
    ))
    entries_by_activity = entries_by_activity or {}
    rows = []
    for activity in activities:
        entry = entries_by_activity.get(activity.id)
        planned = activity.total_quantity or Decimal("0")
        opening = activity.opening_completed or Decimal("0")
        previously = progress_before(activity, reporting_date)
        pending = progress_before(activity, reporting_date, statuses=REPORTED_STATUSES) - previously
        entered = entry.quantity_completed if entry is not None else None
        today_value = entered if entered is not None else Decimal("0")
        cumulative = previously + today_value
        remaining = planned - cumulative
        rows.append(
            {
                "activity_id": activity.id,
                "activity_code": activity.activity_code,
                "activity_name": activity.activity_name,
                "unit_code": activity.unit.code,
                "unit_symbol": activity.unit.symbol or activity.unit.code,
                "total_quantity": float(planned),
                "opening_completed": float(opening),
                "previously_completed": float(previously),
                "pending_quantity": float(pending),
                "entered_quantity": float(entered) if entered is not None else None,
                "manpower": entry.manpower if entry is not None else None,
                "entry_remarks": entry.remarks if entry is not None else "",
                "cumulative_completed": float(cumulative),
                "remaining_quantity": float(remaining),
                "completion_percent": float(completion_percent(cumulative, planned))
                if completion_percent(cumulative, planned) is not None
                else None,
                "over_completed": remaining < 0,
                "target_date": activity.target_date.isoformat() if activity.target_date else None,
                "activity_status": activity.status,
            }
        )
    return rows


def validate_entries(project: Project, reporting_date: date, raw_entries: list, allow_over_completion: bool = False):
    """Validate and normalise submitted entries.

    Returns a list of dicts: {activity, quantity, manpower, remarks}.
    """
    if raw_entries is None:
        raw_entries = []
    if not isinstance(raw_entries, list):
        raise ReportValidationError("entries must be a list.")

    activity_ids = set(
        project.activities.filter(is_active=True).values_list("id", flat=True)
    )
    seen = set()
    cleaned = []
    field_errors = {}
    for index, item in enumerate(raw_entries):
        if not isinstance(item, dict):
            raise ReportValidationError("Each entry must be an object.")
        activity_id = item.get("activity_id") or item.get("activity")
        try:
            activity_id = int(activity_id)
        except (TypeError, ValueError):
            raise ReportValidationError("Each entry requires a numeric activity_id.")
        if activity_id not in activity_ids:
            field_errors[f"entries.{index}.activity_id"] = "Activity does not belong to this project."
            continue
        if activity_id in seen:
            field_errors[f"entries.{index}.activity_id"] = "Duplicate activity in payload."
            continue
        seen.add(activity_id)

        quantity = _to_decimal(item.get("quantity_completed", item.get("quantity")), "quantity_completed")
        manpower_raw = item.get("manpower")
        manpower = None
        if manpower_raw not in (None, ""):
            try:
                manpower = int(manpower_raw)
            except (TypeError, ValueError):
                raise ReportValidationError("Manpower must be a whole number.")
            if manpower < 0:
                raise ReportValidationError("Manpower cannot be negative.")
        remarks = str(item.get("remarks") or "")[:500]
        if quantity is None and manpower is None and not remarks:
            # Explicitly blank rows are ignored rather than stored as zero.
            continue
        cleaned.append(
            {"activity_id": activity_id, "quantity": quantity, "manpower": manpower, "remarks": remarks}
        )

    if field_errors:
        raise ReportValidationError("Some entries are invalid.", field_errors)

    # Over-completion check against previously completed quantities.
    if cleaned:
        activity_map = {
            a.id: a
            for a in project.activities.filter(id__in=[c["activity_id"] for c in cleaned]).select_related(
                "unit"
            )
        }
        over = []
        for item in cleaned:
            activity = activity_map.get(item["activity_id"])
            if activity is None or item["quantity"] is None:
                continue
            planned = activity.total_quantity or Decimal("0")
            previously = progress_before(activity, reporting_date, statuses=REPORTED_STATUSES)
            cumulative = previously + item["quantity"]
            if planned > 0 and cumulative > planned:
                over.append(
                    {
                        "activity_id": activity.id,
                        "activity_code": activity.activity_code,
                        "planned": float(planned),
                        "cumulative": float(cumulative),
                        "excess": float(cumulative - planned),
                        "unit": activity.unit.symbol or activity.unit.code,
                    }
                )
        if over and not allow_over_completion:
            raise ReportValidationError(
                "Reported quantity exceeds the planned scope for one or more activities. "
                "Review the entries, or confirm over-completion to save anyway.",
                {"over_completion": over},
            )
    return cleaned


@transaction.atomic
def save_report(
    *,
    project: Project,
    reporting_date: date,
    entries: list,
    status: str = "draft",
    railway_site_supervisor: str = "",
    agency_site_supervisor: str = "",
    general_remarks: str = "",
    constraints: str = "",
    contractor_id=None,
    submitted_by=None,
    allow_over_completion: bool = False,
    report: Optional[DailyProgressReport] = None,
    submitted_at=None,
) -> DailyProgressReport:
    cleaned = validate_entries(project, reporting_date, entries, allow_over_completion)

    if report is None:
        report, created = DailyProgressReport.objects.get_or_create(
            project=project,
            reporting_date=reporting_date,
            defaults={
                "status": status,
                "railway_site_supervisor": railway_site_supervisor or project.railway_site_supervisor,
                "agency_site_supervisor": agency_site_supervisor or project.agency_site_supervisor,
                "general_remarks": general_remarks,
                "constraints": constraints,
                "contractor_id": contractor_id or (project.contractor_id),
                "submitted_by": submitted_by,
                "submitted_at": submitted_at,
            },
        )
        if not created:
            raise ReportValidationError(
                f"A report for this date already exists with status '{report.get_status_display()}'."
            )
    else:
        if report.status not in EDITABLE_REPORT_STATUSES and status in EDITABLE_REPORT_STATUSES:
            raise ReportValidationError(
                f"Report in status '{report.get_status_display()}' cannot be reopened."
            )
        report.status = status
        report.railway_site_supervisor = railway_site_supervisor or report.railway_site_supervisor
        report.agency_site_supervisor = agency_site_supervisor or report.agency_site_supervisor
        report.general_remarks = general_remarks or report.general_remarks
        report.constraints = constraints or report.constraints
        if contractor_id is not None:
            report.contractor_id = contractor_id
        if submitted_by is not None:
            report.submitted_by = submitted_by
        if submitted_at is not None:
            report.submitted_at = submitted_at
        report.save()

    existing = {e.activity_id: e for e in report.entries.all()}
    keep_ids = set()
    for item in cleaned:
        keep_ids.add(item["activity_id"])
        entry = existing.get(item["activity_id"])
        if entry is None:
            DailyProgressEntry.objects.create(
                report=report,
                activity_id=item["activity_id"],
                quantity_completed=item["quantity"],
                manpower=item["manpower"],
                remarks=item["remarks"],
            )
        else:
            entry.quantity_completed = item["quantity"]
            entry.manpower = item["manpower"]
            entry.remarks = item["remarks"]
            entry.save()
    # Remove rows the user cleared explicitly (quantity, manpower and remarks blank).
    for activity_id, entry in existing.items():
        if activity_id not in keep_ids:
            entry.delete()
    return report


def report_payload(report: DailyProgressReport) -> dict:
    project = report.project
    entries = {e.activity_id: e for e in report.entries.all()}
    rows = build_rows(project, report.reporting_date, entries)
    return {
        "report": {
            "id": report.id,
            "project": project.id,
            "project_code": project.project_code,
            "project_name": project.project_name,
            "division": project.division_id,
            "division_name": project.division.name,
            "division_code": project.division.code,
            "reporting_date": report.reporting_date.isoformat(),
            "status": report.status,
            "status_label": report.get_status_display(),
            'reviewer_remark': report.reviewer_remark,
            "railway_site_supervisor": report.railway_site_supervisor,
            "agency_site_supervisor": report.agency_site_supervisor,
            "contractor": report.contractor_id,
            "contractor_name": report.contractor.agency_name if report.contractor_id else None,
            "general_remarks": report.general_remarks,
            "constraints": report.constraints,
            "submitted_by": report.submitted_by.username if report.submitted_by_id else None,
            "submitted_at": report.submitted_at.isoformat() if report.submitted_at else None,
            "is_editable": report.is_editable,
            "created_at": report.created_at.isoformat(),
            "updated_at": report.updated_at.isoformat(),
        },
        "rows": rows,
        "summary": _summary(rows),
    }


def blank_report_payload(project: Project, reporting_date: date) -> dict:
    rows = build_rows(project, reporting_date, {})
    return {
        "report": None,
        "project": {
            "id": project.id,
            "project_code": project.project_code,
            "project_name": project.project_name,
            "division": project.division_id,
            "division_name": project.division.name,
            "division_code": project.division.code,
            "railway_site_supervisor": project.railway_site_supervisor,
            "agency_site_supervisor": project.agency_site_supervisor,
            "contractor": project.contractor_id,
            "contractor_name": project.contractor.agency_name if project.contractor_id else None,
        },
        "reporting_date": reporting_date.isoformat(),
        "rows": rows,
        "summary": _summary(rows),
    }


def _summary(rows: list[dict]) -> dict:
    entered = [r for r in rows if r["entered_quantity"] is not None]
    return {
        "activities": len(rows),
        "activities_entered": len(entered),
        "total_manpower": sum(r["manpower"] or 0 for r in rows),
        "over_completed_rows": sum(1 for r in rows if r["over_completed"]),
    }
