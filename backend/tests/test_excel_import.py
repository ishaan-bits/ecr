"""Excel import acceptance tests (upload → preview → correct → confirm).

Covers the incremental Excel feature end to end with synthetic .xlsx
fixtures: container safety, template parsing, matching, reconciliation,
duplicate handling, confirmation semantics and history permissions.
"""
from datetime import date, timedelta
from decimal import Decimal
from io import BytesIO
from secrets import token_urlsafe

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from openpyxl import Workbook
from rest_framework.test import APIClient

from apps.accounts.models import (
    SCOPE_ASSIGNED_RECORDS,
    SCOPE_DIVISION,
    SCOPE_PROJECT,
    SCOPE_ZONE,
    ApplicationRole,
    ProjectAssignment,
    RolePermission,
    UserRoleAssignment,
)
from apps.accounts.permissions import EXCEL_IMPORT_INITIALIZE_OPENING
from apps.organisation.models import Designation, EmployeeProfile, OrganisationUnit
from apps.projects.models import Project, ProjectActivity, UnitOfMeasure
from apps.reporting.models import DailyProgressEntry, DailyProgressReport, ExcelActivityMapping, ExcelImportBatch

PREVIEW_URL = "/api/v1/reports/excel/preview/"
HISTORY_URL = "/api/v1/reports/excel/"
WEEK_START = date(2025, 11, 17)
DAY1 = "2025-11-17"
DAY2 = "2025-11-18"
DAY3 = "2025-11-19"

CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


# --------------------------------------------------------------------------- #
# Synthetic workbook builder
# --------------------------------------------------------------------------- #
def make_workbook(
    rows=None,
    *,
    week_start=WEEK_START,
    upto="16/11/2025",
    prev_cum="16.09.25",
    title=None,
    sheet="DPR (TEST)",
    manpower=None,
    agency=None,
    work_done=True,
):
    """Build an .xlsx byte stream shaped like the departmental DPR sheet."""
    wb = Workbook()
    ws = wb.active
    ws.title = sheet
    ws["A1"] = title or (
        f"Daily/Weekly Work Progress of ABS (TEST-SPP)  Upto  {upto}"
    )
    ws["A2"] = "Sl No."
    ws["B2"] = "Item"
    ws["C2"] = "Total Scope"
    ws["D2"] = f"Cum. up to last Week ({prev_cum})"
    week_end = week_start + timedelta(days=6)
    ws["E2"] = (
        f"Prog. under current week "
        f"({week_start.strftime('%d.%m.%y')} to {week_end.strftime('%d.%m.%y')})"
    )
    ws.merge_cells("E2:K2")
    ws["M2"] = f"Cum. up to ({week_end.strftime('%d.%m.%y')})"
    ws["N2"] = "Balance"
    ws["O2"] = "TDC"
    ws["P2"] = "Remarks"
    for index in range(7):
        ws.cell(row=3, column=5 + index, value=f"D{index + 1}")
    ws.cell(row=3, column=12, value="Total")

    row_number = 4
    for spec in rows or []:
        if spec.get("serial") is not None:
            ws.cell(row=row_number, column=1, value=spec["serial"])
        if spec.get("description") is not None:
            ws.cell(row=row_number, column=2, value=spec["description"])
        if spec.get("scope") is not None:
            ws.cell(row=row_number, column=3, value=spec["scope"])
        if spec.get("opening") is not None:
            ws.cell(row=row_number, column=4, value=spec["opening"])
        for index, value in enumerate(spec.get("daily") or []):
            if value is not None:
                ws.cell(row=row_number, column=5 + index, value=value)
        for column, key in ((12, "total"), (13, "cum"), (14, "balance")):
            if spec.get(key) is not None:
                ws.cell(row=row_number, column=column, value=spec[key])
        if spec.get("tdc") is not None:
            ws.cell(row=row_number, column=15, value=spec["tdc"])
        if spec.get("remarks"):
            ws.cell(row=row_number, column=16, value=spec["remarks"])
        row_number += 1

    for label, values in manpower or []:
        ws.cell(row=row_number, column=2, value=label)
        for index, value in enumerate(values or []):
            if value is not None:
                ws.cell(row=row_number, column=5 + index, value=value)
        row_number += 1

    if work_done:
        ws.cell(row=row_number, column=1, value="WORK DONE BY")
        row_number += 1
    for label, value in agency or []:
        ws.cell(row=row_number, column=2, value=label)
        ws.cell(row=row_number, column=4, value=value)
        row_number += 1

    buffer = BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


def std_rows():
    return [
        {
            "serial": "1",
            "description": "Cable trenching (km)",
            "scope": 100,
            "opening": 10,
            "daily": [1, 2, None, None, None, None, None],
            "total": 3,
            "tdc": "31.12.2025",
        },
        {
            "serial": "2",
            "description": "Cable termination (nos)",
            "scope": 50,
            "opening": 0,
            "daily": [None, 1, None, None, None, None, None],
            "total": 1,
            "tdc": "Completed",
        },
    ]


def std_manpower():
    return [("No. of Labours", [5, 6, None, None, None, None, None])]


def std_agency():
    return [
        ("Name of Agency", "Technocom"),
        ("Agency Site Supervisor", "Abhijeet Mohanti - 9002226620"),
        ("Railway Site Supervisor", "R. Kumar - 9876543210"),
    ]


# --------------------------------------------------------------------------- #
# Base fixture
# --------------------------------------------------------------------------- #
class ExcelImportTestBase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.today = timezone.localdate()
        cls.division = OrganisationUnit.objects.create(
            name="Test Division", code="TSD", unit_type="division"
        )
        cls.unit_km = UnitOfMeasure.objects.create(
            code="KM", name="Kilometres", symbol="km"
        )
        cls.unit_nos = UnitOfMeasure.objects.create(
            code="NOS", name="Numbers", symbol="nos"
        )
        cls.project = Project.objects.create(
            project_code="TEST-ABS-001",
            project_name="ABS (TEST-SPP) Sonpur",
            category="ABS",
            division=cls.division,
            status="in_progress",
            start_date=cls.today - timedelta(days=60),
            target_date=cls.today + timedelta(days=60),
        )
        cls.other_project = Project.objects.create(
            project_code="TEST-OTH-002",
            project_name="Other Project",
            category="TELECOM",
            division=cls.division,
            status="in_progress",
            start_date=cls.today - timedelta(days=30),
            target_date=cls.today + timedelta(days=30),
        )
        cls.act_trench = ProjectActivity.objects.create(
            project=cls.project,
            activity_code="A01",
            activity_name="Cable trenching",
            unit=cls.unit_km,
            total_quantity=Decimal("100.000"),
            opening_completed=Decimal("10.000"),
            opening_reference_date=cls.today - timedelta(days=30),
            status="in_progress",
        )
        cls.act_lay = ProjectActivity.objects.create(
            project=cls.project,
            activity_code="A02",
            activity_name="Cable laying",
            unit=cls.unit_km,
            total_quantity=Decimal("200.000"),
            opening_completed=Decimal("0.000"),
            status="in_progress",
        )
        cls.act_term = ProjectActivity.objects.create(
            project=cls.project,
            activity_code="A03",
            activity_name="Cable termination",
            unit=cls.unit_nos,
            total_quantity=Decimal("50.000"),
            opening_completed=Decimal("0.000"),
            status="in_progress",
        )

        designation = Designation.objects.create(
            name="Junior Engineer", abbreviation="JE"
        )
        password = token_urlsafe(18)
        User = get_user_model()

        # Legacy field_engineer role retired by the three-tier migration: the
        # row exists but is inactive, so its assignment grants nothing.
        cls.legacy_role = ApplicationRole.objects.create(
            code="field_engineer",
            name="Field Engineer",
            description="Legacy role retired by the three-tier migration.",
            is_active=False,
        )

        def make_user(username, role, scope, unit, project=None):
            user = User.objects.create_user(username=username, password=password)
            EmployeeProfile.objects.create(
                user=user,
                display_name=username,
                role=role,
                designation=designation,
                unit=unit,
            )
            profile = user.employee_profile
            UserRoleAssignment.objects.create(
                profile=profile,
                role=ApplicationRole.objects.get(code=role),
                scope_type=scope,
                unit=unit if scope != SCOPE_ZONE else None,
                project=project,
            )
            if scope == SCOPE_ASSIGNED_RECORDS and project:
                ProjectAssignment.objects.create(
                    profile=profile, project=project, is_active=True, responsibility=role
                )
            return user

        # SSE assigned to the import project (the default uploader).
        cls.uploader = make_user(
            "excel.sse", "sse", SCOPE_ASSIGNED_RECORDS, cls.division, cls.project
        )
        # Unrelated SSE on the other project (negative / isolation cases).
        cls.other_sse = make_user(
            "excel.out", "sse", SCOPE_ASSIGNED_RECORDS, cls.division, cls.other_project
        )
        # Deputy CSTE of the division (scoped import history + review queue).
        cls.deputy = make_user(
            "excel.dep", "deputy_cste", SCOPE_DIVISION, cls.division
        )
        # Legacy inactive-role user: assignment exists, role is retired.
        cls.viewer = make_user(
            "excel.view", "field_engineer", SCOPE_PROJECT, cls.division, cls.project
        )

    def setUp(self):
        from django.core.cache import cache

        cache.clear()
        self.client = APIClient()

    # -- helpers ---------------------------------------------------------- #
    def upload(self, rows=None, *, user=None, project_id=None, **workbook_kwargs):
        user = user or self.uploader
        content = make_workbook(
            rows if rows is not None else std_rows(),
            manpower=workbook_kwargs.pop("manpower", std_manpower()),
            agency=workbook_kwargs.pop("agency", std_agency()),
            **workbook_kwargs,
        )
        return self._upload_bytes(content, user=user, project_id=project_id)

    def _upload_bytes(self, content, *, user, project_id=None, filename="report.xlsx"):
        self.client.force_authenticate(user=user)
        payload = {"file": SimpleUploadedFile(filename, content, CONTENT_TYPE)}
        if project_id is not None:
            payload["project_id"] = str(project_id)
        return self.client.post(PREVIEW_URL, payload, format="multipart")

    def patch_batch(self, batch_id, corrections, *, user=None):
        self.client.force_authenticate(user=user or self.uploader)
        return self.client.patch(
            f"{HISTORY_URL}{batch_id}/", corrections, format="json"
        )

    def confirm(self, batch_id, options=None, *, user=None):
        self.client.force_authenticate(user=user or self.uploader)
        return self.client.post(
            f"{HISTORY_URL}{batch_id}/confirm/", options or {}, format="json"
        )

    @staticmethod
    def issue_codes(payload):
        return [issue["code"] for issue in payload.get("issues") or []]

    @staticmethod
    def errors(payload):
        return [
            issue
            for issue in payload.get("issues") or []
            if issue["severity"] == "error"
        ]


# --------------------------------------------------------------------------- #
# 1. Upload validation and security
# --------------------------------------------------------------------------- #
class UploadValidationTests(ExcelImportTestBase):
    def test_upload_requires_authentication(self):
        content = make_workbook(std_rows())
        response = self.client.post(
            PREVIEW_URL,
            {"file": SimpleUploadedFile("r.xlsx", content, CONTENT_TYPE)},
            format="multipart",
        )
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["error"], "authentication_required")

    def test_upload_denied_without_excel_permission(self):
        response = self.upload(user=self.viewer)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["error"], "permission_denied")

    def test_reject_csv_and_legacy_xls(self):
        for name in ("report.csv", "report.xls"):
            response = self._upload_bytes(
                b"not really a workbook",
                user=self.uploader,
                filename=name,
            )
            self.assertEqual(response.status_code, 400, name)
            self.assertEqual(response.json()["error"], "unsupported_format", name)

    def test_reject_macro_enabled_workbook(self):
        response = self._upload_bytes(
            b"PK\x03\x04macro", user=self.uploader, filename="report.xlsm"
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "unsupported_format")
        self.assertIn("Macro-enabled", response.json()["detail"])

    def test_reject_empty_file(self):
        response = self._upload_bytes(b"", user=self.uploader, filename="empty.xlsx")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "empty_file")

    def test_reject_oversized_file(self):
        with self.settings(EXCEL_IMPORT_MAX_BYTES=64):
            response = self._upload_bytes(
                b"x" * 128, user=self.uploader, filename="big.xlsx"
            )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "file_too_large")

    def test_reject_corrupt_bytes(self):
        response = self._upload_bytes(
            b"this is not a zip container at all", user=self.uploader, filename="bad.xlsx"
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "unsupported_format")

    def test_reject_unknown_template(self):
        wb = Workbook()
        wb.active["A1"] = "Just some unrelated spreadsheet"
        buffer = BytesIO()
        wb.save(buffer)
        response = self._upload_bytes(buffer.getvalue(), user=self.uploader)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "unknown_template")


# --------------------------------------------------------------------------- #
# 2. Workbook parsing
# --------------------------------------------------------------------------- #
class WorkbookParsingTests(ExcelImportTestBase):
    def test_parses_structure_period_days_and_dates(self):
        response = self.upload()
        self.assertEqual(response.status_code, 201)
        data = response.json()

        self.assertEqual(data["template"]["code"], "abs_weekly_progress")
        self.assertEqual(data["template"]["project_identifier"], "TEST-SPP")
        period = data["period"]
        self.assertEqual(period["start"], DAY1)
        self.assertEqual(period["end"], "2025-11-23")
        self.assertEqual(period["reference_date"], "2025-11-16")
        self.assertEqual(len(period["days"]), 7)
        self.assertEqual(period["days"][0]["date"], DAY1)
        self.assertEqual(period["days"][6]["date"], "2025-11-23")

        self.assertEqual(len(data["rows"]), 2)
        first = data["rows"][0]
        self.assertEqual(first["daily"][0]["value"], "1")
        self.assertEqual(first["daily"][1]["value"], "2")
        self.assertIsNone(first["daily"][2]["value"])
        self.assertEqual(first["total_scope"], "100")
        self.assertEqual(first["opening_cumulative"], "10")
        self.assertEqual(first["weekly_total"], "3")

        # Two-digit year in the "Upto" heading resolves inside the same year.
        response = self.upload(upto="16.11.25")
        self.assertEqual(response.json()["period"]["reference_date"], "2025-11-16")

    def test_blank_cells_stay_blank_and_zeros_preserved(self):
        rows = [
            {
                "serial": "1",
                "description": "Cable trenching (km)",
                "scope": 100,
                "opening": 10,
                "daily": [0, None, 0, None, None, None, None],
            }
        ]
        data = self.upload(rows).json()
        daily = data["rows"][0]["daily"]
        self.assertEqual(daily[0]["value"], "0")
        self.assertTrue(daily[0]["reported"])
        self.assertIsNone(daily[1]["value"])
        self.assertFalse(daily[1]["reported"])
        self.assertEqual(daily[2]["value"], "0")

    def test_negative_daily_value_is_blocking_error(self):
        rows = [
            {
                "serial": "1",
                "description": "Cable trenching (km)",
                "scope": 100,
                "opening": 0,
                "daily": [-1, None, None, None, None, None, None],
            }
        ]
        data = self.upload(rows).json()
        self.assertIn("negative_quantity", self.issue_codes(data))
        self.assertGreater(data["summary"]["errors"], 0)
        self.assertFalse(data["can_confirm"])

    def test_total_mismatch_warns_and_recomputed_value_used(self):
        rows = [
            {
                "serial": "1",
                "description": "Cable trenching (km)",
                "scope": 100,
                "opening": 10,
                "daily": [1, 2, None, None, None, None, None],
                "total": 99,
            }
        ]
        data = self.upload(rows).json()
        self.assertIn("total_mismatch", self.issue_codes(data))
        # The calculated value wins; the workbook total is never trusted.
        self.assertEqual(data["rows"][0]["weekly_total"], "3")
        warning = next(
            i for i in data["issues"] if i["code"] == "total_mismatch"
        )
        self.assertEqual(warning["severity"], "warning")

    def test_formula_scope_resolved_without_excel(self):
        rows = [
            {
                "serial": "1",
                "description": "Cable trenching (km)",
                "scope": "=44+47+80",
                "opening": 0,
                "daily": [1, None, None, None, None, None, None],
            }
        ]
        data = self.upload(rows).json()
        self.assertEqual(data["rows"][0]["total_scope"], "171")
        self.assertFalse(data["rows"][0]["scope_unresolved"])
        self.assertNotIn("scope_unresolved", self.issue_codes(data))

    def test_unresolved_formula_scope_blocks(self):
        rows = [
            {
                "serial": "1",
                "description": "Cable trenching (km)",
                "scope": "=X1+X2",
                "opening": 0,
                "daily": [1, None, None, None, None, None, None],
            }
        ]
        data = self.upload(rows).json()
        self.assertIn("scope_unresolved", self.issue_codes(data))
        self.assertTrue(data["rows"][0]["scope_unresolved"])
        self.assertFalse(data["can_confirm"])

    def test_manpower_extracted_at_date_level(self):
        data = self.upload().json()
        self.assertEqual(len(data["manpower"]), 1)
        entry = data["manpower"][0]
        self.assertEqual(entry["category"], "labour")
        self.assertEqual(entry["values"][0], 5)
        self.assertEqual(entry["values"][1], 6)
        self.assertIsNone(entry["values"][2])

    def test_agency_fields_parsed_and_name_phone_split(self):
        data = self.upload().json()
        parsed = data["agency"]["parsed"]
        self.assertEqual(parsed["agency_name"]["name"], "Technocom")
        self.assertEqual(parsed["agency_supervisor"]["name"], "Abhijeet Mohanti")
        self.assertEqual(parsed["agency_supervisor"]["phone"], "9002226620")
        self.assertEqual(parsed["railway_supervisor"]["name"], "R. Kumar")

    def test_tdc_dates_text_and_work_done_section(self):
        data = self.upload().json()
        rows = {row["serial"]: row for row in data["rows"]}
        self.assertEqual(rows["1"]["tdc_date"], "2025-12-31")
        self.assertEqual(rows["1"]["tdc_text"], "")
        self.assertIsNone(rows["2"]["tdc_date"])
        self.assertEqual(rows["2"]["tdc_text"], "Completed")


# --------------------------------------------------------------------------- #
# 3. Project and activity matching
# --------------------------------------------------------------------------- #
class ActivityMatchingTests(ExcelImportTestBase):
    def test_selected_project_with_mismatched_identifier_warns(self):
        response = self.upload(
            title="Daily/Weekly Work Progress of ABS (OTHER-SHEET)  Upto  16/11/2025",
            project_id=self.project.id,
        )
        data = response.json()
        self.assertEqual(response.status_code, 201)
        self.assertEqual(data["project_match_method"], "selected")
        self.assertIn("project_mismatch", self.issue_codes(data))

    def test_auto_matches_unique_visible_project(self):
        data = self.upload().json()
        self.assertEqual(data["project_match_method"], "unique_match")
        self.assertEqual(data["project"]["id"], self.project.id)
        matched = [r for r in data["rows"] if r["activity_id"]]
        self.assertEqual(len(matched), 2)
        self.assertTrue(all(r["match_status"] == "exact" for r in matched))

    def test_unmatched_project_blocks_confirmation(self):
        data = self.upload(
            title="Daily/Weekly Work Progress of ABS (NOSUCH-PROJ)  Upto  16/11/2025"
        ).json()
        self.assertIsNone(data["project"])
        self.assertIn("project_unmatched", self.issue_codes(data))
        self.assertFalse(data["can_confirm"])
        response = self.confirm(data["batch"]["id"])
        self.assertEqual(response.status_code, 400)

    def test_exact_activity_match_with_compatible_unit(self):
        data = self.upload().json()
        by_serial = {row["serial"]: row for row in data["rows"]}
        self.assertEqual(
            by_serial["1"]["activity_id"], self.act_trench.id
        )
        self.assertEqual(by_serial["1"]["match_status"], "exact")
        self.assertFalse(by_serial["1"]["unit_mismatch"])
        self.assertEqual(by_serial["2"]["activity_id"], self.act_term.id)

    def test_fuzzy_and_unit_contradiction_never_auto_match(self):
        rows = [
            {
                "serial": "1",
                "description": "Cable trenchhing (km)",
                "scope": 100,
                "opening": 0,
                "daily": [1, None, None, None, None, None, None],
            },
            {
                "serial": "2",
                "description": "Cable termination (km)",
                "scope": 50,
                "opening": 0,
                "daily": [1, None, None, None, None, None, None],
            },
        ]
        data = self.upload(rows).json()
        fuzzy, contradiction = data["rows"]
        # Near-name hit is only offered as a suggestion.
        self.assertIsNone(fuzzy["activity_id"])
        self.assertEqual(fuzzy["match_status"], "unmatched")
        self.assertTrue(fuzzy["candidates"])
        # Unit contradiction is surfaced, never auto-matched.
        self.assertIsNone(contradiction["activity_id"])
        self.assertTrue(contradiction["unit_mismatch"])
        self.assertIn("unit_mismatch", self.issue_codes(data))

    def test_out_of_scope_project_upload_reports_not_found(self):
        response = self.upload(project_id=self.other_project.id)
        self.assertEqual(response.status_code, 404, response.content)
        self.assertEqual(response.json()["error"], "project_not_found")
        # Out of scope is indistinguishable from a missing project.
        response = self.upload(project_id=999999)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["error"], "project_not_found")

    def test_saved_activity_mapping_reused_on_next_upload(self):
        rows = [
            {
                "serial": "9",
                "description": "Special work (nos)",
                "scope": 10,
                "opening": 0,
                "daily": [1, None, None, None, None, None, None],
            }
        ]
        data = self.upload(rows).json()
        row_id = data["rows"][0]["row_id"]
        self.assertIsNone(data["rows"][0]["activity_id"])

        patched = self.patch_batch(
            data["batch"]["id"], {"rows": {row_id: {"activity_id": self.act_term.id}}}
        ).json()
        self.assertEqual(patched["rows"][0]["activity_id"], self.act_term.id)
        self.assertFalse(patched["can_confirm"] and self.errors(patched))

        confirmed = self.confirm(data["batch"]["id"])
        self.assertEqual(confirmed.status_code, 200)
        self.assertTrue(
            ExcelActivityMapping.objects.filter(
                project=self.project,
                source_key="special work (nos)",
                activity=self.act_term,
            ).exists()
        )

        # The next upload of the same workbook reuses the saved mapping.
        second = self.upload(rows).json()
        self.assertEqual(second["rows"][0]["match_status"], "saved_mapping")
        self.assertEqual(second["rows"][0]["activity_id"], self.act_term.id)


# --------------------------------------------------------------------------- #
# 4. Reconciliation and duplicates
# --------------------------------------------------------------------------- #
class ReconciliationTests(ExcelImportTestBase):
    def _draft_report(self, day, activity, quantity, user=None):
        report = DailyProgressReport.objects.create(
            project=self.project,
            reporting_date=day,
            status="draft",
            submitted_by=user or self.uploader,
        )
        DailyProgressEntry.objects.create(
            report=report, activity=activity, quantity_completed=quantity
        )
        return report

    def test_reconciliation_statuses_new_unchanged_updated(self):
        # NEW: nothing exists yet.
        data = self.upload().json()
        statuses = {item["status"] for item in data["reconciliation"]}
        self.assertEqual(statuses, {"NEW"})

        # UNCHANGED: an owned draft already carries the same value.
        self._draft_report(date(2025, 11, 17), self.act_trench, Decimal("1.000"))
        data = self.upload().json()
        trench_day1 = next(
            item
            for item in data["reconciliation"]
            if item["activity_id"] == self.act_trench.id
            and item["date"] == DAY1
        )
        self.assertEqual(trench_day1["status"], "UNCHANGED")

        # UPDATED: same owned draft, different value.
        data = self.upload(
            [
                {
                    "serial": "1",
                    "description": "Cable trenching (km)",
                    "scope": 100,
                    "opening": 10,
                    "daily": [4, None, None, None, None, None, None],
                }
            ]
        ).json()
        trench_day1 = next(
            item
            for item in data["reconciliation"]
            if item["activity_id"] == self.act_trench.id
            and item["date"] == DAY1
        )
        self.assertEqual(trench_day1["status"], "UPDATED")

    def test_finalised_report_conflict_blocks_until_keep_existing(self):
        report = DailyProgressReport.objects.create(
            project=self.project,
            reporting_date=date(2025, 11, 17),
            status="approved",
            submitted_by=self.uploader,
        )
        DailyProgressEntry.objects.create(
            report=report, activity=self.act_trench, quantity_completed=Decimal("5.000")
        )

        data = self.upload().json()
        self.assertIn("report_conflict", self.issue_codes(data))
        self.assertFalse(data["can_confirm"])
        self.assertTrue(data["conflict_options"])
        response = self.confirm(data["batch"]["id"])
        self.assertEqual(response.status_code, 400)

        # Keep the existing value: the conflict is resolved and import proceeds.
        key = f"{self.act_trench.id}|{DAY1}"
        patched = self.patch_batch(
            data["batch"]["id"], {"conflict_resolutions": {key: "keep_existing"}}
        ).json()
        self.assertNotIn("report_conflict", self.issue_codes(patched))
        confirmed = self.confirm(data["batch"]["id"])
        self.assertEqual(confirmed.status_code, 200)

        report.refresh_from_db()
        self.assertEqual(report.status, "approved")
        entry = report.entries.get(activity=self.act_trench)
        self.assertEqual(entry.quantity_completed, Decimal("5.000"))

    def test_blank_day_and_excluded_rows_never_write(self):
        existing = self._draft_report(
            date(2025, 11, 18), self.act_trench, Decimal("7.000")
        )
        rows = [
            {
                "serial": "1",
                "description": "Cable trenching (km)",
                "scope": 100,
                "opening": 10,
                "daily": [1, None, None, None, None, None, None],
            },
            {
                "serial": "2",
                "description": "Cable termination (nos)",
                "scope": 50,
                "opening": 0,
                "daily": [None, 1, None, None, None, None, None],
            },
        ]
        data = self.upload(rows).json()
        row2_id = data["rows"][1]["row_id"]

        # Day 2 is selected only because of the row we are about to exclude.
        self.assertTrue(
            next(d for d in data["period"]["days"] if d["date"] == DAY2)["selected"]
        )
        patched = self.patch_batch(
            data["batch"]["id"], {"rows": {row2_id: {"include": False}}}
        ).json()
        self.assertEqual(patched["summary"]["errors"], 0)
        missing = next(
            item
            for item in patched["reconciliation"]
            if item["activity_id"] == self.act_trench.id and item["date"] == DAY2
        )
        self.assertEqual(missing["status"], "MISSING_IN_UPLOAD")

        confirmed = self.confirm(data["batch"]["id"])
        self.assertEqual(confirmed.status_code, 200)

        # Blank upload cells never erase the existing day-2 value.
        existing.refresh_from_db()
        entry = existing.entries.get(activity=self.act_trench)
        self.assertEqual(entry.quantity_completed, Decimal("7.000"))
        self.assertFalse(existing.entries.filter(activity=self.act_term).exists())

        # Day 1 was imported with the uploaded value.
        day1 = DailyProgressReport.objects.get(
            project=self.project, reporting_date=date(2025, 11, 17)
        )
        self.assertEqual(
            day1.entries.get(activity=self.act_trench).quantity_completed,
            Decimal("1.000"),
        )

    def test_exact_duplicates_ignored_by_default(self):
        duplicate = dict(std_rows()[0])
        data = self.upload([std_rows()[0], duplicate]).json()
        second = data["rows"][1]
        self.assertEqual(second["duplicate_class"], "exact")
        self.assertFalse(second["include"])
        self.assertEqual(second["duplicate_resolution"], "ignore")
        self.assertEqual(data["summary"]["errors"], 0)
        self.assertEqual(data["summary"]["additional_rows"], 1)

        confirmed = self.confirm(data["batch"]["id"])
        self.assertEqual(confirmed.status_code, 200)
        day1 = DailyProgressReport.objects.get(
            project=self.project, reporting_date=date(2025, 11, 17)
        )
        self.assertEqual(day1.entries.filter(activity=self.act_trench).count(), 1)

    def test_blocking_duplicate_requires_resolution(self):
        rows = [
            std_rows()[0],
            {
                "serial": "1",
                "description": "Cable termination (nos)",
                "scope": 50,
                "opening": 0,
                "daily": [None, 1, None, None, None, None, None],
            },
        ]
        data = self.upload(rows).json()
        self.assertIn("duplicate_unresolved", self.issue_codes(data))
        self.assertFalse(data["can_confirm"])
        response = self.confirm(data["batch"]["id"])
        self.assertEqual(response.status_code, 400)

        first_id, second_id = data["rows"][0]["row_id"], data["rows"][1]["row_id"]
        patched = self.patch_batch(
            data["batch"]["id"],
            {
                "rows": {
                    first_id: {"duplicate_resolution": "use"},
                    second_id: {"duplicate_resolution": "ignore"},
                }
            },
        ).json()
        self.assertNotIn("duplicate_unresolved", self.issue_codes(patched))
        self.assertEqual(patched["summary"]["errors"], 0)

        confirmed = self.confirm(data["batch"]["id"])
        self.assertEqual(confirmed.status_code, 200)
        day2 = DailyProgressReport.objects.get(
            project=self.project, reporting_date=date(2025, 11, 18)
        )
        self.assertTrue(day2.entries.filter(activity=self.act_trench).exists())

    def test_same_activity_conflicting_values_block(self):
        rows = [
            std_rows()[0],
            {
                "serial": "1",
                "description": "Cable trenching",
                "scope": 100,
                "opening": 10,
                "daily": [3, None, None, None, None, None, None],
            },
        ]
        data = self.upload(rows).json()
        self.assertIn("duplicate_unresolved", self.issue_codes(data))
        self.assertEqual(self.confirm(data["batch"]["id"]).status_code, 400)

        first_id, second_id = data["rows"][0]["row_id"], data["rows"][1]["row_id"]
        patched = self.patch_batch(
            data["batch"]["id"],
            {"rows": {first_id: {"duplicate_resolution": "use"}, second_id: {"duplicate_resolution": "use"}}},
        ).json()
        # Two included rows mapped to one activity with different values block.
        self.assertIn("same_activity_conflict", self.issue_codes(patched))
        self.assertEqual(self.confirm(data["batch"]["id"]).status_code, 400)

        # Excluding the duplicate clears the conflict.
        patched = self.patch_batch(
            data["batch"]["id"], {"rows": {second_id: {"duplicate_resolution": "ignore"}}}
        ).json()
        self.assertNotIn("same_activity_conflict", self.issue_codes(patched))
        self.assertEqual(patched["summary"]["errors"], 0)
        self.assertEqual(self.confirm(data["batch"]["id"]).status_code, 200)

        day1 = DailyProgressReport.objects.get(
            project=self.project, reporting_date=date(2025, 11, 17)
        )
        self.assertEqual(
            day1.entries.get(activity=self.act_trench).quantity_completed,
            Decimal("1.000"),
        )


# --------------------------------------------------------------------------- #
# 5. Confirmation, opening balances, history
# --------------------------------------------------------------------------- #
class ConfirmAndHistoryTests(ExcelImportTestBase):
    def test_confirm_creates_draft_reports_idempotently_with_manpower(self):
        data = self.upload().json()
        batch_id = data["batch"]["id"]
        # Only days that carry reported values are selected by default.
        self.assertEqual(
            [d["date"] for d in data["period"]["days"] if d["selected"]],
            [DAY1, DAY2],
        )
        self.assertTrue(
            data["can_confirm"],
            [(i["severity"], i["code"]) for i in data["issues"]],
        )

        confirmed = self.confirm(batch_id)
        self.assertEqual(confirmed.status_code, 200)
        body = confirmed.json()
        self.assertFalse(body["already_imported"])
        self.assertEqual(len(body["reports"]), 2)

        day1 = DailyProgressReport.objects.get(
            project=self.project, reporting_date=date(2025, 11, 17)
        )
        self.assertEqual(day1.status, "draft")
        self.assertEqual(
            day1.entries.get(activity=self.act_trench).quantity_completed,
            Decimal("1.000"),
        )
        # Date-level manpower snapshot stored once on the report.
        self.assertEqual(
            day1.manpower_categories,
            [{"category": "labour", "label": "No. of Labours", "value": 5}],
        )
        day2 = DailyProgressReport.objects.get(
            project=self.project, reporting_date=date(2025, 11, 18)
        )
        self.assertEqual(day2.manpower_categories[0]["value"], 6)
        self.assertEqual(
            day2.entries.get(activity=self.act_term).quantity_completed,
            Decimal("1.000"),
        )

        # Re-confirming the same batch is idempotent: no duplicate reports.
        again = self.confirm(batch_id)
        self.assertEqual(again.status_code, 200)
        self.assertTrue(again.json()["already_imported"])
        self.assertEqual(
            DailyProgressReport.objects.filter(project=self.project).count(), 2
        )

    def test_confirm_day_selection_excluded_rows_and_over_completion(self):
        # Day selection: only the chosen date is imported.
        data = self.upload().json()
        self.assertEqual(
            self.patch_batch(
                data["batch"]["id"], {"selected_dates": [DAY1]}
            ).status_code,
            200,
        )
        confirmed = self.confirm(data["batch"]["id"])
        self.assertEqual(confirmed.status_code, 200)
        self.assertEqual(
            DailyProgressReport.objects.filter(project=self.project).count(), 1
        )
        self.assertTrue(
            DailyProgressReport.objects.filter(
                project=self.project, reporting_date=date(2025, 11, 17)
            ).exists()
        )

        # Excluded rows are never written.
        data = self.upload().json()
        row2_id = data["rows"][1]["row_id"]
        self.patch_batch(data["batch"]["id"], {"rows": {row2_id: {"include": False}}})
        self.assertEqual(self.confirm(data["batch"]["id"]).status_code, 200)
        day2 = DailyProgressReport.objects.get(
            project=self.project, reporting_date=date(2025, 11, 18)
        )
        self.assertFalse(day2.entries.filter(activity=self.act_term).exists())
        self.assertTrue(day2.entries.filter(activity=self.act_trench).exists())

        # Over-completion is blocked, then allowed explicitly.
        rows = [
            {
                "serial": "1",
                "description": "Cable trenching (km)",
                "scope": 100,
                "opening": 10,
                "daily": [200, None, None, None, None, None, None],
            }
        ]
        data = self.upload(rows).json()
        self.assertIn("over_completion", self.issue_codes(data))
        blocked = self.confirm(data["batch"]["id"])
        self.assertEqual(blocked.status_code, 400)
        self.assertEqual(blocked.json()["error"], "over_completion")

        allowed = self.confirm(
            data["batch"]["id"], options={"allow_over_completion": True}
        )
        self.assertEqual(allowed.status_code, 200)

    def test_opening_initialization_denied_for_sse_without_grant(self):
        # DEFAULT_ROLES grants excel_import.initialize_opening_balance only
        # to deputy_cste, so the default SSE uploader must be refused.
        rows = [
            {
                "serial": "1",
                "description": "Cable laying (km)",
                "scope": 200,
                "opening": 25,
                "daily": [1, None, None, None, None, None, None],
            }
        ]
        data = self.upload(rows).json()
        self.assertFalse(data["can_initialize_opening"])
        self.assertIn("opening_initialization_denied", self.issue_codes(data))
        self.assertNotIn("opening_initialization", self.issue_codes(data))

        # Confirming with the explicit flag never writes the opening balance.
        self.patch_batch(data["batch"]["id"], {"initialize_opening": True})
        self.assertEqual(self.confirm(data["batch"]["id"]).status_code, 200)
        self.act_lay.refresh_from_db()
        self.assertEqual(self.act_lay.opening_completed, Decimal("0.000"))

    def test_opening_initialization_allowed_when_permission_is_granted(self):
        # A user granted excel_import.initialize_opening_balance (here the
        # SSE role is granted the code by an administrator) may initialize.
        RolePermission.objects.create(
            role=ApplicationRole.objects.get(code="sse"),
            code=EXCEL_IMPORT_INITIALIZE_OPENING,
        )
        rows = [
            {
                "serial": "1",
                "description": "Cable laying (km)",
                "scope": 200,
                "opening": 25,
                "daily": [1, None, None, None, None, None, None],
            }
        ]
        data = self.upload(rows).json()
        self.assertTrue(data["can_initialize_opening"])
        self.assertIn("opening_initialization", self.issue_codes(data))

        self.patch_batch(data["batch"]["id"], {"initialize_opening": True})
        self.assertEqual(self.confirm(data["batch"]["id"]).status_code, 200)
        self.act_lay.refresh_from_db()
        self.assertEqual(self.act_lay.opening_completed, Decimal("25.000"))
        self.assertEqual(self.act_lay.opening_reference_date, date(2025, 11, 16))

    def test_deputy_cste_cannot_reach_the_initialization_flow(self):
        # BUG (backend): DEFAULT_ROLES grants initialize_opening_balance to
        # deputy_cste only, but the preview resolves its project through
        # dpr.create visibility — which deputy_cste lacks — so the deputy's
        # batch view reports can_initialize_opening=False and can never
        # confirm an import. No default role can therefore initialize an
        # opening balance end to end (the SSE is denied, the deputy cannot
        # upload/confirm). Documented here; not fixed in backend code.
        rows = [
            {
                "serial": "1",
                "description": "Cable laying (km)",
                "scope": 200,
                "opening": 25,
                "daily": [1, None, None, None, None, None, None],
            }
        ]
        data = self.upload(rows).json()
        self.client.force_authenticate(user=self.deputy)
        detail = self.client.get(f"{HISTORY_URL}{data['batch']['id']}/")
        self.assertEqual(detail.status_code, 200)
        self.assertFalse(detail.json()["can_initialize_opening"])

    def test_confirm_with_submit_queues_reports_for_the_deputy(self):
        data = self.upload().json()
        confirmed = self.confirm(data["batch"]["id"], options={"submit": True})
        self.assertEqual(confirmed.status_code, 200)

        reports = DailyProgressReport.objects.filter(project=self.project)
        self.assertEqual(reports.count(), 2)
        self.assertEqual(set(reports.values_list("status", flat=True)), {"submitted"})
        self.assertEqual(reports.first().get_status_display(), "Pending review")

        # The division deputy sees them in the review queue and in
        # pending_actions.awaiting_verification.
        self.client.force_authenticate(user=self.deputy)
        queue = self.client.get("/api/v1/reports/daily/?queue=review")
        self.assertEqual(queue.status_code, 200)
        self.assertEqual(queue.json()["count"], 2)
        pending = self.client.get("/api/v1/dashboard/pending-actions/").json()
        self.assertEqual(pending["awaiting_verification"], 2)
        self.assertNotIn("awaiting_approval", pending)

    def test_confirm_without_submit_creates_drafts(self):
        data = self.upload().json()
        confirmed = self.confirm(data["batch"]["id"])
        self.assertEqual(confirmed.status_code, 200)
        reports = DailyProgressReport.objects.filter(project=self.project)
        self.assertEqual(reports.count(), 2)
        self.assertEqual(set(reports.values_list("status", flat=True)), {"draft"})
        # Drafts never reach the deputy's pending-verification counters.
        self.client.force_authenticate(user=self.deputy)
        pending = self.client.get("/api/v1/dashboard/pending-actions/").json()
        self.assertEqual(pending["awaiting_verification"], 0)
        verified = self.client.get("/api/v1/reports/daily/?status=verified")
        self.assertEqual(verified.json()["count"], 0)

    def test_history_visibility_cancel_and_expiry(self):
        data = self.upload().json()
        batch_id = data["batch"]["id"]

        # The uploader sees their own batch.
        self.client.force_authenticate(user=self.uploader)
        history = self.client.get(HISTORY_URL).json()["results"]
        self.assertIn(batch_id, [item["id"] for item in history])

        # A Deputy CSTE sees batches inside their jurisdiction.
        self.client.force_authenticate(user=self.deputy)
        history = self.client.get(HISTORY_URL).json()["results"]
        self.assertIn(batch_id, [item["id"] for item in history])

        # A viewer without import history permission is refused.
        self.client.force_authenticate(user=self.viewer)
        response = self.client.get(HISTORY_URL)
        self.assertEqual(response.status_code, 403)

        # Another field user cannot read or correct someone else's batch.
        self.client.force_authenticate(user=self.other_sse)
        self.assertEqual(self.client.get(f"{HISTORY_URL}{batch_id}/").status_code, 404)
        response = self.client.patch(
            f"{HISTORY_URL}{batch_id}/", {"initialize_opening": False}, format="json"
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(
            self.client.post(f"{HISTORY_URL}{batch_id}/confirm/").status_code, 404
        )

        # Cancel drops the transient payload; the batch can no longer import.
        self.client.force_authenticate(user=self.uploader)
        cancelled = self.client.delete(f"{HISTORY_URL}{batch_id}/")
        self.assertEqual(cancelled.status_code, 200)
        batch = ExcelImportBatch.objects.get(pk=batch_id)
        self.assertEqual(batch.status, "cancelled")
        self.assertEqual(batch.payload, {})
        self.assertEqual(self.confirm(batch_id).status_code, 400)

        # Stale previews expire automatically after the TTL window.
        data = self.upload().json()
        stale_id = data["batch"]["id"]
        ExcelImportBatch.objects.filter(pk=stale_id).update(
            uploaded_at=timezone.now() - timedelta(hours=25)
        )
        self.client.force_authenticate(user=self.uploader)
        detail = self.client.get(f"{HISTORY_URL}{stale_id}/").json()
        self.assertEqual(detail["batch"]["status"], "expired")
        response = self.client.patch(
            f"{HISTORY_URL}{stale_id}/", {"initialize_opening": False}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "invalid_status")
