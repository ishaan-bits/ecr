"""Project and activity matching for Excel imports.

Matching is deny-by-default: only projects the authenticated employee may
create reports for are considered, and unmatched rows are surfaced for
manual selection rather than guessed at.
"""
from __future__ import annotations

import re
from difflib import SequenceMatcher
from decimal import Decimal
from typing import Iterable, Optional

from apps.projects.models import Project, ProjectActivity
from apps.reporting.imports.base import ExtractedActivity, normalize_description

FUZZY_THRESHOLD = 0.92


def normalize_identifier(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip()).lower()


def strip_unit_hint(normalized: str) -> str:
    """Drop a trailing unit hint such as ``(km)`` from a normalised description."""
    return re.sub(r"\s*\([^)]{1,12}\)\s*$", "", normalized or "").strip()


def match_project(
    identifier: str,
    candidate_projects: Iterable[Project],
) -> tuple[Optional[Project], str, list[dict]]:
    """Return (project, method, candidates).

    method: ``selected`` | ``unique_match`` | ``ambiguous`` | ``no_match``
    """
    candidates = list(candidate_projects)
    if not identifier:
        return None, "no_match", []
    needle = normalize_identifier(identifier)
    scored: list[tuple[int, Project]] = []
    for project in candidates:
        fields = [
            normalize_identifier(project.project_code),
            normalize_identifier(project.project_name),
            normalize_identifier(project.section_name or ""),
        ]
        best = 0
        for field in fields:
            if not field:
                continue
            if needle == field:
                best = max(best, 100)
            elif needle in field or field in needle:
                best = max(best, 80)
            elif SequenceMatcher(None, needle, field).ratio() >= 0.75:
                best = max(best, 60)
        if best:
            scored.append((best, project))
    scored.sort(key=lambda item: (-item[0], item[1].project_code))
    if not scored:
        return None, "no_match", []
    if len(scored) == 1 or (len(scored) > 1 and scored[0][0] > scored[1][0]):
        return scored[0][1], "unique_match", _candidate_dicts(scored[:5])
    return None, "ambiguous", _candidate_dicts(scored[:5])


def _candidate_dicts(scored: list[tuple[int, Project]]) -> list[dict]:
    return [
        {
            "id": project.id,
            "project_code": project.project_code,
            "project_name": project.project_name,
            "division": project.division_id,
            "division_name": project.division.name,
            "division_code": project.division.code,
            "score": score,
        }
        for score, project in scored
    ]


def unit_compatible(unit_hint: str, activity: ProjectActivity) -> bool:
    """True when the workbook unit hint does not contradict the activity unit."""
    hint = normalize_description(unit_hint)
    if not hint:
        return True
    symbols = {
        normalize_description(activity.unit.symbol or ""),
        normalize_description(activity.unit.code),
        normalize_description(activity.unit.name),
    }
    symbols.discard("")
    if not symbols:
        return True
    hint_core = hint.strip("(). ")
    for symbol in symbols:
        if hint_core == symbol or hint_core in symbol or symbol in hint_core:
            return True
    # Common unit spellings.
    aliases = {
        "nos": {"no", "nos", "number", "numbers", "nos."},
        "km": {"km", "kilometre", "kilometres", "kilometer", "kilometers"},
        "pair": {"pair", "pairs"},
        "job": {"job", "jobs"},
        "stn": {"stn", "station", "stations"},
    }
    for alias_group in aliases.values():
        if hint_core in alias_group and symbols & alias_group:
            return True
    return False


def match_activities(
    extracted_rows: list[ExtractedActivity],
    project: Optional[Project],
    saved_mappings: Optional[dict[str, int]] = None,
) -> dict[str, dict]:
    """Match extracted rows to project activities.

    Returns {row_id: {activity_id, activity_code, activity_name, unit_symbol,
    match_status, candidates}}. ``match_status`` is one of
    ``saved_mapping`` | ``exact`` | ``fuzzy`` | ``unmatched``.
    """
    result: dict[str, dict] = {}
    if project is None:
        for row in extracted_rows:
            result[row.row_id] = {
                "activity_id": None,
                "match_status": "unmatched",
                "candidates": [],
            }
        return result

    activities = list(
        project.activities.select_related("unit").filter(is_active=True)
    )
    saved_mappings = saved_mappings or {}
    by_normalized: dict[str, list[ProjectActivity]] = {}
    for activity in activities:
        by_normalized.setdefault(normalize_description(activity.activity_name), []).append(activity)

    for row in extracted_rows:
        entry: dict = {
            "activity_id": None,
            "activity_code": None,
            "activity_name": None,
            "unit_symbol": None,
            "match_status": "unmatched",
            "candidates": [],
            "unit_mismatch": False,
        }
        core = strip_unit_hint(row.normalized_description)
        # 1. Previously confirmed mapping for this project.
        saved_id = saved_mappings.get(row.normalized_description) or saved_mappings.get(core)
        saved_activity = next((a for a in activities if a.id == saved_id), None)
        if saved_activity is not None:
            entry.update(
                activity_id=saved_activity.id,
                activity_code=saved_activity.activity_code,
                activity_name=saved_activity.activity_name,
                unit_symbol=saved_activity.unit_symbol,
                match_status="saved_mapping",
                unit_mismatch=not unit_compatible(row.unit_hint, saved_activity),
            )
            result[row.row_id] = entry
            continue

        # 2. Stable activity code appearing in the workbook description.
        code_hit = next(
            (
                a
                for a in activities
                if a.activity_code
                and (
                    a.activity_code.lower() in row.normalized_description
                    or a.activity_code.lower() in core
                )
            ),
            None,
        )
        exact_hits = by_normalized.get(row.normalized_description) or (
            by_normalized.get(core) if core else None
        ) or []
        # 3. Exact normalised name (prefer compatible units).
        exact = None
        for candidate in exact_hits:
            if unit_compatible(row.unit_hint, candidate):
                exact = candidate
                break
        if exact is None and code_hit is not None and normalize_description(
            code_hit.activity_name
        ) in (row.normalized_description, core):
            exact = code_hit
        if exact is not None:
            entry.update(
                activity_id=exact.id,
                activity_code=exact.activity_code,
                activity_name=exact.activity_name,
                unit_symbol=exact.unit_symbol,
                match_status="exact",
                unit_mismatch=False,
            )
            result[row.row_id] = entry
            continue

        # Near-name hits with a unit contradiction: surface as unmatched with
        # the near activity as a suggestion (never auto-match).
        if exact_hits:
            near = exact_hits[0]
            entry.update(
                candidates=[_candidate(near, 95)],
                unit_mismatch=True,
                match_status="unmatched",
            )
            result[row.row_id] = entry
            continue

        # 5. Suggested approximate text match requiring confirmation.
        needle = core or row.normalized_description
        best_score = 0.0
        best_activity: Optional[ProjectActivity] = None
        for activity in activities:
            ratio = SequenceMatcher(
                None, needle, normalize_description(activity.activity_name)
            ).ratio()
            if ratio > best_score:
                best_score, best_activity = ratio, activity
        if best_activity is not None and best_score >= FUZZY_THRESHOLD:
            entry.update(
                candidates=[_candidate(best_activity, round(best_score * 100))],
                match_status="unmatched",
            )
        result[row.row_id] = entry
    return result


def _candidate(activity: ProjectActivity, score: int) -> dict:
    return {
        "id": activity.id,
        "activity_code": activity.activity_code,
        "activity_name": activity.activity_name,
        "unit_symbol": activity.unit_symbol,
        "score": score,
    }


def candidate_activities(project: Project) -> list[dict]:
    return [
        {
            "id": activity.id,
            "activity_code": activity.activity_code,
            "activity_name": activity.activity_name,
            "unit_symbol": activity.unit_symbol,
            "total_quantity": str(activity.total_quantity),
        }
        for activity in project.activities.select_related("unit")
        .filter(is_active=True)
        .order_by("display_order", "activity_code")
    ]
