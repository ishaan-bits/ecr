"""API smoke tests covering the core three-tier demonstration workflow.

Fixtures follow the active role model: an SSE on an assigned project, a
second SSE on a different project (negative cases), a division-scoped
Deputy CSTE and a zonal CSTE.
"""
from datetime import timedelta
from decimal import Decimal
import secrets

from apps.accounts.models import (
    SCOPE_ASSIGNED_RECORDS,
    SCOPE_DIVISION,
    SCOPE_ZONE,
    ApplicationRole,
    ProjectAssignment,
    UserRoleAssignment,
)

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.organisation.models import Designation, EmployeeProfile, OrganisationUnit
from apps.projects.models import Project, ProjectActivity, UnitOfMeasure
from apps.reporting.models import DailyProgressReport


class ApiSmokeTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.today = timezone.localdate()
        cls.division = OrganisationUnit.objects.create(
            name="Sonpur Division", code="SEE", unit_type="division"
        )
        cls.headquarters = OrganisationUnit.objects.create(
            name="Zonal Headquarters", code="ECR-HQ", unit_type="headquarters"
        )
        cls.unit = UnitOfMeasure.objects.create(code="KM", name="Kilometres", symbol="km")
        cls.project = Project.objects.create(
            project_code="API-001",
            project_name="API Test Project",
            category="ABS",
            division=cls.division,
            status="in_progress",
            start_date=cls.today - timedelta(days=40),
            target_date=cls.today + timedelta(days=40),
        )
        cls.other_project = Project.objects.create(
            project_code="API-OTH",
            project_name="Other Assigned Project",
            category="OFC",
            division=cls.division,
            status="in_progress",
            start_date=cls.today - timedelta(days=40),
            target_date=cls.today + timedelta(days=40),
        )
        cls.activity = ProjectActivity.objects.create(
            project=cls.project,
            activity_code="A1",
            activity_name="Cable laying",
            unit=cls.unit,
            total_quantity=Decimal("100.000"),
            opening_completed=Decimal("40.000"),
            opening_reference_date=cls.today - timedelta(days=20),
            status="in_progress",
        )
        designation = Designation.objects.create(name="Junior Engineer", abbreviation="JE")
        cls.password = secrets.token_urlsafe(18)
        User = get_user_model()

        # SSE assigned to the primary project (the reporting user).
        cls.user = User.objects.create_user(
            username="field.test", password=cls.password
        )
        sse_profile = EmployeeProfile.objects.create(
            user=cls.user,
            display_name="SSE (Test)",
            role="sse",
            designation=designation,
            unit=cls.division,
        )
        # Second SSE assigned to a different project (negative cases).
        cls.viewer = User.objects.create_user(username="viewer.test")
        other_profile = EmployeeProfile.objects.create(
            user=cls.viewer,
            display_name="Other SSE (Test)",
            role="sse",
            designation=designation,
            unit=cls.division,
        )
        # Deputy CSTE of the division.
        cls.divisional = User.objects.create_user(username="div.test")
        deputy_profile = EmployeeProfile.objects.create(
            user=cls.divisional,
            display_name="Deputy CSTE (Test)",
            role="deputy_cste",
            designation=designation,
            unit=cls.division,
        )
        # Zonal CSTE.
        cls.hq = User.objects.create_user(username="hq.test")
        cste_profile = EmployeeProfile.objects.create(
            user=cls.hq,
            display_name="CSTE (Test)",
            role="cste",
            unit=cls.headquarters,
        )

        roles = {role.code: role for role in ApplicationRole.objects.all()}
        UserRoleAssignment.objects.create(
            profile=cste_profile, role=roles["cste"], scope_type=SCOPE_ZONE,
            unit=cls.headquarters, is_primary=True,
        )
        UserRoleAssignment.objects.create(
            profile=other_profile, role=roles["sse"], scope_type=SCOPE_ASSIGNED_RECORDS,
            unit=cls.division, is_primary=True,
        )
        ProjectAssignment.objects.create(
            profile=other_profile, project=cls.other_project, is_active=True
        )
        UserRoleAssignment.objects.create(
            profile=deputy_profile, role=roles["deputy_cste"], scope_type=SCOPE_DIVISION,
            unit=cls.division, is_primary=True,
        )
        UserRoleAssignment.objects.create(
            profile=sse_profile, role=roles["sse"], scope_type=SCOPE_ASSIGNED_RECORDS,
            unit=cls.division, is_primary=True,
        )
        ProjectAssignment.objects.create(
            profile=sse_profile, project=cls.project, is_active=True
        )

    def setUp(self):
        from django.core.cache import cache

        cache.clear()  # login throttle counters are process-wide
        self.client = APIClient()

    def test_health(self):
        response = self.client.get("/api/v1/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")

    def test_settings_options(self):
        self.client.force_authenticate(user=self.viewer)
        response = self.client.get("/api/v1/settings/options/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(any(c["value"] == "ABS" for c in data["project_categories"]))
        self.assertTrue(any(u["code"] == "KM" for u in data["units_of_measure"]))

    def test_settings_options_requires_authentication(self):
        response = self.client.get("/api/v1/settings/options/")
        self.assertEqual(response.status_code, 401)

    def test_organisation_hierarchy(self):
        self.client.force_authenticate(user=self.hq)
        response = self.client.get("/api/v1/organisation/hierarchy/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("roots", response.json())

    def test_project_list_and_detail(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.get("/api/v1/projects/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]["project_code"], "API-001")
        self.assertIsNotNone(data[0]["indicative_progress"])

        detail = self.client.get(f"/api/v1/projects/{self.project.id}/")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["project_code"], "API-001")

    def test_project_list_requires_authentication(self):
        response = self.client.get("/api/v1/projects/")
        self.assertEqual(response.status_code, 401)

    def test_project_create_requires_authentication(self):
        payload = {
            "project_code": "API-002",
            "project_name": "New Project",
            "category": "OTHER",
            "division": self.division.id,
            "status": "planned",
        }
        response = self.client.post("/api/v1/projects/", payload, format="json")
        self.assertIn(response.status_code, (401, 403))

    def test_project_create_and_update_authenticated(self):
        self.client.force_authenticate(user=self.divisional)
        payload = {
            "project_code": "API-002",
            "project_name": "New Project",
            "category": "OTHER",
            "division": self.division.id,
            "status": "planned",
        }
        response = self.client.post("/api/v1/projects/", payload, format="json")
        self.assertEqual(response.status_code, 201)
        project_id = response.json()["id"]

        patch = self.client.patch(
            f"/api/v1/projects/{project_id}/", {"status": "in_progress"}, format="json"
        )
        self.assertEqual(patch.status_code, 200)
        self.assertEqual(patch.json()["status"], "in_progress")

    def test_sse_cannot_create_projects(self):
        self.client.force_authenticate(user=self.user)
        payload = {
            "project_code": "API-004",
            "project_name": "Blocked",
            "category": "OTHER",
            "division": self.division.id,
        }
        response = self.client.post("/api/v1/projects/", payload, format="json")
        self.assertEqual(response.status_code, 403)

    def test_other_sse_cannot_write_to_others_records(self):
        # The second SSE may not create projects (403) and may not touch a
        # project outside its assigned records (404, never 403).
        self.client.force_authenticate(user=self.viewer)
        payload = {
            "project_code": "API-003",
            "project_name": "Blocked",
            "category": "OTHER",
            "division": self.division.id,
        }
        response = self.client.post("/api/v1/projects/", payload, format="json")
        self.assertEqual(response.status_code, 403)

        patch = self.client.patch(
            f"/api/v1/projects/{self.project.id}/", {"remarks": "tamper"}, format="json"
        )
        self.assertEqual(patch.status_code, 404)

    def test_daily_report_prepare_save_submit_flow(self):
        self.client.force_authenticate(user=self.user)
        url = f"/api/v1/reports/daily/prepare/?project={self.project.id}&date={self.today.isoformat()}"
        prepared = self.client.get(url)
        self.assertEqual(prepared.status_code, 200)
        payload = prepared.json()
        self.assertIsNone(payload["report"])
        self.assertEqual(len(payload["rows"]), 1)
        self.assertEqual(payload["rows"][0]["previously_completed"], 40.0)
        self.assertEqual(payload["rows"][0]["pending_quantity"], 0.0)

        create = self.client.post(
            "/api/v1/reports/daily/",
            {
                "project": self.project.id,
                "reporting_date": self.today.isoformat(),
                "entries": [
                    {"activity_id": self.activity.id, "quantity_completed": 2.5, "manpower": 8}
                ],
            },
            format="json",
        )
        self.assertEqual(create.status_code, 201)
        report_id = create.json()["report"]["id"]
        self.assertEqual(create.json()["rows"][0]["cumulative_completed"], 42.5)

        # Draft does not contribute to consolidated totals.
        self.assertEqual(create.json()["rows"][0]["previously_completed"], 40.0)

        submit = self.client.post(f"/api/v1/reports/daily/{report_id}/submit/")
        self.assertEqual(submit.status_code, 200)
        self.assertEqual(submit.json()["report"]["status"], "submitted")
        self.assertEqual(submit.json()["report"]["status_label"], "Pending review")

        # Duplicate report for the same project and date is rejected.
        duplicate = self.client.post(
            "/api/v1/reports/daily/",
            {
                "project": self.project.id,
                "reporting_date": self.today.isoformat(),
                "entries": [],
            },
            format="json",
        )
        self.assertEqual(duplicate.status_code, 400)

        # Data persists after a fresh request.
        detail = self.client.get(f"/api/v1/reports/daily/{report_id}/")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["report"]["status"], "submitted")
        self.assertEqual(detail.json()["rows"][0]["cumulative_completed"], 42.5)

    def test_negative_quantity_rejected(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/v1/reports/daily/",
            {
                "project": self.project.id,
                "reporting_date": self.today.isoformat(),
                "entries": [{"activity_id": self.activity.id, "quantity_completed": -3}],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_over_completion_requires_confirmation(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/v1/reports/daily/",
            {
                "project": self.project.id,
                "reporting_date": self.today.isoformat(),
                "entries": [{"activity_id": self.activity.id, "quantity_completed": 70}],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("over_completion", response.json().get("fields", {}))

        confirmed = self.client.post(
            "/api/v1/reports/daily/",
            {
                "project": self.project.id,
                "reporting_date": self.today.isoformat(),
                "entries": [{"activity_id": self.activity.id, "quantity_completed": 70}],
                "allow_over_completion": True,
            },
            format="json",
        )
        self.assertEqual(confirmed.status_code, 201)

    def test_submit_requires_at_least_one_quantity(self):
        report = DailyProgressReport.objects.create(
            project=self.project, reporting_date=self.today, status="draft", submitted_by=self.user
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/submit/")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "empty_report")

    def test_weekly_report_and_excel_export(self):
        self.client.force_authenticate(user=self.divisional)
        start_date = self.today - timedelta(days=self.today.weekday())
        # A day inside the queried week (the test must pass on any weekday).
        day = start_date + timedelta(days=min(2, self.today.weekday()))
        report = DailyProgressReport.objects.create(
            project=self.project, reporting_date=day, status="reviewed"
        )
        from apps.reporting.models import DailyProgressEntry

        DailyProgressEntry.objects.create(
            report=report, activity=self.activity, quantity_completed=Decimal("3.000")
        )
        start = (self.today - timedelta(days=self.today.weekday())).isoformat()
        url = (
            f"/api/v1/reports/weekly/?project={self.project.id}&start={start}"
            f"&end={(timezone.localdate() + timedelta(days=6 - timezone.localdate().weekday())).isoformat()}"
        )
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(len(data["rows"]), 1)
        # Weekly totals use verified reports only.
        self.assertEqual(data["rows"][0]["period_total"], 3.0)

        export = self.client.get(
            url.replace("/reports/weekly/?", "/reports/weekly/export/?")
        )
        self.assertEqual(export.status_code, 200)
        self.assertIn(
            "spreadsheetml",
            export["Content-Type"],
        )
        self.assertTrue(len(export.content) > 1000)

    def test_headquarters_dashboard(self):
        self.client.force_authenticate(user=self.hq)
        response = self.client.get("/api/v1/dashboard/headquarters/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["metrics"]["total_projects"], 2)
        self.assertIn("pending_verification", data["metrics"])
        self.assertEqual(data["metrics"]["pending_verification"], 0)
        self.assertEqual(len(data["divisions"]), 1)

    def test_headquarters_dashboard_requires_zone_scope(self):
        self.client.force_authenticate(user=self.divisional)
        response = self.client.get("/api/v1/dashboard/headquarters/")
        self.assertEqual(response.status_code, 403)

    def test_division_endpoints(self):
        self.client.force_authenticate(user=self.hq)
        listing = self.client.get("/api/v1/divisions/")
        self.assertEqual(listing.status_code, 200)
        payload = listing.json()
        codes = [row["code"] for row in payload["divisions"]]
        self.assertIn("SEE", codes)
        self.assertEqual(payload["division_count"], len(codes) - 1)  # HQ row is not a division
        see_row = next(row for row in payload["divisions"] if row["code"] == "SEE")
        for key in ("deputy_cste", "sse_count", "pending_reports"):
            self.assertIn(key, see_row)
        self.assertEqual(see_row["deputy_cste"], self.divisional.employee_profile.display_name)
        self.assertEqual(see_row["sse_count"], 2)
        self.assertEqual(see_row["pending_reports"], 0)

        dash = self.client.get(f"/api/v1/divisions/{self.division.id}/dashboard/")
        self.assertEqual(dash.status_code, 200)
        dash_data = dash.json()
        for key in ("deputy_cste", "sse_list", "pending_review", "returned_count"):
            self.assertIn(key, dash_data)

    def test_division_detail_is_404_out_of_scope(self):
        other = OrganisationUnit.objects.create(
            name="Other Division", code="OTH", unit_type="division"
        )
        self.client.force_authenticate(user=self.user)  # SSE assigned in SEE
        detail = self.client.get(f"/api/v1/divisions/{other.id}/")
        self.assertEqual(detail.status_code, 404)
        dashboard = self.client.get(f"/api/v1/divisions/{other.id}/dashboard/")
        self.assertEqual(dashboard.status_code, 404)

    def test_deadlines_endpoint(self):
        self.client.force_authenticate(user=self.viewer)
        response = self.client.get("/api/v1/monitoring/deadlines/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("counts", response.json())

    def test_activity_crud(self):
        self.client.force_authenticate(user=self.divisional)
        payload = {
            "activity_code": "A2",
            "activity_name": "Trenching",
            "unit": self.unit.id,
            "total_quantity": 50,
            "opening_completed": 0,
            "target_date": (self.today + timedelta(days=10)).isoformat(),
        }
        response = self.client.post(
            f"/api/v1/projects/{self.project.id}/activities/", payload, format="json"
        )
        self.assertEqual(response.status_code, 201)
        activity_id = response.json()["id"]

        patch = self.client.patch(
            f"/api/v1/activities/{activity_id}/",
            {"total_quantity": 60},
            format="json",
        )
        self.assertEqual(patch.status_code, 200)
        self.assertEqual(patch.json()["total_quantity"], 60.0)

    def test_login_and_me(self):
        response = self.client.post(
            "/api/v1/auth/login/", {"username": "field.test", "password": self.password}, format="json"
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["authenticated"])
        self.assertEqual(data["role"], "sse")
        # Session cookie is established; /auth/me/ reflects the same identity.
        me = self.client.get("/api/v1/auth/me/")
        self.assertEqual(me.status_code, 200)
        self.assertTrue(me.json()["authenticated"])
        self.assertEqual(me.json()["role"], "sse")

    def test_login_rejects_bad_credentials(self):
        response = self.client.post(
            "/api/v1/auth/login/", {"username": "field.test", "password": "wrong"}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "invalid_credentials")

    def test_logout_clears_session(self):
        self.client.post(
            "/api/v1/auth/login/", {"username": "field.test", "password": self.password}, format="json"
        )
        self.assertEqual(self.client.get("/api/v1/auth/me/").json()["authenticated"], True)
        self.client.post("/api/v1/auth/logout/")
        me = self.client.get("/api/v1/auth/me/")
        self.assertEqual(me.status_code, 200)
        self.assertFalse(me.json()["authenticated"])
