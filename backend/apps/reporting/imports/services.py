"""Excel import orchestration: preview, corrections, confirmation.

Separation of concerns (see docs/EXCEL_IMPORT.md):

1. parsing      — ``templates/*`` (pure functions, no database access)
2. normalisation— extract payload stored on ``ExcelImportBatch``
3. matching     — ``matching.py``
4. validation   — ``validation.py``
5. reconciliation — ``reconciliation.py``
6. confirmation — ``confirm_import`` (single transaction, idempotent)

Nothing in this module trusts client-calculated totals: every derived
quantity is recomputed on the backend from the stored extract plus the
authorised corrections.
"""
from __future__ import annotations

import hashlib
import re
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Optional

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.accounts import access
from apps.accounts.permissions import (
    DPR_CREATE,
    DPR_SUBMIT,
    EXCEL_IMPORT_CONFIRM,
    EXCEL_IMPORT_INITIALIZE_OPENING,
    EXCEL_IMPORT_PREVIEW,
    EXCEL_IMPORT_UPLOAD,
    EXCEL_IMPORT_VIEW_OWN_HISTORY,
    EXCEL_IMPORT_VIEW_SCOPED_HISTORY,
)
from apps.projects.audit import log_audit
from apps.projects.models import Project, ProjectActivity
from apps.reporting.imports import matching, registry, validation as validation_mod
from apps.reporting.imports.base import (
    ExtractedWorkbook,
    Issue,
    SEVERITY_ERROR,
    WorkbookRejected,
    normalize_description,
    to_decimal,
)
from apps.reporting.imports.reconciliation import (
    STATUS_CONFLICT,
    STATUS_MISSING,
    reconcile,
)
from apps.reporting.models import (
    DailyProgressReport,
    EDITABLE_REPORT_STATUSES,
    ExcelActivityMapping,
    ExcelImportBatch,
)
from apps.reporting.services import ReportValidationError, save_report

QUANT = Decimal("0.001")
EXCEL_DATE_FORMAT = "%Y-%m-%d"


class ImportRejected(Exception):
    def __init__(self, message: str, code: str = "validation_error", fields: Optional[dict] = None):
        super().__init__(message)
        self.message = message
        self.code = code
        self.fields = fields or {}


# --------------------------------------------------------------------------
# File security
# --------------------------------------------------------------------------
ALLOWED_EXTENSIONS = {".xlsx"}
BLOCKED_EXTENSIONS = {".xls", ".xlsm", ".xlsb", ".csv", ".ods", ".zip"}


def check_upload(file) -> bytes:
    """Validate extension/size and return the raw bytes."""
    name = (getattr(file, "name", "") or "").lower()
    if any(name.endswith(ext) for ext in BLOCKED_EXTENSIONS):
        if name.endswith(".xlsm"):
            raise ImportRejected(
                "Macro-enabled workbooks are not supported. Please save as .xlsx and try again.",
                "unsupported_format",
            )
        raise ImportRejected(
            "Unsupported file format. Please upload an .xlsx Excel workbook.",
            "unsupported_format",
        )
    if not any(name.endswith(ext) for ext in ALLOWED_EXTENSIONS):
        raise ImportRejected(
            "Unsupported file format. Please upload an .xlsx Excel workbook.",
            "unsupported_format",
        )
    max_bytes = getattr(settings, "EXCEL_IMPORT_MAX_BYTES", 3 * 1024 * 1024)
    data = file.read()
    if len(data) == 0:
        raise ImportRejected("The uploaded file is empty.", "empty_file")
    if len(data) > max_bytes:
        limit_mb = round(max_bytes / (1024 * 1024), 1)
        raise ImportRejected(
            f"This file is larger than the {limit_mb} MB limit. "
            "Remove unused sheets or contact your administrator.",
            "file_too_large",
        )
    return data


def _fingerprint(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


# --------------------------------------------------------------------------
# Extract <-> JSON helpers
# --------------------------------------------------------------------------
def _decimal_str(value) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, Decimal):
        return format(value.normalize(), "f")
    number = to_decimal(value)
    return format(number.normalize(), "f") if number is not None else None


def _parse_decimal(value, field: str = "value") -> Optional[Decimal]:
    if value is None or value == "":
        return None
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        raise ImportRejected(f"{field} must be a number.", "invalid_number")
    if number < 0:
        raise ImportRejected(f"{field} cannot be negative.", "negative_value")
    return number.quantize(QUANT)


def extract_to_payload(workbook: ExtractedWorkbook) -> dict:
    return {
        "template_code": workbook.template_code,
        "template_version": workbook.template_version,
        "worksheet": workbook.worksheet,
        "title": workbook.title,
        "project_identifier": workbook.project_identifier,
        "project_category": workbook.project_category,
        "period": {
            "start": workbook.period.start.isoformat() if workbook.period.start else None,
            "end": workbook.period.end.isoformat() if workbook.period.end else None,
            "reference_date": (
                workbook.period.reference_date.isoformat() if workbook.period.reference_date else None
            ),
            "previous_cumulative_date": (
                workbook.period.previous_cumulative_date.isoformat()
                if workbook.period.previous_cumulative_date
                else None
            ),
            "cumulative_header_date": (
                workbook.period.cumulative_header_date.isoformat()
                if workbook.period.cumulative_header_date
                else None
            ),
            "period_raw": workbook.period.period_raw,
            "days": [
                {"index": d.index, "date": d.date.isoformat() if d.date else None, "column": d.column}
                for d in workbook.period.days
            ],
        },
        "rows": [
            {
                "row_id": row.row_id,
                "source_row": row.source_row,
                "serial": row.serial,
                "description": row.description,
                "normalized_description": row.normalized_description,
                "unit_hint": row.unit_hint,
                "total_scope": _decimal_str(row.total_scope),
                "scope_unresolved": row.scope_unresolved,
                "opening_cumulative": _decimal_str(row.opening_cumulative),
                "daily": [_decimal_str(v) for v in row.daily],
                "reported_total": _decimal_str(row.reported_total),
                "reported_cumulative": _decimal_str(row.reported_cumulative),
                "reported_balance": _decimal_str(row.reported_balance),
                "tdc_date": row.tdc_date.isoformat() if row.tdc_date else None,
                "tdc_text": row.tdc_text,
                "remarks": row.remarks,
                "duplicate_class": row.duplicate_class,
                "duplicate_with_rows": row.duplicate_with_rows,
            }
            for row in workbook.rows
        ],
        "manpower": [
            {"label": m.label, "category": m.category, "values": m.values}
            for m in workbook.manpower
        ],
        "agency": {
            "fields": dict(workbook.agency.fields),
            "parsed": dict(workbook.agency.parsed),
        },
        "issues": [issue.as_dict() for issue in workbook.issues],
    }


def default_corrections(extract: dict) -> dict:
    """Initial corrections: all non-duplicate-blocked rows included."""
    rows = {}
    for row in extract["rows"]:
        resolution = ""
        include = True
        duplicate_class = row.get("duplicate_class") or ""
        if duplicate_class == "exact":
            # Identical later occurrence: default to ignoring, visible in review.
            resolution = "ignore"
            include = False
        elif duplicate_class in ("serial_conflict", "quantity_conflict", "incomplete"):
            resolution = ""
            include = True  # must be resolved before import
        rows[row["row_id"]] = {
            "include": include,
            "activity_id": None,
            "duplicate_resolution": resolution,
        }
    # Default: select only days that carry at least one reported value.
    period_days = extract["period"]["days"]
    selected = []
    for day in period_days:
        index = day["index"] - 1
        if any(
            index < len(r.get("daily") or []) and r["daily"][index] is not None
            for r in extract["rows"]
        ):
            selected.append(day["date"])
    return {
        "project_id": None,
        "selected_dates": selected,
        "rows": rows,
        "day_values": {},  # {date: {row_id: value|null}} explicit day edits reserved
        "agency": {},
        "manpower": {},
        "conflict_resolutions": {},  # {"activity_id|date": "keep_existing"}
        "initialize_opening": False,
    }


# --------------------------------------------------------------------------
# Preview assembly
# --------------------------------------------------------------------------
def _visible_projects(user, code=DPR_CREATE) -> list[Project]:
    profile = access.profile_of(user)
    ids = access.visible_project_ids(profile, code)
    qs = Project.objects.select_related("division", "contractor").order_by("project_code")
    if ids is None:
        return list(qs)
    return list(qs.filter(pk__in=ids))


def _saved_mappings(project: Optional[Project]) -> dict[str, int]:
    if project is None:
        return {}
    return {
        mapping.source_key: mapping.activity_id
        for mapping in ExcelActivityMapping.objects.filter(project=project)
    }


def build_result(batch: ExcelImportBatch, user) -> dict:
    """Recompute the full preview payload from stored extract + corrections."""
    extract = batch.payload.get("extract") or {}
    corrections = batch.payload.get("corrections") or default_corrections(extract)
    profile = access.profile_of(user)

    # --- project resolution -------------------------------------------------
    candidates = _visible_projects(user, DPR_CREATE)
    candidate_ids = {p.id for p in candidates}
    project = None
    project_method = "no_match"
    project_candidates: list[dict] = []
    chosen_id = corrections.get("project_id")
    if chosen_id:
        project = next((p for p in candidates if p.id == chosen_id), None)
        if project is None:
            # Out-of-scope project: indistinguishable from missing.
            project_method = "no_match"
            corrections["project_id"] = None
        else:
            project_method = "selected"
    if project is None:
        project, project_method, project_candidates = matching.match_project(
            extract.get("project_identifier") or "", candidates
        )
        if project is not None:
            corrections["project_id"] = project.id

    # --- rows with corrections applied -------------------------------------
    corrections_rows = corrections.get("rows") or {}
    working_rows: list[dict] = []
    for raw in extract.get("rows") or []:
        correction = corrections_rows.get(raw["row_id"]) or {}
        daily_values = list(raw.get("daily") or [None] * 7)
        overrides = correction.get("daily")
        if isinstance(overrides, dict):
            for key, value in overrides.items():
                try:
                    index = int(key)
                except (TypeError, ValueError):
                    continue
                if 0 <= index < 7:
                    daily_values[index] = value
        row = {
            "row_id": raw["row_id"],
            "source_row": raw.get("source_row"),
            "serial": raw.get("serial"),
            "description": raw.get("description"),
            "normalized_description": raw.get("normalized_description")
            or normalize_description(raw.get("description") or ""),
            "unit_hint": raw.get("unit_hint") or "",
            "include": bool(correction.get("include", True)),
            "duplicate_class": raw.get("duplicate_class") or "",
            "duplicate_resolution": correction.get("duplicate_resolution") or "",
            "duplicate_with_rows": raw.get("duplicate_with_rows") or [],
            "total_scope": correction.get("total_scope", raw.get("total_scope")),
            "scope_unresolved": bool(raw.get("scope_unresolved"))
            and correction.get("total_scope") in (None, ""),
            "opening_cumulative": correction.get(
                "opening_cumulative", raw.get("opening_cumulative")
            ),
            "daily_values": daily_values,
            "reported_total": raw.get("reported_total"),
            "reported_cumulative": raw.get("reported_cumulative"),
            "reported_balance": raw.get("reported_balance"),
            "tdc_date": raw.get("tdc_date"),
            "tdc_text": raw.get("tdc_text") or "",
            "remarks": correction.get("remarks", raw.get("remarks") or ""),
            "remarks_edited": "remarks" in correction,
        }
        working_rows.append(row)

    # --- activity matching --------------------------------------------------
    extracted_objects = []
    for row in working_rows:
        holder = type("Row", (), {})()
        holder.row_id = row["row_id"]
        holder.normalized_description = row["normalized_description"]
        holder.unit_hint = row["unit_hint"]
        extracted_objects.append(holder)

    match_map = matching.match_activities(
        extracted_objects, project, _saved_mappings(project)
    )
    for row in working_rows:
        info = match_map.get(row["row_id"]) or {}
        row.update(
            activity_id=info.get("activity_id"),
            activity_code=info.get("activity_code"),
            activity_name=info.get("activity_name"),
            unit_symbol=info.get("unit_symbol"),
            match_status=info.get("match_status", "unmatched"),
            candidates=info.get("candidates") or [],
            unit_mismatch=bool(info.get("unit_mismatch")),
        )
        # An explicit correction mapping always wins.
        correction = corrections_rows.get(row["row_id"]) or {}
        if correction.get("activity_id"):
            row["activity_id"] = correction["activity_id"]
            row["match_status"] = "manual"

    # --- period / days ------------------------------------------------------
    period = extract.get("period") or {}
    period_start = _as_date(period.get("start"))
    all_dates = [_as_date(d.get("date")) for d in period.get("days") or []]
    selected_iso = set(corrections.get("selected_dates") or [])
    days_payload = []
    for day in period.get("days") or []:
        day_date = _as_date(day.get("date"))
        index = day["index"] - 1
        reported = any(
            index < len(r["daily_values"]) and r["daily_values"][index] is not None
            for r in working_rows
        )
        days_payload.append(
            {
                "index": day["index"],
                "date": day.get("date"),
                "column": day.get("column"),
                "reported": reported,
                "selected": bool(day.get("date") in selected_iso),
            }
        )
    selected_dates = [d for d in all_dates if d and d.isoformat() in selected_iso]

    # --- derived row calculations ------------------------------------------
    for row in working_rows:
        scope = _as_decimal(row.get("total_scope"))
        opening = _as_decimal(row.get("opening_cumulative"))
        daily = [_as_decimal(v) for v in row["daily_values"]]
        weekly_total = sum((v for v in daily if v is not None), Decimal("0")).quantize(QUANT)
        cumulative = (opening or Decimal("0")) + weekly_total
        balance = (scope - cumulative) if scope is not None else None
        row["daily"] = [
            {
                "index": index + 1,
                "date": days_payload[index]["date"] if index < len(days_payload) else None,
                "value": _decimal_str(value),
                "reported": value is not None,
            }
            for index, value in enumerate(daily)
        ]
        row["weekly_total"] = _decimal_str(weekly_total)
        row["calculated_cumulative"] = _decimal_str(cumulative)
        row["calculated_balance"] = _decimal_str(balance)

    # --- validation ---------------------------------------------------------
    parser_issues = [
        Issue(
            severity=i.get("severity", "info"),
            code=i.get("code", ""),
            message=i.get("message", ""),
            source_row=i.get("source_row"),
            cell=i.get("cell"),
            activity=i.get("activity"),
            row_id=i.get("row_id"),
            resolution=i.get("resolution", ""),
        )
        for i in extract.get("issues") or []
    ]
    workbook_view = ExtractedWorkbook(
        template_code=extract.get("template_code", ""),
        template_version=extract.get("template_version", ""),
        worksheet=extract.get("worksheet", ""),
        title=extract.get("title", ""),
        project_identifier=extract.get("project_identifier", ""),
        issues=parser_issues,
    )
    user_can_initialize = bool(project) and access.can(
        profile, EXCEL_IMPORT_INITIALIZE_OPENING, project=project
    )
    issues = validation_mod.validate_preview(
        workbook=workbook_view,
        project=project,
        project_match_method=project_method,
        rows=working_rows,
        period_start=period_start,
        selected_dates=selected_dates,
        user_can_initialize_opening=user_can_initialize,
    )

    # --- reconciliation -----------------------------------------------------
    comparisons: list[dict] = []
    existing_reports: list[dict] = []
    week_dates = [d for d in all_dates if d]
    if project is not None and selected_dates and week_dates:
        # Daily cell values are indexed by week position, so reconcile against
        # the full week and then keep only the dates selected for import.
        comparisons, stats = reconcile(
            project=project,
            start=week_dates[0],
            dates=week_dates,
            rows=working_rows,
            user=user,
        )
        selected_set = set(selected_dates)
        comparisons = [
            item for item in comparisons if _as_date(item.get("date")) in selected_set
        ]
        existing_reports = [
            item
            for item in (stats.get("existing_reports") or [])
            if _as_date(item.get("date")) in selected_set
        ]
        # Conflicts become blocking errors unless explicitly resolved.
        resolutions = corrections.get("conflict_resolutions") or {}
        for item in comparisons:
            if item["status"] != STATUS_CONFLICT:
                continue
            key = f"{item['activity_id']}|{item['date']}"
            resolution = resolutions.get(key)
            if resolution == "keep_existing":
                item["action"] = "keep_existing"
                item["status"] = STATUS_MISSING
                continue
            report_label = item.get("report_status") or "existing"
            issues.append(
                Issue(
                    severity=SEVERITY_ERROR,
                    code="report_conflict",
                    message=(
                        f"{item['activity_name']} · {item['date']}: the uploaded quantity "
                        f"({item['uploaded']}) differs from the existing record "
                        f"({item['existing']}) in a report that cannot be changed "
                        f"({report_label})."
                    ),
                    source_row=item.get("source_row"),
                    activity=item["activity_name"],
                    row_id=item.get("row_id"),
                    resolution=(
                        "Keep the existing value, exclude the row, or unselect this date."
                    ),
                )
            )

    # --- conflict resolution options for the client -------------------------
    conflict_options = [
        {
            "key": f"{item['activity_id']}|{item['date']}",
            "activity_name": item["activity_name"],
            "date": item["date"],
            "existing": item["existing"],
            "uploaded": item["uploaded"],
            "report_status": item["report_status"],
        }
        for item in comparisons
        if item["status"] == STATUS_CONFLICT
    ]

    # --- row status markers -------------------------------------------------
    errors_by_row: dict[str, int] = {}
    warnings_by_row: dict[str, int] = {}
    for issue in issues:
        if not issue.row_id:
            continue
        if issue.severity == SEVERITY_ERROR:
            errors_by_row[issue.row_id] = errors_by_row.get(issue.row_id, 0) + 1
        elif issue.severity == "warning":
            warnings_by_row[issue.row_id] = warnings_by_row.get(issue.row_id, 0) + 1

    rows_payload = []
    for row in working_rows:
        row.pop("daily_values", None)
        row.pop("remarks_edited", None)
        row.pop("reported_total", None)
        row.pop("reported_cumulative", None)
        row.pop("reported_balance", None)
        if errors_by_row.get(row["row_id"]):
            row["status"] = "error"
        elif warnings_by_row.get(row["row_id"]):
            row["status"] = "warning"
        else:
            row["status"] = "ok"
        rows_payload.append(row)

    # --- manpower with corrections -----------------------------------------
    manpower_payload = []
    for entry in extract.get("manpower") or []:
        overrides = (corrections.get("manpower") or {}).get(entry["category"]) or {}
        values = list(entry.get("values") or [None] * 7)
        for key, value in overrides.items():
            try:
                index = int(key)
            except (TypeError, ValueError):
                continue
            if 0 <= index < 7:
                values[index] = value
        manpower_payload.append(
            {
                "label": entry.get("label"),
                "category": entry.get("category"),
                "values": values,
            }
        )

    # --- agency with corrections -------------------------------------------
    agency = dict(extract.get("agency") or {})
    fields = dict(agency.get("fields") or {})
    parsed = dict(agency.get("parsed") or {})
    for key, value in (corrections.get("agency") or {}).items():
        fields[key] = value
        parsed[key] = _split_name_phone(value)
    agency = {"fields": fields, "parsed": parsed}

    matched_count = sum(1 for r in working_rows if r.get("activity_id"))
    # "Additional rows": repeats of a serial number beyond its first occurrence,
    # plus rows whose quantities conflict — the rows a reviewer must look at.
    seen_serials: set[str] = set()
    additional_rows = 0
    for row in working_rows:
        serial = row.get("serial") or ""
        if serial and serial in seen_serials:
            additional_rows += 1
        elif serial:
            seen_serials.add(serial)
        elif (row.get("duplicate_class") or "") in validation_mod.BLOCKING_DUPLICATE_CLASSES:
            additional_rows += 1

    # Two included rows mapping to the same activity: identical values are
    # de-duplicated at import time; differing values block confirmation.
    by_activity: dict[int, list[dict]] = {}
    for row in working_rows:
        if row.get("include") and row.get("activity_id"):
            by_activity.setdefault(row["activity_id"], []).append(row)
    for activity_id, group in by_activity.items():
        if len(group) < 2:
            continue
        signatures = {
            tuple(v.get("value") for v in r.get("daily") or []) for r in group
        }
        if len(signatures) > 1:
            first, second = group[0], group[1]
            issues.append(
                Issue(
                    severity=SEVERITY_ERROR,
                    code="same_activity_conflict",
                    message=(
                        f"Rows {first.get('source_row')} and {second.get('source_row')} both map to "
                        f"the activity “{first.get('activity_name') or activity_id}” with different "
                        "quantities. Exclude one row or correct the values."
                    ),
                    source_row=second.get("source_row"),
                    activity=second.get("description"),
                    row_id=second.get("row_id"),
                    resolution="Exclude one of the rows or make the quantities identical.",
                )
            )

    counts = validation_mod.count_by_severity(issues)
    days_with_entries = sum(1 for d in days_payload if d["reported"])
    return {
        "batch": _batch_dict(batch),
        "template": {
            "code": extract.get("template_code"),
            "version": extract.get("template_version"),
            "worksheet": extract.get("worksheet"),
            "title": extract.get("title"),
            "project_identifier": extract.get("project_identifier"),
            "filename": batch.original_filename,
        },
        "project": _project_dict(project) if project else None,
        "project_match_method": project_method,
        "project_candidates": project_candidates,
        "period": {
            "start": period.get("start"),
            "end": period.get("end"),
            "reference_date": period.get("reference_date"),
            "previous_cumulative_date": period.get("previous_cumulative_date"),
            "cumulative_header_date": period.get("cumulative_header_date"),
            "period_raw": period.get("period_raw"),
            "days": days_payload,
        },
        "summary": {
            "activities": len(working_rows),
            "activities_matched": matched_count,
            "days_with_entries": days_with_entries,
            "days_total": len(days_payload),
            "days_selected": len(selected_dates),
            "manpower_categories": len(manpower_payload),
            "additional_rows": additional_rows,
            "errors": counts.get("error", 0),
            "warnings": counts.get("warning", 0),
            "info": counts.get("info", 0),
        },
        "rows": rows_payload,
        "manpower": manpower_payload,
        "agency": agency,
        "issues": [issue.as_dict() for issue in issues],
        "reconciliation": comparisons,
        "conflict_options": conflict_options,
        "existing_reports": existing_reports,
        "activity_candidates": matching.candidate_activities(project) if project else [],
        "can_confirm": project is not None
        and access.can(profile, EXCEL_IMPORT_CONFIRM, project=project)
        and access.can(profile, DPR_CREATE, project=project)
        and counts.get("error", 0) == 0,
        "can_initialize_opening": user_can_initialize,
    }


def _batch_dict(batch: ExcelImportBatch) -> dict:
    return {
        "id": batch.id,
        "status": batch.status,
        "status_label": batch.get_status_display(),
        "filename": batch.original_filename,
        "worksheet": batch.worksheet_name,
        "fingerprint": batch.fingerprint,
        "template_code": batch.template_code,
        "template_version": batch.template_version,
        "reporting_start": batch.reporting_start.isoformat() if batch.reporting_start else None,
        "reporting_end": batch.reporting_end.isoformat() if batch.reporting_end else None,
        "uploaded_at": batch.uploaded_at.isoformat() if batch.uploaded_at else None,
        "confirmed_at": batch.confirmed_at.isoformat() if batch.confirmed_at else None,
        "total_detected_rows": batch.total_detected_rows,
        "imported_rows": batch.imported_rows,
        "skipped_rows": batch.skipped_rows,
        "warning_count": batch.warning_count,
        "error_count": batch.error_count,
        "linked_report_ids": batch.linked_report_ids,
        "uploaded_by": batch.uploaded_by.username,
        "project": batch.project_id,
    }


def _project_dict(project: Project) -> dict:
    return {
        "id": project.id,
        "project_code": project.project_code,
        "project_name": project.project_name,
        "division": project.division_id,
        "division_name": project.division.name,
        "division_code": project.division.code,
        "section_name": project.section_name,
    }


def _as_date(value) -> Optional[date]:
    if not value:
        return None
    if isinstance(value, date):
        return value
    try:
        return datetime.strptime(str(value), EXCEL_DATE_FORMAT).date()
    except ValueError:
        return None


def _as_decimal(value) -> Optional[Decimal]:
    if value is None or value == "":
        return None
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None


def _split_name_phone(raw: str) -> dict:
    text = (raw or "").strip()
    if not text:
        return {"name": "", "phone": ""}
    match = re.match(r"^(.*?)\s*[-–—]\s*([+\d][\d\s-]{7,})\s*$", text)
    if match:
        return {
            "name": match.group(1).strip(" ,-–—"),
            "phone": re.sub(r"\s+", "", match.group(2)),
        }
    return {"name": text, "phone": ""}


# --------------------------------------------------------------------------
# Lifecycle
# --------------------------------------------------------------------------
def _require_permission(user, code: str, project: Optional[Project] = None):
    profile = access.profile_of(user)
    if not access.can_any(profile, code):
        raise PermissionDenied("You do not have permission to perform this action.")
    if project is not None and not access.can(profile, DPR_CREATE, project=project):
        # Out of jurisdiction is indistinguishable from a missing project.
        raise ImportRejected("Project not found.", "project_not_found")


def create_preview(*, user, file, project_id=None) -> dict:
    _require_permission(user, EXCEL_IMPORT_UPLOAD)
    profile = access.profile_of(user)
    if not access.can_any(profile, EXCEL_IMPORT_UPLOAD) or not access.can_any(profile, EXCEL_IMPORT_PREVIEW):
        raise PermissionDenied("You do not have permission to perform this action.")
    if not access.can_any(profile, DPR_CREATE):
        raise PermissionDenied(
            "Excel upload requires daily progress reporting permission on an assigned project."
        )

    data = check_upload(file)
    try:
        workbook = registry.parse(data)
    except WorkbookRejected as exc:
        raise ImportRejected(exc.message, exc.code)

    extract = extract_to_payload(workbook)
    corrections = default_corrections(extract)

    chosen = None
    if project_id:
        chosen = next((p for p in _visible_projects(user, DPR_CREATE) if p.id == project_id), None)
        if chosen is None:
            raise ImportRejected("Project not found.", "project_not_found")
        corrections["project_id"] = chosen.id
        # Warn when the workbook identifier disagrees with the selected project.
        identifier = (extract.get("project_identifier") or "").strip()
        if identifier:
            lowered = identifier.lower()
            haystacks = [
                chosen.project_code.lower(),
                chosen.project_name.lower(),
                (chosen.section_name or "").lower(),
            ]
            if not any(lowered in h or h in lowered for h in haystacks if h):
                extract["issues"].append(
                    {
                        "severity": "warning",
                        "code": "project_mismatch",
                        "message": (
                            f"The workbook heading refers to “{identifier}”, which does not "
                            f"match the selected project {chosen.project_code}. "
                            "Please confirm the project."
                        ),
                        "cell": "A1",
                        "resolution": "Confirm or change the project before importing.",
                        "row_id": None,
                        "source_row": None,
                        "activity": None,
                    }
                )

    period = extract.get("period") or {}
    batch = ExcelImportBatch.objects.create(
        uploaded_by=user,
        project=chosen,
        original_filename=(getattr(file, "name", "") or "workbook.xlsx")[:255],
        worksheet_name=extract.get("worksheet") or "",
        fingerprint=_fingerprint(data),
        template_code=extract.get("template_code") or "",
        template_version=extract.get("template_version") or "",
        reporting_start=_as_date(period.get("start")),
        reporting_end=_as_date(period.get("end")),
        status="awaiting_review",
        total_detected_rows=len(extract.get("rows") or []),
        payload={"extract": extract, "corrections": corrections},
    )

    result = build_result(batch, user)
    _persist_counts(batch, result)
    log_audit(
        _RequestShim(user),
        project=chosen,
        entity_type="excel_import",
        entity_id=batch.id,
        action="uploaded",
        summary=f"Excel workbook {batch.original_filename} uploaded for preview",
    )
    return result


class _RequestShim:
    """Minimal request-like object for audit logging outside DRF views."""

    def __init__(self, user):
        self.user = user


def _persist_counts(batch: ExcelImportBatch, result: dict) -> None:
    summary = result.get("summary") or {}
    batch.warning_count = summary.get("warnings", 0)
    batch.error_count = summary.get("errors", 0)
    period = result.get("period") or {}
    batch.reporting_start = _as_date(period.get("start"))
    batch.reporting_end = _as_date(period.get("end"))
    if batch.project_id is None and result.get("project"):
        batch.project_id = result["project"]["id"]
    batch.save(update_fields=[
        "warning_count", "error_count", "reporting_start", "reporting_end", "project"
    ])


def _get_owned_batch(user, batch_id) -> ExcelImportBatch:
    try:
        batch = ExcelImportBatch.objects.get(pk=batch_id)
    except (ExcelImportBatch.DoesNotExist, ValueError, TypeError):
        raise ImportRejected("Import not found.", "not_found")
    profile = access.profile_of(user)
    owns = batch.uploaded_by_id == user.id
    if not owns:
        scoped = access.can_any(profile, EXCEL_IMPORT_VIEW_SCOPED_HISTORY) and (
            batch.project is None
            or access.can(profile, EXCEL_IMPORT_VIEW_SCOPED_HISTORY, project=batch.project)
        )
        if not scoped:
            # Out of scope: indistinguishable from missing.
            raise ImportRejected("Import not found.", "not_found")
    _expire_if_stale(batch)
    return batch


def _expire_if_stale(batch: ExcelImportBatch) -> None:
    if batch.status not in ("uploaded", "awaiting_review"):
        return
    ttl_hours = getattr(settings, "EXCEL_IMPORT_PREVIEW_TTL_HOURS", 24)
    if batch.uploaded_at and batch.uploaded_at < timezone.now() - timedelta(hours=ttl_hours):
        batch.status = "expired"
        batch.save(update_fields=["status"])


def apply_corrections(batch: ExcelImportBatch, corrections_in: dict) -> None:
    """Merge authorised corrections into the stored payload."""
    if not isinstance(corrections_in, dict):
        raise ImportRejected("Invalid corrections payload.")
    corrections = batch.payload.get("corrections") or default_corrections(
        batch.payload.get("extract") or {}
    )
    extract = batch.payload.get("extract") or {}
    known_rows = {r["row_id"] for r in extract.get("rows") or []}

    if "project_id" in corrections_in:
        corrections["project_id"] = corrections_in["project_id"] or None
    if "selected_dates" in corrections_in:
        valid_dates = {
            d.get("date") for d in (extract.get("period") or {}).get("days") or [] if d.get("date")
        }
        selected = corrections_in["selected_dates"] or []
        if not isinstance(selected, list):
            raise ImportRejected("selected_dates must be a list.")
        for value in selected:
            if value not in valid_dates:
                raise ImportRejected(
                    "One of the selected reporting dates is not part of this workbook.",
                    "invalid_date",
                )
        corrections["selected_dates"] = selected
    if "conflict_resolutions" in corrections_in:
        resolutions = corrections_in["conflict_resolutions"]
        if not isinstance(resolutions, dict):
            raise ImportRejected("conflict_resolutions must be an object.")
        allowed = {"keep_existing", ""}
        for key, value in resolutions.items():
            if value not in allowed:
                raise ImportRejected("Unknown conflict resolution.", "invalid_resolution")
        corrections["conflict_resolutions"] = resolutions
    if "initialize_opening" in corrections_in:
        corrections["initialize_opening"] = bool(corrections_in["initialize_opening"])

    row_corrections = corrections_in.get("rows")
    if row_corrections is not None:
        if not isinstance(row_corrections, dict):
            raise ImportRejected("rows must be an object keyed by row id.")
        for row_id, patch in row_corrections.items():
            if row_id not in known_rows:
                raise ImportRejected("Unknown worksheet row.", "unknown_row")
            if not isinstance(patch, dict):
                raise ImportRejected("Each row correction must be an object.")
            target = corrections["rows"].setdefault(row_id, {})
            if "include" in patch:
                target["include"] = bool(patch["include"])
            if "duplicate_resolution" in patch:
                value = patch["duplicate_resolution"]
                if value not in ("", "use", "ignore", "map"):
                    raise ImportRejected("Unknown duplicate resolution.", "invalid_resolution")
                target["duplicate_resolution"] = value
                if value == "ignore":
                    target["include"] = False
                elif value in ("use", "map"):
                    target["include"] = True
            if "activity_id" in patch:
                target["activity_id"] = patch["activity_id"] or None
            if "total_scope" in patch:
                if patch["total_scope"] in (None, ""):
                    target["total_scope"] = None
                else:
                    parsed = _parse_decimal(patch["total_scope"], "Total scope")
                    target["total_scope"] = _decimal_str(parsed)
            if "opening_cumulative" in patch:
                if patch["opening_cumulative"] in (None, ""):
                    target["opening_cumulative"] = None
                else:
                    parsed = _parse_decimal(patch["opening_cumulative"], "Opening cumulative")
                    target["opening_cumulative"] = _decimal_str(parsed)
            if "remarks" in patch:
                target["remarks"] = str(patch["remarks"] or "")[:500]
            if "daily" in patch:
                daily_patch = patch["daily"]
                if not isinstance(daily_patch, dict):
                    raise ImportRejected("daily must be an object keyed by day index.")
                daily_target = target.setdefault("daily", {})
                for key, value in daily_patch.items():
                    try:
                        index = int(key)
                    except (TypeError, ValueError):
                        raise ImportRejected("Day indexes must be numbers.", "invalid_day")
                    if index < 0 or index > 6:
                        raise ImportRejected("Day index must be between 1 and 7.", "invalid_day")
                    if value in (None, ""):
                        daily_target[str(index)] = None
                    else:
                        parsed = _parse_decimal(value, "Daily progress")
                        daily_target[str(index)] = _decimal_str(parsed)

    agency_patch = corrections_in.get("agency")
    if agency_patch is not None:
        if not isinstance(agency_patch, dict):
            raise ImportRejected("agency must be an object.")
        known_keys = set((extract.get("agency") or {}).get("fields") or {})
        for key, value in agency_patch.items():
            if key not in known_keys:
                raise ImportRejected("Unknown agency field.", "unknown_field")
            corrections["agency"][key] = str(value or "")[:300]

    manpower_patch = corrections_in.get("manpower")
    if manpower_patch is not None:
        if not isinstance(manpower_patch, dict):
            raise ImportRejected("manpower must be an object.")
        known_categories = {
            m.get("category") for m in (extract.get("manpower") or [])
        }
        for category, values in manpower_patch.items():
            if category not in known_categories:
                raise ImportRejected("Unknown manpower category.", "unknown_category")
            if not isinstance(values, dict):
                raise ImportRejected("Manpower values must be keyed by day index.")
            target = corrections["manpower"].setdefault(category, {})
            for key, value in values.items():
                try:
                    index = int(key)
                except (TypeError, ValueError):
                    raise ImportRejected("Day indexes must be numbers.", "invalid_day")
                if index < 0 or index > 6:
                    raise ImportRejected("Day index must be between 1 and 7.", "invalid_day")
                if value in (None, ""):
                    target[str(index)] = None
                else:
                    try:
                        number = int(value)
                    except (TypeError, ValueError):
                        raise ImportRejected("Manpower must be a whole number.", "invalid_manpower")
                    if number < 0:
                        raise ImportRejected("Manpower cannot be negative.", "negative_value")
                    target[str(index)] = number

    batch.payload["corrections"] = corrections


def update_preview(*, user, batch_id, corrections_in: dict) -> dict:
    batch = _get_owned_batch(user, batch_id)
    if batch.uploaded_by_id != user.id:
        # Only the uploader (or an explicit ownerless workflow) may correct.
        raise ImportRejected("Import not found.", "not_found")
    _require_permission(user, EXCEL_IMPORT_PREVIEW)
    if batch.status in ("imported", "cancelled", "expired"):
        raise ImportRejected(
            f"This import is {batch.get_status_display().lower()} and can no longer be edited.",
            "invalid_status",
        )
    apply_corrections(batch, corrections_in)
    # Re-check project permission for the (possibly changed) project.
    chosen_id = batch.payload.get("corrections", {}).get("project_id")
    if chosen_id:
        _require_permission(user, EXCEL_IMPORT_PREVIEW)
        project = next((p for p in _visible_projects(user, DPR_CREATE) if p.id == chosen_id), None)
        if project is None:
            raise ImportRejected("Project not found.", "project_not_found")
    result = build_result(batch, user)
    _persist_counts(batch, result)
    batch.status = "awaiting_review"
    # payload carries the merged corrections — persist both together.
    batch.save(update_fields=["status", "payload"])
    return result


def confirm_import(*, user, batch_id, options: Optional[dict] = None) -> dict:
    options = options or {}
    batch = _get_owned_batch(user, batch_id)
    if batch.uploaded_by_id != user.id:
        raise ImportRejected("Import not found.", "not_found")
    if batch.status == "imported":
        # Idempotent: a repeated confirmation returns the stored outcome.
        return {
            "batch": _batch_dict(batch),
            "already_imported": True,
            "reports": _linked_reports(batch),
        }
    if batch.status in ("cancelled", "expired"):
        raise ImportRejected(
            f"This import is {batch.get_status_display().lower()}. Please upload the workbook again.",
            "invalid_status",
        )

    if options.get("corrections"):
        apply_corrections(batch, options["corrections"])

    profile = access.profile_of(user)
    if not access.can_any(profile, EXCEL_IMPORT_CONFIRM):
        raise PermissionDenied("You do not have permission to perform this action.")

    result = build_result(batch, user)
    _persist_counts(batch, result)

    if result["summary"]["errors"] > 0:
        raise ImportRejected(
            "Some items still need your attention before this workbook can be imported.",
            "validation_failed",
            {"issues": [i for i in result["issues"] if i["severity"] == "error"]},
        )

    project_info = result.get("project")
    if not project_info:
        raise ImportRejected(
            "We could not match this workbook to one of your assigned projects.",
            "project_unmatched",
        )
    project = Project.objects.select_related("division", "contractor").get(pk=project_info["id"])
    _require_permission(user, EXCEL_IMPORT_CONFIRM, project=project)
    if not access.can(profile, DPR_CREATE, project=project):
        raise ImportRejected("Project not found.", "project_not_found")

    corrections = batch.payload.get("corrections") or {}
    selected_iso = set(corrections.get("selected_dates") or [])
    rows = result["rows"]
    allow_over = bool(options.get("allow_over_completion"))
    do_submit = bool(options.get("submit"))

    # Rows indexed by day for quick lookup.
    created_or_updated: dict[date, DailyProgressReport] = {}
    linked: list[dict] = []
    imported_entries = 0
    # Conflicts resolved as "keep existing": the uploaded value is not written.
    skip_keys = {
        key
        for key, value in (corrections.get("conflict_resolutions") or {}).items()
        if value == "keep_existing"
    }

    try:
        with transaction.atomic():
            # Opening balance initialisation (explicit, permitted, first import).
            if corrections.get("initialize_opening") or options.get("initialize_opening"):
                _initialize_opening_balances(
                    user=user, project=project, rows=rows,
                    start=_as_date(result["period"].get("start")),
                )

            for day in result["period"]["days"]:
                day_iso = day.get("date")
                if not day_iso or day_iso not in selected_iso:
                    continue
                day_date = _as_date(day_iso)
                if day_date is None:
                    continue
                entries = _entries_for_date(rows, day.get("index"), day_date, skip_keys)
                if not entries:
                    continue

                existing = DailyProgressReport.objects.filter(
                    project=project, reporting_date=day_date
                ).prefetch_related("entries").first()
                if existing is not None and existing.status not in EDITABLE_REPORT_STATUSES:
                    # Non-editable reports were validated as unchanged; nothing to write.
                    linked.append(_report_link(existing, created=False))
                    continue
                if existing is not None and existing.submitted_by_id not in (None, user.id):
                    # Someone else's draft: never modify.
                    linked.append(_report_link(existing, created=False))
                    continue

                merged = _merge_entries(existing, entries)
                agency = result.get("agency") or {}
                railway_name = (agency.get("parsed") or {}).get("railway_supervisor", {}).get("name", "")
                agency_name = (agency.get("parsed") or {}).get("agency_supervisor", {}).get("name", "")
                report = save_report(
                    project=project,
                    reporting_date=day_date,
                    entries=merged,
                    status="draft",
                    railway_site_supervisor=railway_name,
                    agency_site_supervisor=agency_name,
                    contractor_id=project.contractor_id,
                    submitted_by=user,
                    allow_over_completion=allow_over,
                    report=existing,
                )
                # Date-level manpower snapshot (never duplicated per activity).
                manpower = _manpower_for_day(result.get("manpower") or [], day.get("index"))
                if manpower:
                    report.manpower_categories = manpower
                    report.save(update_fields=["manpower_categories"])
                imported_entries += len(entries)
                created_or_updated[day_date] = report
                linked.append(_report_link(report, created=existing is None))

            # Persist confirmed workbook->activity mappings so the next upload
            # of the same template skips manual matching.
            for row in rows:
                if not row.get("include") or not row.get("activity_id"):
                    continue
                key = (row.get("normalized_description") or "").strip()
                if not key:
                    continue
                ExcelActivityMapping.objects.update_or_create(
                    project=project,
                    source_key=key[:255],
                    defaults={
                        "activity_id": row["activity_id"],
                        "source_label": (row.get("description") or "")[:255],
                        "created_by": user,
                    },
                )

            if do_submit:
                for report in created_or_updated.values():
                    if report.status != "draft":
                        continue
                    if not access.can(profile, DPR_SUBMIT, project=project):
                        continue
                    if not report.entries.exclude(quantity_completed__isnull=True).exists():
                        continue
                    report.status = "submitted"
                    report.submitted_by = user
                    report.submitted_at = timezone.now()
                    report.save(update_fields=["status", "submitted_by", "submitted_at"])

            batch.status = "imported"
            batch.confirmed_at = timezone.now()
            batch.imported_rows = imported_entries
            batch.skipped_rows = sum(1 for row in rows if not row.get("include"))
            batch.project = project
            batch.linked_report_ids = [item["id"] for item in linked if item.get("id")]
            batch.save()
    except ReportValidationError as exc:
        if exc.field_errors.get("over_completion"):
            raise ImportRejected(
                exc.message,
                "over_completion",
                {"over_completion": exc.field_errors["over_completion"]},
            )
        raise ImportRejected(exc.message, "validation_failed", {"fields": exc.field_errors})

    log_audit(
        _RequestShim(user),
        project=project,
        entity_type="excel_import",
        entity_id=batch.id,
        action="confirmed",
        summary=(
            f"Excel workbook {batch.original_filename} imported: "
            f"{imported_entries} entries across {len(created_or_updated)} report(s)"
        ),
    )
    return {
        "batch": _batch_dict(batch),
        "already_imported": False,
        "reports": linked,
        "imported_entries": imported_entries,
        "skipped_entries": sum(1 for row in rows if not row.get("include")),
    }


def _report_link(report: DailyProgressReport, created: bool) -> dict:
    return {
        "id": report.id,
        "date": report.reporting_date.isoformat(),
        "status": report.status,
        "status_label": report.get_status_display(),
        "created": created,
        "entries": report.entries.count(),
    }


def _linked_reports(batch: ExcelImportBatch) -> list[dict]:
    reports = DailyProgressReport.objects.filter(
        pk__in=batch.linked_report_ids or []
    ).order_by("reporting_date")
    return [_report_link(report, created=False) for report in reports]


def _entries_for_date(rows: list[dict], day_index: int, day_date: date, skip_keys: set[str]) -> list[dict]:
    """Build save_report entries for one reporting date.

    Blank upload cells never produce entries (existing records are kept by
    the merge step). Two rows mapped to the same activity contribute only
    once — the first value wins; conflicting values block confirmation
    before this function is reached.
    """
    entries = []
    seen_activities: set[int] = set()
    index = (day_index or 1) - 1
    for row in rows:
        if not row.get("include") or not row.get("activity_id"):
            continue
        activity_id = row["activity_id"]
        if activity_id in seen_activities:
            continue
        daily = row.get("daily") or []
        if index >= len(daily):
            continue
        value = daily[index].get("value")
        if value is None:
            continue
        if f"{activity_id}|{day_date.isoformat()}" in skip_keys:
            continue
        seen_activities.add(activity_id)
        entries.append(
            {
                "activity_id": activity_id,
                "quantity_completed": value,
                "manpower": None,
                "remarks": (row.get("remarks") or "")[:500],
            }
        )
    return entries


def _merge_entries(existing: Optional[DailyProgressReport], incoming: list[dict]) -> list[dict]:
    """Merge uploaded values over existing entries; blank cells never erase."""
    merged: dict[int, dict] = {}
    if existing is not None:
        for entry in existing.entries.all():
            merged[entry.activity_id] = {
                "activity_id": entry.activity_id,
                "quantity_completed": (
                    format(entry.quantity_completed.normalize(), "f")
                    if entry.quantity_completed is not None
                    else None
                ),
                "manpower": entry.manpower,
                "remarks": entry.remarks,
            }
    for item in incoming:
        current = merged.get(item["activity_id"])
        if current is None:
            merged[item["activity_id"]] = item
        else:
            # Only overwrite when the uploaded cell actually carries a value.
            current["quantity_completed"] = item["quantity_completed"]
            if item.get("remarks") and not current.get("remarks"):
                current["remarks"] = item["remarks"]
    return list(merged.values())


def _manpower_for_day(manpower: list[dict], day_index: int) -> list[dict]:
    index = (day_index or 1) - 1
    snapshot = []
    for entry in manpower:
        values = entry.get("values") or []
        if index < len(values) and values[index] is not None:
            snapshot.append(
                {
                    "category": entry.get("category"),
                    "label": entry.get("label"),
                    "value": values[index],
                }
            )
    return snapshot


def _initialize_opening_balances(*, user, project, rows, start: Optional[date]) -> None:
    if start is None:
        return
    profile = access.profile_of(user)
    if not access.can(profile, EXCEL_IMPORT_INITIALIZE_OPENING, project=project):
        return
    reference = start - timedelta(days=1)
    for row in rows:
        if not row.get("include") or not row.get("activity_id"):
            continue
        opening = _as_decimal(row.get("opening_cumulative"))
        if opening is None or opening <= 0:
            continue
        activity = ProjectActivity.objects.filter(
            pk=row["activity_id"], project=project
        ).select_related("unit").first()
        if activity is None:
            continue
        if (activity.opening_completed or Decimal("0")) > 0:
            continue
        from apps.core.progress import progress_before

        if progress_before(activity, start) > 0:
            continue
        activity.opening_completed = opening
        activity.opening_reference_date = reference
        activity.save(update_fields=["opening_completed", "opening_reference_date"])
        log_audit(
            _RequestShim(user),
            project=project,
            entity_type="activity",
            entity_id=activity.id,
            action="opening_balance",
            summary=(
                f"Opening balance {opening} {activity.unit_symbol} initialised up to "
                f"{reference.isoformat()} via Excel import"
            ),
        )


# --------------------------------------------------------------------------
# History
# --------------------------------------------------------------------------
def import_history(*, user, limit: int = 50) -> list[dict]:
    profile = access.profile_of(user)
    has_own = access.can_any(profile, EXCEL_IMPORT_VIEW_OWN_HISTORY)
    has_scoped = access.can_any(profile, EXCEL_IMPORT_VIEW_SCOPED_HISTORY)
    if not has_own and not has_scoped:
        raise PermissionDenied("You do not have permission to view import history.")

    scope = Q()
    if has_own:
        scope |= Q(uploaded_by=user)
    if has_scoped:
        ids = access.visible_project_ids(profile, EXCEL_IMPORT_VIEW_SCOPED_HISTORY)
        scope |= Q() if ids is None else Q(project_id__in=ids)

    qs = (
        ExcelImportBatch.objects.filter(scope)
        .select_related("project", "uploaded_by")
        .order_by("-uploaded_at")[: max(1, min(limit, 200))]
    )
    rows = list(qs)
    for batch in rows:
        _expire_if_stale(batch)
    return [
        {
            "id": batch.id,
            "status": batch.status,
            "status_label": batch.get_status_display(),
            "filename": batch.original_filename,
            "worksheet": batch.worksheet_name,
            "project": _project_dict(batch.project) if batch.project else None,
            "reporting_start": (
                batch.reporting_start.isoformat() if batch.reporting_start else None
            ),
            "reporting_end": batch.reporting_end.isoformat() if batch.reporting_end else None,
            "uploaded_by": batch.uploaded_by.username,
            "uploaded_at": batch.uploaded_at.isoformat() if batch.uploaded_at else None,
            "confirmed_at": batch.confirmed_at.isoformat() if batch.confirmed_at else None,
            "imported_rows": batch.imported_rows,
            "warning_count": batch.warning_count,
            "error_count": batch.error_count,
            "linked_report_count": len(batch.linked_report_ids or []),
        }
        for batch in rows
    ]


def get_import(*, user, batch_id) -> dict:
    batch = _get_owned_batch(user, batch_id)
    if batch.status in ("imported", "cancelled"):
        return {
            "batch": _batch_dict(batch),
            "reports": _linked_reports(batch),
            "readonly": True,
        }
    return build_result(batch, user)


def cancel_import(*, user, batch_id) -> dict:
    batch = _get_owned_batch(user, batch_id)
    if batch.uploaded_by_id != user.id:
        raise ImportRejected("Import not found.", "not_found")
    if batch.status == "imported":
        raise ImportRejected(
            "This workbook has already been imported and cannot be cancelled.",
            "invalid_status",
        )
    if batch.status != "cancelled":
        batch.status = "cancelled"
        batch.payload = {}  # drop transient extract; nothing was written
        batch.save(update_fields=["status", "payload"])
        log_audit(
            _RequestShim(user),
            project=batch.project,
            entity_type="excel_import",
            entity_id=batch.id,
            action="cancelled",
            summary=f"Excel import {batch.original_filename} cancelled before confirmation",
        )
    return {"batch": _batch_dict(batch)}
