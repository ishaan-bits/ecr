"""Common structured representation for extracted Excel workbooks.

Template parsers produce these structures; they never touch the database.
All quantities are normalised to three decimal places so that downstream
reconciliation and display are free of floating-point artefacts.
"""
from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any, Optional

import openpyxl

QUANT = Decimal("0.001")

SEVERITY_ERROR = "error"
SEVERITY_WARNING = "warning"
SEVERITY_INFO = "info"

# Container/worksheet safety limits shared by every template parser.
MAX_SHEETS = 20
MAX_ROWS = 2000
MAX_COLUMNS = 60
MAX_ZIP_ENTRIES = 2000
MAX_UNCOMPRESSED_BYTES = 60 * 1024 * 1024


def normalize_description(text: Any) -> str:
    """Canonical activity-description key: lowercase, single-spaced."""
    if text is None:
        return ""
    return re.sub(r"\s+", " ", str(text).strip()).lower()


def load_workbook_pair(data: bytes):
    """Validate the container, then return (formula_wb, value_wb)."""
    if not data:
        raise WorkbookRejected("The uploaded file is empty.")
    if data[:2] != b"PK":
        raise WorkbookRejected(
            "This file is not a supported Excel workbook. Please upload an .xlsx file.",
            "unsupported_format",
        )
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise WorkbookRejected(
            "This workbook could not be opened. It may be password-protected or damaged.",
            "unreadable_workbook",
        )
    with archive:
        infos = archive.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            raise WorkbookRejected(
                "This workbook contains too many parts and was not processed.",
                "workbook_too_large",
            )
        total = sum(i.file_size for i in infos)
        if total > MAX_UNCOMPRESSED_BYTES:
            raise WorkbookRejected(
                "This workbook is too large to process safely.", "workbook_too_large"
            )
        for info in infos:
            name = info.filename.lower()
            if "vbaproject" in name or (name.endswith(".bin") and "vba" in name):
                raise WorkbookRejected(
                    "Macro-enabled workbooks are not supported. Please save as .xlsx and try again.",
                    "unsupported_format",
                )
            if "externallinks" in name:
                raise WorkbookRejected(
                    "This workbook links to other files. Remove external links and try again.",
                    "unsupported_format",
                )
    try:
        formulas = openpyxl.load_workbook(io.BytesIO(data), data_only=False)
        values = openpyxl.load_workbook(io.BytesIO(data), data_only=True)
    except Exception:
        raise WorkbookRejected(
            "This workbook could not be opened. It may be password-protected or damaged.",
            "unreadable_workbook",
        )
    if len(formulas.sheetnames) > MAX_SHEETS:
        formulas.close()
        values.close()
        raise WorkbookRejected(
            "This workbook contains too many worksheets.", "workbook_too_large"
        )
    return formulas, values


class WorkbookRejected(Exception):
    """The uploaded file cannot be processed; message is user-facing."""

    def __init__(self, message: str, code: str = "invalid_workbook"):
        super().__init__(message)
        self.message = message
        self.code = code


def to_decimal(value: Any) -> Optional[Decimal]:
    """Normalise a numeric cell to 3dp Decimal; None for blank/unusable."""
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, Decimal):
        number = value
    else:
        try:
            number = Decimal(str(value))
        except (InvalidOperation, ValueError, TypeError):
            return None
    try:
        return number.quantize(QUANT)
    except (InvalidOperation, ValueError):
        return None


@dataclass
class Issue:
    severity: str
    code: str
    message: str
    source_row: Optional[int] = None
    cell: Optional[str] = None
    activity: Optional[str] = None
    row_id: Optional[str] = None
    resolution: str = ""

    def as_dict(self) -> dict:
        return {
            "severity": self.severity,
            "code": self.code,
            "message": self.message,
            "source_row": self.source_row,
            "cell": self.cell,
            "activity": self.activity,
            "row_id": self.row_id,
            "resolution": self.resolution,
        }


@dataclass
class ExtractedDay:
    index: int  # 1..7
    date: Optional[date]
    column: str  # source column letter

    def as_dict(self) -> dict:
        return {"index": self.index, "date": self.date.isoformat() if self.date else None, "column": self.column}


@dataclass
class ExtractedPeriod:
    start: Optional[date] = None
    end: Optional[date] = None
    days: list[ExtractedDay] = field(default_factory=list)
    reference_date: Optional[date] = None  # "Upto" heading date
    previous_cumulative_date: Optional[date] = None
    cumulative_header_date: Optional[date] = None
    period_raw: str = ""

    @property
    def dates(self) -> list[Optional[date]]:
        return [d.date for d in self.days]


@dataclass
class ExtractedActivity:
    row_id: str
    source_row: int
    serial: Optional[str] = None
    description: str = ""
    normalized_description: str = ""
    unit_hint: str = ""
    total_scope: Optional[Decimal] = None
    scope_unresolved: bool = False
    opening_cumulative: Optional[Decimal] = None
    daily: list[Optional[Decimal]] = field(default_factory=lambda: [None] * 7)
    reported_total: Optional[Decimal] = None
    reported_cumulative: Optional[Decimal] = None
    reported_balance: Optional[Decimal] = None
    tdc_raw: Any = None
    tdc_date: Optional[date] = None
    tdc_text: str = ""
    remarks: str = ""
    include: bool = True
    # duplicate classification (filled by parser)
    duplicate_class: str = ""  # "", exact, repeated_serial, similar, incomplete, quantity_conflict, serial_conflict
    duplicate_with_rows: list[int] = field(default_factory=list)


@dataclass
class ExtractedManpower:
    label: str
    category: str
    values: list[Optional[int]] = field(default_factory=lambda: [None] * 7)  # per day, ints


@dataclass
class ExtractedAgency:
    fields: dict[str, str] = field(default_factory=dict)  # key -> raw text
    parsed: dict[str, dict] = field(default_factory=dict)  # key -> {name, phone}

    def get(self, key: str, part: str = "name") -> str:
        entry = self.parsed.get(key) or {}
        return str(entry.get(part) or "").strip()


@dataclass
class ExtractedWorkbook:
    template_code: str = ""
    template_version: str = ""
    worksheet: str = ""
    title: str = ""
    project_identifier: str = ""  # e.g. "DES-SPP"
    project_category: str = ""  # e.g. "ABS"
    period: ExtractedPeriod = field(default_factory=ExtractedPeriod)
    rows: list[ExtractedActivity] = field(default_factory=list)
    manpower: list[ExtractedManpower] = field(default_factory=list)
    agency: ExtractedAgency = field(default_factory=ExtractedAgency)
    issues: list[Issue] = field(default_factory=list)

    @property
    def main_rows(self) -> list[ExtractedActivity]:
        return [r for r in self.rows if r.serial is not None or r.description]

    @property
    def additional_rows(self) -> list[ExtractedActivity]:
        """Rows beyond the first occurrence of a serial number (review rows)."""
        seen: set[str] = set()
        extra = []
        for row in self.rows:
            key = row.serial or ""
            if key and key in seen:
                extra.append(row)
            elif key:
                seen.add(key)
        return extra
