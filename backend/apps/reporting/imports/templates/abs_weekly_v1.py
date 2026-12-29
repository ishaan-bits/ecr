"""ABS daily/weekly work progress sheet — first supported Excel template.

Reference structure (inspected from a real departmental workbook):

* Row 1  — merged report title, e.g.
  ``Daily/Weekly Work Progress of ABS (DES-SPP)  Upto  16/11/2025``
* Rows 2-3 — column headers; ``E2:L2`` merged with the reporting week,
  ``D2`` holds the previous cumulative date, ``M2`` the current cumulative
  date; row 3 holds ``D1..D7`` and ``Total``.
* Activity rows — serial number, description, total scope (often a formula),
  opening cumulative, seven daily columns, totals, TDC, remarks.
* Manpower rows — ``No. of Labours`` / ``outdoor wireman`` / ``indoor
  wireman`` / ``Mech. gangs`` with daily counts in the day columns.
* ``WORK DONE BY`` section — agency and supervisor details in merged cells.

The parser is header-driven and tolerant of extra/removed activity rows,
extra blank rows, spelling variation and shifted merged ranges. It never
evaluates formulas with ``eval``/``exec``: cached Excel results are used
when present, otherwise a narrow arithmetic expression parser handles
simple numeric sums, otherwise the value is flagged for confirmation.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any, Optional

from openpyxl.utils import get_column_letter

from apps.reporting.imports.base import (
    MAX_COLUMNS,
    MAX_ROWS,
    MAX_SHEETS,
    MAX_UNCOMPRESSED_BYTES,
    MAX_ZIP_ENTRIES,
    ExtractedActivity,
    ExtractedAgency,
    ExtractedDay,
    ExtractedManpower,
    ExtractedPeriod,
    ExtractedWorkbook,
    Issue,
    SEVERITY_ERROR,
    SEVERITY_INFO,
    SEVERITY_WARNING,
    WorkbookRejected,
    load_workbook_pair,
    normalize_description,
    to_decimal,
)

TEMPLATE_CODE = "abs_weekly_progress"
TEMPLATE_VERSION = "1.0"

MAX_CELL_TEXT = 5000

DATE_PATTERNS = (
    "%d.%m.%Y", "%d/%m/%Y", "%d-%m-%Y",
    "%d.%m.%y", "%d/%m/%y", "%d-%m-%y",
)

WEEK_RANGE_RE = re.compile(
    r"(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})\s*(?:to|till|-|–)\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})",
    re.IGNORECASE,
)
SOLO_DATE_RE = re.compile(r"(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})")
UPTO_RE = re.compile(r"upto\s+(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})", re.IGNORECASE)
DAY_COL_RE = re.compile(r"^d\s*(\d)$", re.IGNORECASE)

MANPOWER_RULES = (
    ("labour", "labour", "No. of Labours"),
    ("outdoor", "outdoor_wireman", "No. of outdoor wireman"),
    ("indoor", "indoor_wireman", "No. of indoor wireman"),
    ("mech", "mech_gang", "No. of Mech. gangs"),
)

AGENCY_LABEL_KEYS = (
    ("name of agency", "agency_name"),
    ("agency site", "agency_supervisor"),
    ("railway site supervisor", "railway_supervisor"),
    ("rly site supervisor", "railway_supervisor"),
    ("railway site technician", "technician"),
    ("rly site technician", "technician"),
)

UNIT_HINT_RE = re.compile(r"\(([^)]{1,12})\)\s*$")
ARITHMETIC_RE = re.compile(r"^\s*=?\s*[+-]?\s*\d+(?:\.\d+)?(?:\s*[+-]\s*\d+(?:\.\d+)?)*\s*$")


# --------------------------------------------------------------------------
# Workbook loading and safety
# --------------------------------------------------------------------------
def _reject(message: str, code: str = "invalid_workbook") -> WorkbookRejected:
    return WorkbookRejected(message, code)


def _check_dimensions(ws) -> None:
    if ws.max_row and ws.max_row > MAX_ROWS:
        raise _reject("This worksheet has too many rows to process.", "workbook_too_large")
    if ws.max_column and ws.max_column > MAX_COLUMNS:
        raise _reject("This worksheet has too many columns to process.", "workbook_too_large")


# --------------------------------------------------------------------------
# Date helpers (Indian day-first interpretation)
# --------------------------------------------------------------------------
def parse_date_cell(value: Any) -> Optional[date]:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    if not text:
        return None
    for pattern in DATE_PATTERNS:
        try:
            parsed = datetime.strptime(text, pattern).date()
            return _pivot_year(parsed, text)
        except ValueError:
            continue
    match = SOLO_DATE_RE.search(text)
    if match and match.group(0) != text:
        return parse_date_cell(match.group(1))
    return None


def _pivot_year(parsed: date, text: str) -> date:
    """Two-digit years: departmental sheets use 20xx."""
    raw = text.strip()
    parts = re.split(r"[./-]", raw)
    if len(parts) == 3 and len(parts[2]) == 2:
        return date(2000 + parsed.year % 100, parsed.month, parsed.day)
    return parsed


def _cell_text(value: Any) -> str:
    if value is None:
        return ""
    text = str(value)
    if len(text) > MAX_CELL_TEXT:
        return text[:MAX_CELL_TEXT]
    return text



# --------------------------------------------------------------------------
# Formula handling
# --------------------------------------------------------------------------
def resolve_formula(formula: str, cached: Any) -> tuple[Optional[Decimal], bool]:
    """Return (value, unresolved).

    Cached Excel results are preferred. A narrow arithmetic parser covers
    simple numeric sums such as ``=44+47+80``. Nothing is ever evaluated
    with ``eval``/``exec``.
    """
    cached_value = to_decimal(cached)
    if cached_value is not None:
        return cached_value, False
    expression = (formula or "").strip()
    if expression.startswith("="):
        expression = expression[1:]
    if ARITHMETIC_RE.match(expression):
        try:
            total = Decimal("0")
            for token in re.findall(r"[+-]?\s*\d+(?:\.\d+)?", expression):
                total += Decimal(token.replace(" ", ""))
            return total.quantize(Decimal("0.001")), False
        except (InvalidOperation, ValueError):
            return None, True
    return None, True


# --------------------------------------------------------------------------
# Header detection
# --------------------------------------------------------------------------
def _norm_header(value: Any) -> str:
    return re.sub(r"\s+", " ", _cell_text(value)).strip().lower()


def _is_serial_header(header: str) -> bool:
    return "sl no" in header or "sl. no" in header or header in ("sl", "s.no", "sno")


def _find_header_row(ws) -> Optional[int]:
    for row in range(1, min(ws.max_row, 12) + 1):
        values = [_norm_header(ws.cell(row, col).value) for col in range(1, ws.max_column + 1)]
        joined = " | ".join(values)
        if any(_is_serial_header(v) for v in values) and "item" in values and any(
            "total scope" in v for v in values
        ):
            return row
    return None


def _merged_lookup(ws) -> dict[tuple[int, int], tuple[int, int]]:
    """Map every covered cell to the top-left cell of its merged range."""
    lookup: dict[tuple[int, int], tuple[int, int]] = {}
    for rng in ws.merged_cells.ranges:
        top_left = (rng.min_row, rng.min_col)
        for row in range(rng.min_row, rng.max_row + 1):
            for col in range(rng.min_col, rng.max_col + 1):
                lookup[(row, col)] = top_left
    return lookup


def _merged_value(ws, lookup: dict, row: int, col: int) -> Any:
    origin = lookup.get((row, col), (row, col))
    return ws.cell(origin[0], origin[1]).value


def _detect_columns(ws, header_row: int, day_row: int) -> dict[str, int]:
    columns: dict[str, int] = {}
    day_columns: dict[int, int] = {}
    for col in range(1, ws.max_column + 1):
        header = _norm_header(ws.cell(header_row, col).value)
        day_header = _norm_header(ws.cell(day_row, col).value)
        # The day labels and the weekly Total live on the row below the
        # headers, where the header row itself may be blank (merged cells).
        day_match = DAY_COL_RE.match(day_header)
        if day_match:
            day_columns[int(day_match.group(1))] = col
        elif day_header == "total":
            columns.setdefault("total", col)
        if not header:
            continue
        if _is_serial_header(header):
            columns.setdefault("serial", col)
        elif header == "item" or header.startswith("item"):
            columns.setdefault("description", col)
        elif "total scope" in header or header == "scope":
            columns.setdefault("scope", col)
        elif "last week" in header or "previous" in header or "upto last" in header:
            columns.setdefault("opening", col)
        elif header.startswith("balance"):
            columns.setdefault("balance", col)
        elif header in ("tdc",) or "target date" in header or header.startswith("tdc"):
            columns.setdefault("tdc", col)
        elif header.startswith("remark"):
            columns.setdefault("remarks", col)
        elif "cum" in header and "last" not in header and "week" not in header:
            columns.setdefault("cumulative", col)
    # Day columns in D1..D7 order; default E..K when not labelled.
    if len(day_columns) >= 7:
        columns["days"] = [day_columns[i] for i in range(1, 8)]
    else:
        first = day_columns.get(1, 5)
        columns["days"] = [first + i for i in range(7)]
    return columns


# --------------------------------------------------------------------------
# Section classification
# --------------------------------------------------------------------------
def _manpower_category(label: str) -> Optional[tuple[str, str]]:
    lowered = normalize_description(label)
    if not lowered:
        return None
    if "no. of" not in lowered and "no of" not in lowered and not any(
        key in lowered for key in ("labour", "wireman", "gang")
    ):
        return None
    for needle, category, default_label in MANPOWER_RULES:
        if needle in lowered:
            return category, label.strip() or default_label
    return "other", label.strip()


def _agency_label_key(label: str) -> Optional[str]:
    lowered = normalize_description(label)
    for needle, key in AGENCY_LABEL_KEYS:
        if needle in lowered:
            return key
    return None


def _is_work_done_row(values: list[Any]) -> bool:
    joined = " ".join(normalize_description(v) for v in values if v is not None)
    return "work done by" in joined


def _split_name_phone(raw: str) -> dict:
    text = (raw or "").strip()
    if not text:
        return {"name": "", "phone": ""}
    match = re.match(r"^(.*?)\s*[-–—]\s*([+\d][\d\s-]{7,})\s*$", text)
    if match:
        name = match.group(1).strip(" ,-–—")
        phone = re.sub(r"\s+", "", match.group(2))
        return {"name": name, "phone": phone}
    return {"name": text, "phone": ""}


# --------------------------------------------------------------------------
# Template detection
# --------------------------------------------------------------------------
def detect_template(formulas) -> bool:
    """True when a worksheet looks like the ABS daily/weekly progress sheet."""
    for name in formulas.sheetnames:
        ws = formulas[name]
        header_row = _find_header_row(ws)
        if header_row is None:
            continue
        title = _cell_text(ws.cell(1, 1).value).lower()
        day_row = header_row + 1
        columns = _detect_columns(ws, header_row, day_row)
        has_days = len(columns.get("days", [])) == 7
        has_tdc = "tdc" in columns
        has_remarks = "remarks" in columns
        looks_abs = "progress" in title or "dpr" in name.lower() or has_tdc
        if has_days and has_remarks and looks_abs:
            return True
    return False


# --------------------------------------------------------------------------
# Main parse
# --------------------------------------------------------------------------
def parse(data: bytes, preferred_sheet: Optional[str] = None) -> ExtractedWorkbook:
    formulas, values = load_workbook_pair(data)
    try:
        sheet_name = preferred_sheet if preferred_sheet in formulas.sheetnames else formulas.sheetnames[0]
        # Prefer a sheet whose headers match the template.
        for name in formulas.sheetnames:
            if _find_header_row(formulas[name]) is not None:
                sheet_name = name
                break
        ws_f = formulas[sheet_name]
        ws_v = values[sheet_name]
        _check_dimensions(ws_f)

        header_row = _find_header_row(ws_f)
        if header_row is None:
            raise _reject(
                "We could not recognise this reporting template. "
                "Please upload the standard daily/weekly progress sheet.",
                "unknown_template",
            )
        day_row = header_row + 1
        columns = _detect_columns(ws_f, header_row, day_row)
        lookup = _merged_lookup(ws_f)

        workbook = ExtractedWorkbook(
            template_code=TEMPLATE_CODE,
            template_version=TEMPLATE_VERSION,
            worksheet=sheet_name,
        )
        _extract_title(workbook, ws_f, lookup)
        _extract_period(workbook, ws_f, ws_v, header_row, day_row, columns, lookup)
        _extract_rows(workbook, ws_f, ws_v, header_row, columns, lookup)
        _classify_duplicates(workbook)
        _post_parse_validation(workbook)
        return workbook
    finally:
        formulas.close()
        values.close()


def _extract_title(workbook: ExtractedWorkbook, ws, lookup) -> None:
    title = _cell_text(_merged_value(ws, lookup, 1, 1)).strip()
    if not title:
        for row in range(1, min(ws.max_row, 5) + 1):
            candidate = _cell_text(ws.cell(row, 1).value).strip()
            if candidate:
                title = candidate
                break
    workbook.title = title
    match = re.search(r"\bof\s+([A-Z0-9][A-Z0-9 &/()-]*?)\s*(?:\(([^)]+)\))?(?:\s+upto|\s*$)", title, re.IGNORECASE)
    if match:
        identifier = (match.group(2) or match.group(1)).strip()
        category = match.group(1).strip() if match.group(2) else ""
        workbook.project_identifier = identifier
        workbook.project_category = category.upper() if category else ""
    upto = UPTO_RE.search(title)
    if upto:
        workbook.period.reference_date = parse_date_cell(upto.group(1))


def _extract_period(workbook: ExtractedWorkbook, ws_f, ws_v, header_row, day_row, columns, lookup) -> None:
    period = workbook.period
    # Primary: merged header containing the current reporting week.
    for row in range(1, header_row + 2):
        for col in range(1, (ws_f.max_column or 1) + 1):
            text = _cell_text(_merged_value(ws_f, lookup, row, col))
            if "week" not in text.lower() and "current" not in text.lower():
                continue
            week_match = WEEK_RANGE_RE.search(text)
            if week_match:
                start = parse_date_cell(week_match.group(1))
                end = parse_date_cell(week_match.group(2))
                if start and end:
                    period.start, period.end = start, end
                    period.period_raw = text.strip()
                    break
        if period.start:
            break

    # Fallback: any "dd.mm.yy to dd.mm.yy" in the header block.
    if period.start is None:
        for row in range(1, header_row + 1):
            for col in range(1, (ws_f.max_column or 1) + 1):
                text = _cell_text(ws_f.cell(row, col).value)
                week_match = WEEK_RANGE_RE.search(text)
                if week_match:
                    start = parse_date_cell(week_match.group(1))
                    end = parse_date_cell(week_match.group(2))
                    if start and end:
                        period.start, period.end = start, end
                        period.period_raw = text.strip()
                        break
            if period.start:
                break

    # Previous / current cumulative header dates.
    for row in range(1, header_row + 1):
        for col in range(1, (ws_f.max_column or 1) + 1):
            text = _cell_text(_merged_value(ws_f, lookup, row, col))
            lowered = text.lower()
            if "last week" in lowered or "previous" in lowered:
                match = SOLO_DATE_RE.search(text)
                if match:
                    period.previous_cumulative_date = parse_date_cell(match.group(1))
            elif lowered.startswith("cum") and "last" not in lowered:
                match = SOLO_DATE_RE.search(text)
                if match:
                    period.cumulative_header_date = parse_date_cell(match.group(1))

    # Day columns -> dates.
    days: list[ExtractedDay] = []
    for index in range(1, 8):
        col = columns["days"][index - 1]
        day_date = None
        if period.start:
            day_date = period.start + timedelta(days=index - 1)
        days.append(ExtractedDay(index=index, date=day_date, column=get_column_letter(col)))
    period.days = days

    issues = workbook.issues
    if period.start is None or period.end is None:
        issues.append(
            Issue(
                severity=SEVERITY_ERROR,
                code="missing_period",
                message="The reporting period could not be read from the workbook. "
                "Please confirm the reporting dates before importing.",
                cell="E2",
                resolution="Select the reporting dates on the review screen.",
            )
        )
    else:
        if period.previous_cumulative_date and period.previous_cumulative_date != period.start - timedelta(days=1):
            issues.append(
                Issue(
                    severity=SEVERITY_WARNING,
                    code="previous_cumulative_mismatch",
                    message=f"The previous cumulative date ({period.previous_cumulative_date.strftime('%d.%m.%Y')}) "
                    f"does not fall immediately before the reporting week "
                    f"({period.start.strftime('%d.%m.%Y')}). Please verify it.",
                    cell="D2",
                    resolution="Check the opening cumulative quantities against your records.",
                )
            )
        if period.reference_date and not (period.start <= period.reference_date <= period.end):
            issues.append(
                Issue(
                    severity=SEVERITY_INFO,
                    code="heading_date_outside_period",
                    message=f"The heading reference date ({period.reference_date.strftime('%d.%m.%Y')}) "
                    "lies outside the extracted reporting week. The reporting week takes priority.",
                    cell="A1",
                    resolution="No action needed unless the heading date is correct.",
                )
            )


def _extract_rows(workbook: ExtractedWorkbook, ws_f, ws_v, header_row, columns, lookup) -> None:
    serial_seen: set[str] = set()
    extra_index = 0
    in_work_done = False
    for row in range(header_row + 2, (ws_f.max_row or 0) + 1):
        serial_value = ws_f.cell(row, columns.get("serial", 1)).value
        description_value = ws_f.cell(row, columns.get("description", 2)).value
        row_values = [ws_f.cell(row, col).value for col in range(1, (ws_f.max_column or 1) + 1)]

        if _is_work_done_row(row_values):
            in_work_done = True
            continue

        label_text = _cell_text(description_value) or _cell_text(serial_value)

        if in_work_done:
            _extract_agency_row(workbook, ws_f, row, columns, lookup, label_text, row_values)
            continue

        manpower = _manpower_category(label_text) if _cell_text(serial_value) == "" else None
        if manpower and _cell_text(serial_value) == "":
            category, label = manpower
            # Preserve explicit zeros; blanks stay None.
            values = []
            for col in columns["days"]:
                raw = ws_f.cell(row, col).value
                if raw is None or raw == "":
                    values.append(None)
                else:
                    number = to_decimal(raw)
                    values.append(int(number) if number is not None else None)
            if any(v is not None for v in values) or category:
                workbook.manpower.append(
                    ExtractedManpower(label=label.strip(), category=category, values=values)
                )
            continue

        description = _cell_text(description_value).strip()
        serial_text = _cell_text(serial_value).strip()
        if not description and not serial_text:
            continue  # blank spacer row
        if not description:
            # Serial without description: not an activity (e.g. stray numbers).
            continue
        if _agency_label_key(label_text):
            _extract_agency_row(workbook, ws_f, row, columns, lookup, label_text, row_values)
            continue

        extra_index += 1
        row_id = f"r{row}"
        activity = ExtractedActivity(
            row_id=row_id,
            source_row=row,
            serial=serial_text or None,
            description=description,
            normalized_description=normalize_description(description),
        )
        unit_match = UNIT_HINT_RE.search(description)
        if unit_match:
            activity.unit_hint = unit_match.group(1).strip()

        # Total scope (formula aware).
        scope_col = columns.get("scope", 3)
        scope_formula = ws_f.cell(row, scope_col).value
        scope_value = ws_v.cell(row, scope_col).value
        if isinstance(scope_formula, str) and scope_formula.startswith("="):
            resolved, unresolved = resolve_formula(scope_formula, scope_value)
            activity.total_scope = resolved
            activity.scope_unresolved = unresolved or resolved is None
            if activity.scope_unresolved:
                workbook.issues.append(
                    Issue(
                        severity=SEVERITY_ERROR,
                        code="scope_unresolved",
                        message=f"Row {row} — Total scope could not be calculated. "
                        "Please enter or confirm the value.",
                        source_row=row,
                        cell=f"{get_column_letter(scope_col)}{row}",
                        activity=description,
                        row_id=row_id,
                        resolution="Enter the confirmed total scope in the review table.",
                    )
                )
        else:
            activity.total_scope = to_decimal(scope_formula)

        opening_col = columns.get("opening")
        if opening_col:
            activity.opening_cumulative = to_decimal(ws_v.cell(row, opening_col).value)

        # Daily progress: blanks stay None, zeros preserved.
        for index, col in enumerate(columns["days"]):
            activity.daily[index] = to_decimal(ws_v.cell(row, col).value)

        if "total" in columns:
            activity.reported_total = to_decimal(ws_v.cell(row, columns["total"]).value)
        if "cumulative" in columns:
            activity.reported_cumulative = to_decimal(ws_v.cell(row, columns["cumulative"]).value)
        if "balance" in columns:
            raw_balance = ws_v.cell(row, columns["balance"]).value
            # A balance cell may be blank or a formula with no cached result.
            activity.reported_balance = to_decimal(raw_balance)

        if "tdc" in columns:
            tdc_raw = ws_v.cell(row, columns["tdc"]).value
            activity.tdc_raw = tdc_raw if not isinstance(tdc_raw, (datetime, date)) else None
            tdc_date = parse_date_cell(tdc_raw)
            if tdc_date:
                activity.tdc_date = tdc_date
                activity.tdc_text = ""
            else:
                activity.tdc_text = _cell_text(tdc_raw).strip()

        if "remarks" in columns:
            activity.remarks = _cell_text(ws_v.cell(row, columns["remarks"]).value).strip()

        if serial_text and serial_text in serial_seen:
            activity.duplicate_with_rows.append(row)
        elif serial_text:
            serial_seen.add(serial_text)

        # Negative daily values are errors.
        for index, value in enumerate(activity.daily):
            if value is not None and value < 0:
                workbook.issues.append(
                    Issue(
                        severity=SEVERITY_ERROR,
                        code="negative_quantity",
                        message=f"Row {row} — Day {index + 1} progress cannot be negative.",
                        source_row=row,
                        cell=f"{columns['days'][index]}{row}",
                        activity=description,
                        row_id=row_id,
                        resolution="Correct or clear the value before importing.",
                    )
                )

        # Independent recomputation vs workbook-provided totals.
        calculated_total = sum((v for v in activity.daily if v is not None), Decimal("0"))
        activity_calculated_total = calculated_total
        if activity.reported_total is not None and activity.reported_total != activity_calculated_total:
            workbook.issues.append(
                Issue(
                    severity=SEVERITY_WARNING,
                    code="total_mismatch",
                    message=f"Row {row} — The workbook total ({activity.reported_total}) "
                    f"differs from the calculated weekly total ({activity_calculated_total}). "
                    "The calculated value will be used.",
                    source_row=row,
                    cell=f"{columns.get('total', 'L')}{row}",
                    activity=description,
                    row_id=row_id,
                    resolution="Check the daily quantities for this row.",
                )
            )
        activity.reported_total = activity_calculated_total

        opening = activity.opening_cumulative or Decimal("0")
        calculated_cumulative = opening + activity_calculated_total
        if activity.reported_cumulative is not None and activity.reported_cumulative != calculated_cumulative:
            workbook.issues.append(
                Issue(
                    severity=SEVERITY_WARNING,
                    code="cumulative_mismatch",
                    message=f"Row {row} — The reported cumulative progress ({activity.reported_cumulative}) "
                    f"differs from the calculated progress ({calculated_cumulative}). "
                    "The calculated value will be used.",
                    source_row=row,
                    cell=f"{columns.get('cumulative', 'M')}{row}",
                    activity=description,
                    row_id=row_id,
                    resolution="Verify the opening cumulative quantity for this row.",
                )
            )
        activity.reported_cumulative = calculated_cumulative

        if activity.total_scope is not None:
            calculated_balance = activity.total_scope - calculated_cumulative
            if activity.reported_balance is not None and activity.reported_balance != calculated_balance:
                workbook.issues.append(
                    Issue(
                        severity=SEVERITY_WARNING,
                        code="balance_mismatch",
                        message=f"Row {row} — The reported balance ({activity.reported_balance}) "
                        f"differs from the calculated balance ({calculated_balance}). "
                        "The calculated value will be used.",
                        source_row=row,
                        cell=f"{columns.get('balance', 'N')}{row}",
                        activity=description,
                        row_id=row_id,
                        resolution="Check the total scope and cumulative quantities.",
                    )
                )
            activity.reported_balance = calculated_balance

        if activity.total_scope is None and not activity.scope_unresolved:
            workbook.issues.append(
                Issue(
                    severity=SEVERITY_WARNING,
                    code="missing_scope",
                    message=f"Row {row} — Total scope is missing. Match this activity to an existing "
                    "project activity or enter an authorized value.",
                    source_row=row,
                    cell=f"{get_column_letter(columns.get('scope', 3))}{row}",
                    activity=description,
                    row_id=row_id,
                    resolution="Select the matching project activity or enter the total scope.",
                )
            )

        workbook.rows.append(activity)


def _extract_agency_row(workbook: ExtractedWorkbook, ws, row, columns, lookup, label_text, row_values) -> None:
    key = _agency_label_key(label_text)
    if key is None and "work done" in normalize_description(label_text):
        return
    # Value: first non-empty cell from column D onwards (merged ranges resolved).
    value = ""
    start_col = max(4, columns.get("scope", 3) + 1)
    for col in range(start_col, (ws.max_column or start_col) + 1):
        candidate = _cell_text(_merged_value(ws, lookup, row, col)).strip()
        if candidate:
            value = candidate
            break
    if key is None:
        return
    if value:
        workbook.agency.fields[key] = value
        workbook.agency.parsed[key] = _split_name_phone(value)


def _classify_duplicates(workbook: ExtractedWorkbook) -> None:
    priority = {
        "": 0,
        "similar": 1,
        "repeated_serial": 2,
        "exact": 3,
        "incomplete": 4,
        "quantity_conflict": 5,
        "serial_conflict": 6,
    }

    def set_class(row: ExtractedActivity, cls: str) -> None:
        if priority[cls] > priority.get(row.duplicate_class, 0):
            row.duplicate_class = cls

    by_serial: dict[str, list[ExtractedActivity]] = {}
    by_description: dict[str, list[ExtractedActivity]] = {}
    for row in workbook.rows:
        if row.serial:
            by_serial.setdefault(row.serial, []).append(row)
        by_description.setdefault(row.normalized_description, []).append(row)

    for _serial, group in by_serial.items():
        if len(group) < 2:
            continue
        descriptions = {r.normalized_description for r in group}
        for row in group:
            row.duplicate_with_rows = sorted(
                {r.source_row for r in group if r.source_row != row.source_row}
            )
            set_class(row, "serial_conflict" if len(descriptions) > 1 else "repeated_serial")

    for _description, group in by_description.items():
        if len(group) < 2:
            continue
        # Blank scopes do not create a quantity conflict on their own.
        scope_values = {r.total_scope for r in group if r.total_scope is not None}
        for index, row in enumerate(group):
            others = [r.source_row for r in group if r.source_row != row.source_row]
            row.duplicate_with_rows = sorted(set(row.duplicate_with_rows) | set(others))
            if index > 0:
                if len(scope_values) > 1:
                    set_class(row, "quantity_conflict")
                else:
                    set_class(row, "exact")
            else:
                if len(scope_values) > 1:
                    set_class(row, "quantity_conflict")
                else:
                    set_class(row, "similar")
            if row.total_scope is None and len(group) > 1:
                set_class(row, "incomplete")

    for row in workbook.rows:
        if row.duplicate_class and row.duplicate_class != "exact":
            workbook.issues.append(
                Issue(
                    severity=SEVERITY_WARNING,
                    code=f"duplicate_{row.duplicate_class}",
                    message=f"Row {row.source_row} — This activity may already be included in row "
                    f"{', '.join(str(r) for r in row.duplicate_with_rows) or 'another row'}. "
                    "Choose how to treat it before importing.",
                    source_row=row.source_row,
                    activity=row.description,
                    row_id=row.row_id,
                    resolution="Use this row, ignore it, or map it to another activity.",
                )
            )


def _post_parse_validation(workbook: ExtractedWorkbook) -> None:
    if not workbook.rows:
        workbook.issues.append(
            Issue(
                severity=SEVERITY_ERROR,
                code="no_activities",
                message="No work activities were found in this workbook.",
                resolution="Check that the sheet contains the standard activity table.",
            )
        )
    if not workbook.manpower:
        workbook.issues.append(
            Issue(
                severity=SEVERITY_INFO,
                code="no_manpower",
                message="No manpower rows were found in this workbook.",
                resolution="Manpower can be entered later if required.",
            )
        )
