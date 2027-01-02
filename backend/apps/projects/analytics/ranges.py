"""Date-range resolution for the analytics endpoints.

Boundaries are Asia/Kolkata calendar days (Django's TIME_ZONE). Report dates
are DateFields, so no timezone conversion is ever applied to them.
"""
from __future__ import annotations

from datetime import datetime, timedelta

from django.utils import timezone
from rest_framework.exceptions import ValidationError

OVERVIEW_PRESETS = (
    "today",
    "yesterday",
    "7d",
    "30d",
    "90d",
    "month",
    "prev_month",
    "quarter",
    "fy",
    "custom",
)
REPORTING_PRESETS = ("7d", "14d", "30d", "custom")

_LABELS = {
    "today": "Today",
    "yesterday": "Yesterday",
    "7d": "Last 7 days",
    "14d": "Last 14 days",
    "30d": "Last 30 days",
    "90d": "Last 90 days",
    "month": "This month",
    "prev_month": "Previous month",
    "quarter": "This quarter",
    "fy": "Financial year",
    "custom": "Custom range",
}


def _parse_iso(raw, field: str):
    try:
        return datetime.strptime(str(raw).strip(), "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise ValidationError(f"{field} must be in YYYY-MM-DD format.")


def _preset(key: str, today):
    if key in ("today", "yesterday"):
        day = today if key == "today" else today - timedelta(days=1)
        return day, day, _LABELS[key]
    if key.endswith("d"):
        count = int(key[:-1])
        return today - timedelta(days=count - 1), today, _LABELS[key]
    if key == "month":
        return today.replace(day=1), today, _LABELS[key]
    if key == "prev_month":
        first_this_month = today.replace(day=1)
        last_prev = first_this_month - timedelta(days=1)
        return last_prev.replace(day=1), last_prev, _LABELS[key]
    if key == "quarter":
        quarter_start_month = ((today.month - 1) // 3) * 3 + 1
        return today.replace(month=quarter_start_month, day=1), today, _LABELS[key]
    if key == "fy":
        # Indian financial year: 1 April – 31 March.
        if today.month >= 4:
            start = today.replace(month=4, day=1)
        else:
            start = today.replace(year=today.year - 1, month=4, day=1)
        return start, today, _LABELS[key]
    raise ValidationError(f"Unknown range preset: {key}.")


def resolve_range(params: dict, default: str = "30d", presets=OVERVIEW_PRESETS) -> dict:
    """Resolve ``range`` / ``from`` / ``to`` into inclusive calendar-day bounds.

    ``from`` and ``to`` override the preset when both are supplied; the
    ``custom`` preset requires both. The end date is never in the future:
    analytics never project past Asia/Kolkata today.
    """
    key = str(params.get("range") or default or "").strip()
    if key not in presets:
        raise ValidationError("range must be one of: " + ", ".join(presets) + ".")
    raw_from, raw_to = params.get("from"), params.get("to")
    today = timezone.localdate()

    if key == "custom" or (raw_from and raw_to):
        if not (raw_from and raw_to):
            raise ValidationError("from and to are both required for a custom range.")
        date_from = _parse_iso(raw_from, "from")
        date_to = _parse_iso(raw_to, "to")
        if date_from > date_to:
            raise ValidationError("from must be on or before to.")
        label = _LABELS["custom"]
    elif raw_from or raw_to:
        raise ValidationError("Provide both from and to (YYYY-MM-DD), or neither.")
    else:
        date_from, date_to, label = _preset(key, today)

    if date_to > today:
        date_to = today
    return {"from": date_from, "to": date_to, "label": label}
