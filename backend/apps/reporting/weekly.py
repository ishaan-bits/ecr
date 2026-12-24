"""Weekly progress report construction and Excel export."""
from __future__ import annotations

from datetime import date
import re
from decimal import Decimal
from io import BytesIO

from django.http import HttpResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from apps.core.progress import (
    CONTRIBUTING_STATUSES,
    dates_between,
    opening_before_period,
    period_progress,
    completion_percent,
)
from apps.projects.models import Project


def build_weekly_report(project: Project, start: date, end: date) -> dict:
    if end < start:
        raise ValueError("Reporting period end date must not be before the start date.")
    if (end - start).days >= 366:
        raise ValueError('Choose a reporting period of at most 366 days.')
    dates = dates_between(start, end)
    activities = list(
        project.activities.select_related("unit").filter(is_active=True).order_by(
            "display_order", "activity_code"
        )
    )

    rows = []
    for activity in activities:
        planned = activity.total_quantity or Decimal("0")
        opening_week = opening_before_period(activity, start)
        daily = {}
        for day in dates:
            daily[day.isoformat()] = float(period_progress(activity, day, day))
        period_total = period_progress(activity, start, end)
        cumulative = opening_week + period_total
        remaining = planned - cumulative
        percent = completion_percent(cumulative, planned)
        rows.append(
            {
                "activity_id": activity.id,
                "activity_code": activity.activity_code,
                "activity_name": activity.activity_name,
                "unit_code": activity.unit.code,
                "unit_symbol": activity.unit.symbol or activity.unit.code,
                "total_quantity": float(planned),
                "opening_completed": float(activity.opening_completed or Decimal("0")),
                "opening_week": float(opening_week),
                "daily": daily,
                "period_total": float(period_total),
                "cumulative_completed": float(cumulative),
                "remaining_quantity": float(remaining),
                "completion_percent": float(percent) if percent is not None else None,
                "target_date": activity.target_date.isoformat() if activity.target_date else None,
                "remarks": activity.remarks,
                "over_completed": remaining < 0,
            }
        )

    measurable = [r["completion_percent"] for r in rows if r["completion_percent"] is not None]
    indicative = None
    if measurable:
        capped = [min(p, 100.0) for p in measurable]
        indicative = round(sum(capped) / len(capped), 1)

    return {
        "project": {
            "id": project.id,
            "project_code": project.project_code,
            "project_name": project.project_name,
            "division": project.division_id,
            "division_name": project.division.name,
            "division_code": project.division.code,
            "category": project.category,
            "category_label": project.get_category_display(),
            "contractor_name": project.contractor.agency_name if project.contractor_id else None,
            "railway_site_supervisor": project.railway_site_supervisor,
            "agency_site_supervisor": project.agency_site_supervisor,
            "target_date": project.target_date.isoformat() if project.target_date else None,
            "status": project.status,
            "status_label": project.get_status_display(),
        },
        "period": {
            "start": start.isoformat(),
            "end": end.isoformat(),
            "dates": [d.isoformat() for d in dates],
        },
        "rows": rows,
        "summary": {
            "activities": len(rows),
            "indicative_progress": indicative,
            "measurable_activities": len(measurable),
            "activities_with_progress": sum(1 for r in rows if r["period_total"] > 0),
        },
        "methodology": (
            "Weekly progress is the sum of eligible daily progress entries inside the "
            "selected period. Draft reports are excluded. Indicative progress is the "
            "unweighted average of measurable activity completion percentages, capped "
            "at 100 percent per activity. This is a demonstration methodology, not an "
            "official railway progress calculation."
        ),
    }


def export_weekly_excel(payload: dict, filename: str | None = None) -> HttpResponse:
    project = payload["project"]
    period = payload["period"]
    rows = payload["rows"]

    wb = Workbook()
    ws = wb.active
    ws.title = "Weekly Progress"

    thin = Side(style="thin", color="B7C0CA")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    header_fill = PatternFill("solid", fgColor="142638")
    sub_fill = PatternFill("solid", fgColor="E8EDF2")
    header_font = Font(bold=True, color="FFFFFF", size=10)
    sub_font = Font(bold=True, size=10)
    title_font = Font(bold=True, size=13, color="17212B")

    ws["A1"] = "East Central Railway - Signal and Telecommunication Department"
    ws["A1"].font = title_font
    ws["A2"] = f"Weekly Progress Report: {project['project_code']} - {project['project_name']}"
    ws["A2"].font = Font(bold=True, size=11)
    ws["A3"] = f"Division: {project['division_name']} ({project['division_code']})"
    ws["A4"] = f"Reporting period: {period['start']} to {period['end']}"
    ws["A5"] = f"Contractor / Agency: {project['contractor_name'] or 'Not applicable'}"
    ws["A6"] = "Generated by the ECR S&T Management System (demonstration prototype)."
    ws["A6"].font = Font(italic=True, size=9, color="64748B")

    dates = period["dates"]
    fixed_cols = [
        "Sl.",
        "Activity Code",
        "Activity Description",
        "Unit",
        "Total Scope",
        "Opening Completed",
        "Opening for Week",
    ]
    daily_start_col = len(fixed_cols) + 1
    trailing_cols = [
        "Progress During Week",
        "Cumulative Completed",
        "Remaining Work",
        "Completion %",
        "Target Date",
        "Remarks",
    ]
    header_row = 8
    all_headers = fixed_cols + [d[5:] for d in dates] + trailing_cols

    for col, value in enumerate(all_headers, start=1):
        cell = ws.cell(row=header_row, column=col, value=value)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = border
    ws.row_dimensions[header_row].height = 34

    for index, row in enumerate(rows, start=1):
        excel_row = header_row + index
        values = [
            index,
            row["activity_code"],
            row["activity_name"],
            row["unit_symbol"],
            row["total_quantity"],
            row["opening_completed"],
            row["opening_week"],
        ]
        for offset, day in enumerate(dates):
            values.append(row["daily"].get(day, 0))
        values += [
            row["period_total"],
            row["cumulative_completed"],
            row["remaining_quantity"],
            row["completion_percent"],
            row["target_date"],
            row["remarks"],
        ]
        for col, value in enumerate(values, start=1):
            cell = ws.cell(row=excel_row, column=col, value=value)
            cell.border = border
            cell.font = Font(size=10)
            if col >= 5 and col != len(all_headers):
                cell.number_format = "#,##0.000"
                cell.alignment = Alignment(horizontal="right")
            elif col == len(all_headers):
                cell.alignment = Alignment(horizontal="left", wrap_text=True)
            else:
                cell.alignment = Alignment(horizontal="left", wrap_text=True)
        pct_col = daily_start_col + len(dates) + 3
        ws.cell(row=excel_row, column=pct_col).number_format = "0.0"

    total_row = header_row + len(rows) + 1
    ws.cell(row=total_row, column=1, value="").border = border
    label = ws.cell(row=total_row, column=3, value="Indicative project progress (average of activity completion, capped at 100%)")
    label.font = sub_font
    label.fill = sub_fill
    for col in range(1, len(all_headers) + 1):
        ws.cell(row=total_row, column=col).fill = sub_fill
        ws.cell(row=total_row, column=col).border = border
    ws.cell(row=total_row, column=daily_start_col + len(dates) + 3,
            value=payload["summary"]["indicative_progress"]).number_format = "0.0"

    widths = {1: 5, 2: 14, 3: 44, 4: 8, 5: 12, 6: 14, 7: 14}
    for col, width in widths.items():
        ws.column_dimensions[get_column_letter(col)].width = width
    for offset in range(len(dates)):
        ws.column_dimensions[get_column_letter(daily_start_col + offset)].width = 11
    trailing_start = daily_start_col + len(dates)
    for offset, width in enumerate([16, 18, 15, 13, 13, 30]):
        ws.column_dimensions[get_column_letter(trailing_start + offset)].width = width

    ws.freeze_panes = ws.cell(row=header_row + 1, column=4)
    ws.auto_filter.ref = f"A{header_row}:{get_column_letter(len(all_headers))}{header_row + len(rows)}"

    note_row = total_row + 2
    ws.cell(row=note_row, column=1, value=payload["methodology"]).font = Font(
        italic=True, size=9, color="64748B"
    )

    # All workbook cells are static values, including user-entered labels.
    for row in ws.rows:
        for cell in row:
            if cell.data_type == 'f':
                cell.data_type = 's'
    stream = BytesIO()
    wb.save(stream)
    stream.seek(0)
    name = filename or f"weekly-report-{project['project_code']}-{period['start']}-to-{period['end']}.xlsx"
    response = HttpResponse(
        stream.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    name = re.sub(r'[^a-zA-Z0-9_.-]', '_', name)
    response["Content-Disposition"] = f'attachment; filename="{name}"'
    return response
