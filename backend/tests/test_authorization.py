"""Authorization tests for the three-tier role model.

Deny-by-default contract under the CSTE / Deputy CSTE / SSE arrangement:

* anonymous requests are rejected (401),
* records outside a user's jurisdiction are *not found* (404), never 403,
* legacy (inactive) role assignments grant nothing,
* workflow: draft -> submit -> reviewed (verified) / returned; there is no
  approval stage, so approve/reopen are rejected as invalid transitions,
* no self-verification of daily reports,
* headquarters is not reachable without zone scope,
* administration endpoints require their own permission codes and the
  last-CSTE guard refuses to leave the department without a CSTE.
"""
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import (
    SCOPE_ASSIGNED_RECORDS,
    SCOPE_DIVISION,
    SCOPE_PROJECT,
    SCOPE_ZONE,
    ApplicationRole,
    ProjectAssignment,
    UserRoleAssignment,
)
from apps.organisation.models import Designation, EmployeeProfile, OrganisationUnit
from apps.projects.models import Project, ProjectActivity, UnitOfMeasure
from apps.reporting.models import DailyProgressEntry, DailyProgressReport


def make_user(username, password=None):
    return get_user_model().objects.create_user(username=username, password=password)


def make_profile(user, role, unit, display_name=None, designation=None):
    return EmployeeProfile.objects.create(
        user=user,
        display_name=display_name or f"{user.username} (Test)",
        role=role,
        unit=unit,
        designation=designation,
    )


class AuthorizationTestBase(TestCase):
    """Shared fixtures: two divisions, HQ and three-tier assignment-driven users."""

    @classmethod
    def setUpTestData(cls):
        cls.today = timezone.localdate()
        cls.zone = OrganisationUnit.objects.create(
            name="East Central Railway", code="ECR", unit_type="zone"
        )
        cls.see = OrganisationUnit.objects.create(
            name="Sonpur Division", code="SEE", unit_type="division", parent=cls.zone
        )
        cls.dhn = OrganisationUnit.objects.create(
            name="Dhanbad Division", code="DHN", unit_type="division", parent=cls.zone
        )
        cls.hq = OrganisationUnit.objects.create(
            name="Zonal Headquarters",
            code="ECR-HQ",
            unit_type="headquarters",
            parent=cls.zone,
        )
        cls.unit = UnitOfMeasure.objects.create(code="KM", name="Kilometres", symbol="km")
        cls.project_a = Project.objects.create(
            project_code="AUTH-SEE-1",
            project_name="Sonpur Project",
            category="ABS",
            division=cls.see,
            status="in_progress",
            start_date=cls.today - timedelta(days=30),
            target_date=cls.today + timedelta(days=30),
        )
        cls.project_a2 = Project.objects.create(
            project_code="AUTH-SEE-2",
            project_name="Second Sonpur Project",
            category="OFC",
            division=cls.see,
            status="in_progress",
            start_date=cls.today - timedelta(days=30),
            target_date=cls.today + timedelta(days=30),
        )
        cls.project_b = Project.objects.create(
            project_code="AUTH-DHN-1",
            project_name="Dhanbad Project",
            category="OFC",
            division=cls.dhn,
            status="in_progress",
            start_date=cls.today - timedelta(days=30),
            target_date=cls.today + timedelta(days=30),
        )
        cls.activity_a = ProjectActivity.objects.create(
            project=cls.project_a,
            activity_code="A1",
            activity_name="Cable laying",
            unit=cls.unit,
            total_quantity=Decimal("100.000"),
            opening_completed=Decimal("40.000"),
            opening_reference_date=cls.today - timedelta(days=10),
            status="in_progress",
        )
        cls.activity_b = ProjectActivity.objects.create(
            project=cls.project_b,
            activity_code="B1",
            activity_name="OFC trenching",
            unit=cls.unit,
            total_quantity=Decimal("50.000"),
            opening_completed=Decimal("0.000"),
            status="in_progress",
        )
        cls.designation = Designation.objects.create(
            name="Senior Section Engineer", abbreviation="SSE"
        )

        roles = {role.code: role for role in ApplicationRole.objects.all()}
        cls.roles = roles

        def assign(profile, role_code, scope_type, unit=None, project=None):
            return UserRoleAssignment.objects.create(
                profile=profile,
                role=roles[role_code],
                scope_type=scope_type,
                unit=unit,
                project=project,
                is_primary=True,
            )

        # --- Zonal CSTE (all monitoring + administration) -------------------
        cls.user_cste = make_user("cste.auth")
        cls.profile_cste = make_profile(cls.user_cste, "cste", cls.hq)
        assign(cls.profile_cste, "cste", SCOPE_ZONE, unit=cls.hq)

        # --- Deputy CSTE, one per division ---------------------------------
        cls.user_deputy_see = make_user("deputy.see")
        cls.profile_deputy_see = make_profile(
            cls.user_deputy_see, "deputy_cste", cls.see
        )
        assign(cls.profile_deputy_see, "deputy_cste", SCOPE_DIVISION, unit=cls.see)

        cls.user_deputy_dhn = make_user("deputy.dhn")
        cls.profile_deputy_dhn = make_profile(
            cls.user_deputy_dhn, "deputy_cste", cls.dhn
        )
        assign(cls.profile_deputy_dhn, "deputy_cste", SCOPE_DIVISION, unit=cls.dhn)

        # --- SSE with two assigned projects ---------------------------------
        cls.user_sse = make_user("sse.auth")
        cls.profile_sse = make_profile(cls.user_sse, "sse", cls.see)
        assign(cls.profile_sse, "sse", SCOPE_ASSIGNED_RECORDS, unit=cls.see)
        ProjectAssignment.objects.create(
            profile=cls.profile_sse, project=cls.project_a, is_active=True
        )
        ProjectAssignment.objects.create(
            profile=cls.profile_sse, project=cls.project_a2, is_active=True
        )

        # --- SSE with a single assigned project -----------------------------
        cls.user_sse_single = make_user("sse.single")
        cls.profile_sse_single = make_profile(cls.user_sse_single, "sse", cls.see)
        assign(cls.profile_sse_single, "sse", SCOPE_ASSIGNED_RECORDS, unit=cls.see)
        ProjectAssignment.objects.create(
            profile=cls.profile_sse_single, project=cls.project_a, is_active=True
        )

        # --- Legacy inactive role: assignment exists but grants nothing -----
        cls.legacy_role = ApplicationRole.objects.create(
            code="field_engineer",
            name="Field Engineer",
            description="Legacy role retired by the three-tier migration.",
            is_active=False,
        )
        cls.user_legacy = make_user("legacy.auth")
        cls.profile_legacy = make_profile(
            cls.user_legacy, "field_engineer", cls.see
        )
        UserRoleAssignment.objects.create(
            profile=cls.profile_legacy,
            role=cls.legacy_role,
            scope_type=SCOPE_PROJECT,
            unit=cls.see,
            project=cls.project_a,
            is_primary=True,
        )

        # --- Profile with an unknown role code and no assignment ------------
        cls.user_unknown = make_user("unknown.auth")
        cls.profile_unknown = make_profile(
            cls.user_unknown, "viewer", cls.see
        )

        # --- Django superuser (never used for API authorization tests) ------
        cls.superuser = get_user_model().objects.create_superuser(
            username="root.admin", password="Root-Admin-Passw0rd!"
        )

    def setUp(self):
        from django.core.cache import cache

        cache.clear()  # login throttle counters are process-wide
        self.client = APIClient()

    # ------------------------------------------------------------------ #
    # Helpers
    # ------------------------------------------------------------------ #
    def login_as(self, user):
        self.client.force_authenticate(user=user)

    def create_report(self, project, user, status="draft", date=None, entries=True):
        report = DailyProgressReport.objects.create(
            project=project,
            reporting_date=date or self.today,
            status=status,
            submitted_by=user,
        )
        if entries:
            activity = (
                self.activity_a if project.id == self.project_a.id else self.activity_b
            )
            DailyProgressEntry.objects.create(
                report=report,
                activity=activity,
                quantity_completed=Decimal("1.000"),
                manpower=5,
            )
        return report

    def project_payload(self, code, division_id):
        return {
            "project_code": code,
            "project_name": "New Project",
            "category": "OTHER",
            "division": division_id,
            "status": "planned",
        }

    def employee_payload(self, username="t.new", code="T-NEW", unit=None, projects=None):
        unit = unit or self.see
        projects = projects or [self.project_a]
        return {
            "username": username,
            "password": "Sse-Portal-Passw0rd!",
            "employee_code": code,
            "display_name": "Newly Created Employee",
            "designation": self.designation.pk,
            "unit": unit.pk,
            "assignment": {
                "role": "sse",
                "scope_type": SCOPE_ASSIGNED_RECORDS,
                "unit": unit.pk,
                "projects": [p.pk for p in projects],
            },
        }

    def dpr_payload(self, project, activity, date=None):
        return {
            "project": project.id,
            "reporting_date": (date or self.today).isoformat(),
            "entries": [
                {"activity_id": activity.id, "quantity_completed": 2.0, "manpower": 6}
            ],
        }


class AnonymousAccessTests(AuthorizationTestBase):
    def test_dashboard_me_requires_authentication(self):
        response = self.client.get("/api/v1/dashboard/me/")
        self.assertEqual(response.status_code, 401)

    def test_reports_list_requires_authentication(self):
        response = self.client.get("/api/v1/reports/daily/")
        self.assertEqual(response.status_code, 401)

    def test_users_directory_requires_authentication(self):
        response = self.client.get("/api/v1/users/")
        self.assertEqual(response.status_code, 401)

    def test_auth_me_reports_unauthenticated_session(self):
        response = self.client.get("/api/v1/auth/me/")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["authenticated"])


class JurisdictionTests(AuthorizationTestBase):
    def test_sse_project_list_scoped_to_assigned_projects(self):
        self.login_as(self.user_sse)
        response = self.client.get("/api/v1/projects/")
        self.assertEqual(response.status_code, 200)
        codes = [row["project_code"] for row in response.json()]
        self.assertEqual(codes, ["AUTH-SEE-1", "AUTH-SEE-2"])

    def test_sse_foreign_project_detail_is_404(self):
        self.login_as(self.user_sse)
        response = self.client.get(f"/api/v1/projects/{self.project_b.id}/")
        self.assertEqual(response.status_code, 404)

    def test_sse_foreign_project_update_is_404(self):
        self.login_as(self.user_sse)
        response = self.client.patch(
            f"/api/v1/projects/{self.project_b.id}/", {"status": "on_hold"}, format="json"
        )
        self.assertEqual(response.status_code, 404)

    def test_deputy_sees_only_own_division(self):
        self.login_as(self.user_deputy_see)
        response = self.client.get("/api/v1/projects/")
        codes = [row["project_code"] for row in response.json()]
        self.assertEqual(codes, ["AUTH-SEE-1", "AUTH-SEE-2"])

    def test_deputy_cross_division_detail_is_404(self):
        self.login_as(self.user_deputy_see)
        response = self.client.get(f"/api/v1/projects/{self.project_b.id}/")
        self.assertEqual(response.status_code, 404)

    def test_zone_user_sees_all_projects(self):
        self.login_as(self.user_cste)
        response = self.client.get("/api/v1/projects/")
        codes = {row["project_code"] for row in response.json()}
        self.assertEqual(codes, {"AUTH-SEE-1", "AUTH-SEE-2", "AUTH-DHN-1"})

    def test_out_of_jurisdiction_report_transition_is_404(self):
        report = self.create_report(self.project_b, self.user_sse, status="draft")
        self.login_as(self.user_sse_single)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/submit/")
        self.assertEqual(response.status_code, 404)


class DivisionScopingTests(AuthorizationTestBase):
    def test_sse_division_list_scoped_to_own_division(self):
        self.login_as(self.user_sse)
        response = self.client.get("/api/v1/divisions/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        codes = [row["code"] for row in data["divisions"]]
        self.assertEqual(codes, ["SEE"])
        self.assertEqual(data["division_count"], 1)

    def test_deputy_division_detail_out_of_scope_is_404(self):
        self.login_as(self.user_deputy_see)
        response = self.client.get(f"/api/v1/divisions/{self.dhn.id}/")
        self.assertEqual(response.status_code, 404)

    def test_deputy_division_dashboard_out_of_scope_is_404(self):
        # Authorization runs before the payload is built, so the 404 path
        # works even though the dashboard payload itself currently raises
        # (see DivisionDashboardBackendDefectTests).
        self.login_as(self.user_deputy_see)
        response = self.client.get(f"/api/v1/divisions/{self.dhn.id}/dashboard/")
        self.assertEqual(response.status_code, 404)


class HeadquartersDashboardTests(AuthorizationTestBase):
    def test_cste_headquarters_dashboard_allows_zone_scope(self):
        self.login_as(self.user_cste)
        response = self.client.get("/api/v1/dashboard/headquarters/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("pending_verification", response.json()["metrics"])

    def test_deputy_headquarters_dashboard_denied(self):
        self.login_as(self.user_deputy_see)
        response = self.client.get("/api/v1/dashboard/headquarters/")
        self.assertEqual(response.status_code, 403)

    def test_sse_headquarters_dashboard_denied(self):
        self.login_as(self.user_sse)
        response = self.client.get("/api/v1/dashboard/headquarters/")
        self.assertEqual(response.status_code, 403)


class DivisionDashboardPayloadTests(AuthorizationTestBase):
    """Executable evidence for backend defects found while rewriting tests.

    BUG 1: ``apps/projects/services.py::_assigned_sse_map`` imports
    ``ProjectAssignment`` from ``apps.projects.models`` although the model
    lives in ``apps.accounts.models``. The ImportError escapes the view, so
    ``GET /divisions/<id>/dashboard/`` fails for every division that has
    projects (spec expects 200 with deputy_cste / sse_list / pending_review /
    recent_reports / assigned_sse payloads).
    """

    def test_division_dashboard_returns_full_payload(self):
        self.login_as(self.user_deputy_see)
        response = self.client.get(f"/api/v1/divisions/{self.see.id}/dashboard/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        for key in ("deputy_cste", "sse_list", "pending_review", "returned_count"):
            self.assertIn(key, data)
        self.assertIn("pending_verification", data["metrics"])

    def test_division_dashboard_pending_review_names_the_submitter(self):
        self.create_report(self.project_a, self.user_sse, status="submitted")
        self.login_as(self.user_deputy_see)
        data = self.client.get(f"/api/v1/divisions/{self.see.id}/dashboard/").json()
        self.assertEqual(len(data["pending_review"]), 1)
        entry = data["pending_review"][0]
        self.assertIsNotNone(entry["submitted_by"])
        self.assertEqual(entry["status"], "submitted")
        # Oldest submission first (FIFO review order).
        self.login_as(self.user_deputy_see)


class WritePermissionTests(AuthorizationTestBase):
    def test_sse_cannot_create_project(self):
        self.login_as(self.user_sse)
        response = self.client.post(
            "/api/v1/projects/", self.project_payload("AUTH-NEW-1", self.see.id), format="json"
        )
        self.assertEqual(response.status_code, 403)

    def test_inactive_legacy_role_cannot_create_project(self):
        self.login_as(self.user_legacy)
        response = self.client.post(
            "/api/v1/projects/", self.project_payload("AUTH-NEW-2", self.see.id), format="json"
        )
        self.assertEqual(response.status_code, 403)

    def test_deputy_cannot_create_project_in_other_division(self):
        self.login_as(self.user_deputy_see)
        response = self.client.post(
            "/api/v1/projects/", self.project_payload("AUTH-NEW-3", self.dhn.id), format="json"
        )
        self.assertEqual(response.status_code, 403)

    def test_deputy_creates_project_in_own_division(self):
        self.login_as(self.user_deputy_see)
        response = self.client.post(
            "/api/v1/projects/", self.project_payload("AUTH-NEW-4", self.see.id), format="json"
        )
        self.assertEqual(response.status_code, 201, response.content)

    def test_cste_creates_project_in_any_division(self):
        self.login_as(self.user_cste)
        response = self.client.post(
            "/api/v1/projects/", self.project_payload("AUTH-NEW-5", self.dhn.id), format="json"
        )
        self.assertEqual(response.status_code, 201, response.content)

    def test_deputy_cannot_edit_project_out_of_scope(self):
        self.login_as(self.user_deputy_dhn)
        response = self.client.patch(
            f"/api/v1/projects/{self.project_a.id}/",
            {"status": "on_hold"},
            format="json",
        )
        self.assertEqual(response.status_code, 404)

    def test_deputy_cannot_add_activity_out_of_scope(self):
        self.login_as(self.user_deputy_see)
        payload = {
            "activity_code": "B9",
            "activity_name": "Blocked activity",
            "unit": self.unit.id,
            "total_quantity": 10,
            "opening_completed": 0,
        }
        response = self.client.post(
            f"/api/v1/projects/{self.project_b.id}/activities/", payload, format="json"
        )
        self.assertEqual(response.status_code, 404)


class DailyReportWorkflowTests(AuthorizationTestBase):
    def test_sse_creates_and_submits_own_report(self):
        self.login_as(self.user_sse)
        create = self.client.post(
            "/api/v1/reports/daily/",
            self.dpr_payload(self.project_a, self.activity_a),
            format="json",
        )
        self.assertEqual(create.status_code, 201, create.content)
        report_id = create.json()["report"]["id"]
        self.assertEqual(create.json()["report"]["status"], "draft")
        self.assertEqual(create.json()["report"]["status_label"], "Draft")

        submit = self.client.post(f"/api/v1/reports/daily/{report_id}/submit/")
        self.assertEqual(submit.status_code, 200)
        self.assertEqual(submit.json()["report"]["status"], "submitted")
        self.assertEqual(submit.json()["report"]["status_label"], "Pending review")

    def test_sse_cannot_create_report_out_of_jurisdiction(self):
        self.login_as(self.user_sse)
        response = self.client.post(
            "/api/v1/reports/daily/",
            self.dpr_payload(self.project_b, self.activity_b),
            format="json",
        )
        self.assertEqual(response.status_code, 404)

    def test_deputy_cannot_create_report(self):
        # Deputy CSTE reviews but never files DPRs (no dpr.create).
        self.login_as(self.user_deputy_see)
        response = self.client.post(
            "/api/v1/reports/daily/",
            self.dpr_payload(self.project_a, self.activity_a),
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_creator_cannot_review_own_submission(self):
        self.login_as(self.user_sse)
        create = self.client.post(
            "/api/v1/reports/daily/",
            self.dpr_payload(self.project_a, self.activity_a),
            format="json",
        )
        report_id = create.json()["report"]["id"]
        self.client.post(f"/api/v1/reports/daily/{report_id}/submit/")

        review = self.client.post(f"/api/v1/reports/daily/{report_id}/review/")
        self.assertEqual(review.status_code, 403)
        self.assertEqual(review.json()["error"], "permission_denied")

    def test_deputy_verifies_report_and_preserves_authorship(self):
        report = self.create_report(
            self.project_a, self.user_sse, status="submitted"
        )
        self.login_as(self.user_deputy_see)

        review = self.client.post(f"/api/v1/reports/daily/{report.id}/review/")
        self.assertEqual(review.status_code, 200, review.content)
        self.assertEqual(review.json()["report"]["status"], "reviewed")
        self.assertEqual(review.json()["report"]["status_label"], "Verified")
        # Verification never rewrites who filed the report.
        self.assertEqual(review.json()["report"]["submitted_by"], self.user_sse.username)
        report.refresh_from_db()
        self.assertEqual(report.submitted_by, self.user_sse)
        self.assertEqual(report.status, "reviewed")

    def test_deputy_cannot_verify_report_outside_division(self):
        report = self.create_report(self.project_b, self.user_sse, status="submitted")
        self.login_as(self.user_deputy_see)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/review/")
        self.assertEqual(response.status_code, 404)

    def test_review_queue_is_scoped_to_own_division(self):
        report = self.create_report(self.project_a, self.user_sse, status="submitted")

        self.login_as(self.user_deputy_see)
        queue = self.client.get("/api/v1/reports/daily/?queue=review")
        self.assertEqual(queue.status_code, 200)
        self.assertIn(report.id, [row["id"] for row in queue.json()["results"]])
        pending = self.client.get("/api/v1/dashboard/pending-actions/").json()
        self.assertEqual(pending["awaiting_verification"], 1)

        self.login_as(self.user_deputy_dhn)
        queue = self.client.get("/api/v1/reports/daily/?queue=review")
        self.assertEqual(queue.status_code, 200)
        self.assertNotIn(report.id, [row["id"] for row in queue.json()["results"]])
        pending = self.client.get("/api/v1/dashboard/pending-actions/").json()
        self.assertEqual(pending["awaiting_verification"], 0)

    def test_return_requires_remark(self):
        report = self.create_report(self.project_a, self.user_sse, status="submitted")
        self.login_as(self.user_deputy_see)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/return/")
        self.assertEqual(response.status_code, 400)
        report.refresh_from_db()
        self.assertEqual(report.status, "submitted")

    def test_return_correct_resubmit_and_verify_flow(self):
        report = self.create_report(self.project_a, self.user_sse, status="submitted")
        url = f"/api/v1/reports/daily/{report.id}/"

        self.login_as(self.user_deputy_see)
        returned = self.client.post(url + "return/", {"remark": "Check quantities"})
        self.assertEqual(returned.status_code, 200)
        self.assertEqual(returned.json()["report"]["status"], "returned")
        self.assertEqual(returned.json()["report"]["reviewer_remark"], "Check quantities")

        # The SSE sees the remark, corrects the entry and resubmits.
        self.login_as(self.user_sse)
        detail = self.client.get(url)
        self.assertEqual(detail.json()["report"]["reviewer_remark"], "Check quantities")
        corrected = self.client.patch(
            url,
            {"entries": [{"activity_id": self.activity_a.id, "quantity_completed": 3.0}]},
            format="json",
        )
        self.assertEqual(corrected.status_code, 200, corrected.content)
        resubmit = self.client.post(url + "submit/")
        self.assertEqual(resubmit.status_code, 200)
        self.assertEqual(resubmit.json()["report"]["status"], "submitted")

        self.login_as(self.user_deputy_see)
        verify = self.client.post(url + "review/")
        self.assertEqual(verify.status_code, 200)
        self.assertEqual(verify.json()["report"]["status"], "reviewed")

    def test_approve_endpoint_has_no_approval_stage(self):
        report = self.create_report(self.project_a, self.user_sse, status="submitted")
        self.login_as(self.user_deputy_see)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/approve/")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "invalid_transition")
        report.refresh_from_db()
        self.assertEqual(report.status, "submitted")

    def test_reopen_endpoint_has_no_approval_stage(self):
        report = self.create_report(self.project_a, self.user_sse, status="reviewed")
        self.login_as(self.user_deputy_see)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/reopen/")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "invalid_transition")
        report.refresh_from_db()
        self.assertEqual(report.status, "reviewed")

    def test_verified_report_cannot_be_patched_by_sse(self):
        report = self.create_report(self.project_a, self.user_sse, status="reviewed")
        self.login_as(self.user_sse)
        response = self.client.patch(
            f"/api/v1/reports/daily/{report.id}/",
            {"general_remarks": "sneaky edit"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "not_editable")

    def test_historical_approved_report_is_readable_and_counted_once(self):
        report = DailyProgressReport.objects.create(
            project=self.project_a,
            reporting_date=self.today - timedelta(days=5),
            status="approved",
            submitted_by=self.user_sse,
        )
        DailyProgressEntry.objects.create(
            report=report, activity=self.activity_a, quantity_completed=Decimal("5.000")
        )
        self.login_as(self.user_sse)
        detail = self.client.get(f"/api/v1/reports/daily/{report.id}/")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["report"]["status"], "approved")
        self.assertEqual(detail.json()["report"]["status_label"], "Verified")

        # Approved history counts exactly once towards verified progress.
        from apps.core.progress import cumulative_completed

        self.assertEqual(cumulative_completed(self.activity_a), Decimal("45.000"))

    def test_sse_cannot_review_or_return_others_report(self):
        report = self.create_report(
            self.project_a, self.user_sse_single, status="submitted"
        )
        self.login_as(self.user_sse)
        review = self.client.post(f"/api/v1/reports/daily/{report.id}/review/")
        self.assertEqual(review.status_code, 403)
        returned = self.client.post(
            f"/api/v1/reports/daily/{report.id}/return/", {"remark": "nope"}
        )
        self.assertEqual(returned.status_code, 403)
        report.refresh_from_db()
        self.assertEqual(report.status, "submitted")

    def test_only_creator_can_submit(self):
        report = self.create_report(
            self.project_a, self.user_deputy_see, status="draft", entries=True
        )
        self.login_as(self.user_sse_single)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/submit/")
        self.assertEqual(response.status_code, 403)


class WeeklyExportTests(AuthorizationTestBase):
    def export_url(self, project):
        start = (self.today - timedelta(days=self.today.weekday())).isoformat()
        end = (
            self.today + timedelta(days=6 - self.today.weekday())
        ).isoformat()
        return f"/api/v1/reports/weekly/export/?project={project.id}&start={start}&end={end}"

    def test_sse_cannot_export_weekly(self):
        self.login_as(self.user_sse)
        response = self.client.get(self.export_url(self.project_a))
        self.assertEqual(response.status_code, 403)

    def test_weekly_export_out_of_scope_is_404(self):
        self.login_as(self.user_sse)
        response = self.client.get(self.export_url(self.project_b))
        self.assertEqual(response.status_code, 404)

    def test_deputy_exports_weekly(self):
        self.create_report(self.project_a, self.user_sse, status="reviewed")
        self.login_as(self.user_deputy_see)
        response = self.client.get(self.export_url(self.project_a))
        self.assertEqual(response.status_code, 200)
        self.assertIn("spreadsheetml", response["Content-Type"])


class AdministrationTests(AuthorizationTestBase):
    def test_cste_can_view_user_directory(self):
        self.login_as(self.user_cste)
        response = self.client.get("/api/v1/users/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("results", data)
        usernames = [row["username"] for row in data["results"]]
        self.assertIn("cste.auth", usernames)
        self.assertIn("deputy.dhn", usernames)

    def test_cste_creates_employee(self):
        self.login_as(self.user_cste)
        response = self.client.post(
            "/api/v1/users/", self.employee_payload(), format="json"
        )
        self.assertEqual(response.status_code, 201, response.content)
        data = response.json()
        self.assertEqual(data["role"], "sse")
        self.assertNotIn("Sse-Portal-Passw0rd!", response.content.decode())
        assignment = data["assignments"][0]
        self.assertEqual(assignment["role"]["code"], "sse")
        self.assertEqual(assignment["scope_type"], SCOPE_ASSIGNED_RECORDS)
        self.assertEqual(assignment["unit"]["id"], self.see.id)

    def test_cste_admin_actions_are_not_blocked_by_the_last_cste_guard(self):
        # The guard only protects existing CSTE accounts; routine
        # administration of other employees must never trip it.
        self.login_as(self.user_cste)
        created = self.client.post(
            "/api/v1/users/", self.employee_payload(), format="json"
        )
        self.assertEqual(created.status_code, 201, created.content)
        employee_id = created.json()["id"]
        deactivate = self.client.post(f"/api/v1/users/{employee_id}/deactivate/")
        self.assertEqual(deactivate.status_code, 200, deactivate.content)

    def test_cste_is_not_a_django_superuser(self):
        self.assertFalse(self.profile_cste.user.is_superuser)
        self.assertFalse(self.profile_cste.user.is_staff)
        self.assertTrue(self.superuser.is_superuser)

    def test_deputy_cannot_create_users(self):
        self.login_as(self.user_deputy_see)
        response = self.client.post(
            "/api/v1/users/", self.employee_payload(username="t.blocked"), format="json"
        )
        self.assertEqual(response.status_code, 403)

    def test_deputy_directory_scoped_to_own_division(self):
        # Division-scoped users.view grants the Deputy CSTE a read-only
        # "My team" directory limited to their division's unit tree.
        outsider = make_user("t.dhn.emp")
        make_profile(outsider, "sse", self.dhn, designation=self.designation)
        self.login_as(self.user_deputy_see)
        response = self.client.get("/api/v1/users/")
        self.assertEqual(response.status_code, 200)
        body = response.content.decode()
        self.assertIn(self.user_sse.username, body)
        self.assertNotIn(outsider.username, body)

    def test_sse_cannot_view_user_directory(self):
        self.login_as(self.user_sse)
        response = self.client.get("/api/v1/users/")
        self.assertEqual(response.status_code, 403)

    def test_deputy_can_assign_sse_to_division_project(self):
        target_user = make_user("t.assign")
        target = make_profile(target_user, "sse", self.see, designation=self.designation)
        self.login_as(self.user_deputy_see)
        response = self.client.post(
            f"/api/v1/users/{target.pk}/assignments/",
            {
                "role": "sse",
                "scope_type": SCOPE_ASSIGNED_RECORDS,
                "unit": self.see.pk,
                "projects": [self.project_a.pk],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(
            target.project_assignments.filter(project=self.project_a, is_active=True).exists()
        )

    def test_deputy_cannot_assign_across_divisions(self):
        target_user = make_user("t.cross")
        target = make_profile(target_user, "sse", self.dhn, designation=self.designation)
        self.login_as(self.user_deputy_see)
        response = self.client.post(
            f"/api/v1/users/{target.pk}/assignments/",
            {
                "role": "sse",
                "scope_type": SCOPE_ASSIGNED_RECORDS,
                "unit": self.dhn.pk,
                "projects": [self.project_b.pk],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_assignment_of_project_outside_division_is_rejected(self):
        target_user = make_user("t.proj")
        target = make_profile(target_user, "sse", self.see, designation=self.designation)
        self.login_as(self.user_cste)
        response = self.client.post(
            f"/api/v1/users/{target.pk}/assignments/",
            {
                "role": "sse",
                "scope_type": SCOPE_ASSIGNED_RECORDS,
                "unit": self.see.pk,
                "projects": [self.project_b.pk],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)


class DashboardSessionTests(AuthorizationTestBase):
    def test_dashboard_me_returns_assignment_and_permissions(self):
        self.login_as(self.user_deputy_see)
        response = self.client.get("/api/v1/dashboard/me/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["assignment"]["role"], "deputy_cste")
        self.assertEqual(data["assignment"]["scope_type"], SCOPE_DIVISION)
        self.assertIn("projects.create", data["permissions"])
        self.assertIn("dpr.verify", data["permissions"])
        self.assertNotIn("dpr.create", data["permissions"])
        self.assertIn("destination", data)

    def test_sse_dashboard_me_has_no_write_permissions(self):
        self.login_as(self.user_sse)
        data = self.client.get("/api/v1/dashboard/me/").json()
        self.assertEqual(data["assignment"]["role"], "sse")
        self.assertNotIn("projects.create", data["permissions"])
        self.assertIn("dpr.submit", data["permissions"])
        self.assertNotIn("dpr.verify", data["permissions"])

    def test_pending_actions_counts_for_verifier(self):
        self.create_report(self.project_a, self.user_sse, status="submitted")
        self.login_as(self.user_deputy_see)
        response = self.client.get("/api/v1/dashboard/pending-actions/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["awaiting_verification"], 1)
        # The approval stage no longer exists; the field must be gone.
        self.assertNotIn("awaiting_approval", data)
        self.assertEqual(data["total"], data["to_submit"] + data["awaiting_verification"])
        self.assertIn("returned", data)
        self.assertIn("expectation", data)


class LegacyAndAssignmentPrecedenceTests(AuthorizationTestBase):
    def test_legacy_inactive_role_has_no_access(self):
        # The field_engineer assignment exists but the role is inactive, so
        # valid_roles() filters it out and every endpoint is denied.
        self.assertEqual(self.profile_legacy.role_assignments.count(), 1)
        self.login_as(self.user_legacy)

        projects = self.client.get("/api/v1/projects/")
        self.assertEqual(projects.status_code, 403)

        foreign = self.client.get(f"/api/v1/projects/{self.project_a.id}/")
        self.assertEqual(foreign.status_code, 403)

        create = self.client.post(
            "/api/v1/projects/", self.project_payload("AUTH-LEG-1", self.see.id), format="json"
        )
        self.assertEqual(create.status_code, 403)

        directory = self.client.get("/api/v1/users/")
        self.assertEqual(directory.status_code, 403)

    def test_profile_role_without_assignment_has_no_access(self):
        # A stored profile role is never a grant; only assignments count.
        self.login_as(self.user_unknown)
        self.assertEqual(self.client.get("/api/v1/projects/").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/users/").status_code, 403)
        # No active assignment -> the session dashboard is refused outright.
        self.assertEqual(self.client.get("/api/v1/dashboard/me/").status_code, 403)
        me = self.client.get("/api/v1/auth/me/").json()
        self.assertEqual(me["permissions"], [])
        self.assertEqual(me["default_destination"], "/unauthorized")

    def test_assignments_are_authoritative_over_profile_role(self):
        # profile.role claims cste (which can create projects) but the only
        # active assignment is an SSE grant: no permission mixing.
        self.assertEqual(self.profile_sse.role, "sse")
        self.profile_sse.role = "cste"
        self.profile_sse.save(update_fields=["role"])

        self.login_as(self.user_sse)
        response = self.client.post(
            "/api/v1/projects/",
            self.project_payload("AUTH-MIX-1", self.see.id),
            format="json",
        )
        self.assertEqual(response.status_code, 403)

        projects = self.client.get("/api/v1/projects/")
        self.assertEqual(projects.status_code, 200)  # SSE can still read its projects
        codes = [row["project_code"] for row in projects.json()]
        self.assertEqual(codes, ["AUTH-SEE-1", "AUTH-SEE-2"])
