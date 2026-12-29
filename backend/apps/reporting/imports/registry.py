"""Lightweight template registry.

Parsers are pure functions over workbook bytes: they detect, extract and
normalise, and never create database records. New departmental formats are
added by registering another module exposing ``detect_template`` and
``parse``.
"""
from __future__ import annotations

from typing import Optional

from apps.reporting.imports import base
from apps.reporting.imports.templates import abs_weekly_v1

_REGISTRY = [
    abs_weekly_v1,
]


def detect(data: bytes) -> Optional[object]:
    """Return the first template module whose detector accepts the workbook."""
    for template in _REGISTRY:
        try:
            formulas, _values = base.load_workbook_pair(data)
        except base.WorkbookRejected:
            raise
        except Exception:
            continue
        try:
            if template.detect_template(formulas):
                return template
        finally:
            formulas.close()
    return None


def parse(data: bytes, template_code: Optional[str] = None) -> base.ExtractedWorkbook:
    """Parse the workbook with the selected (or detected) template."""
    if template_code:
        for template in _REGISTRY:
            if template.TEMPLATE_CODE == template_code:
                return template.parse(data)
        raise base.WorkbookRejected(
            "This reporting template is not supported yet.", "unknown_template"
        )
    template = detect(data)
    if template is None:
        raise base.WorkbookRejected(
            "We could not recognise this reporting template. "
            "Please upload the standard daily/weekly progress sheet.",
            "unknown_template",
        )
    return template.parse(data)
