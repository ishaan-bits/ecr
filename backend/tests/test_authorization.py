"""Authorization tests: sessions, jurisdiction, role permissions, workflow.

Covers the deny-by-default contract:
* anonymous requests are rejected (401),
* records outside a user's jurisdiction are *not found* (404), never 403,
* permissions are evaluated per assignment (never combined with the stored
  legacy profile role once assignments exist),
* no self-verification / self-approval of daily reports,
* headquarters is not reachable without zone scope,
* administration endpoints require their own permission codes.
"""
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import (
    SCOPE_DIVISION,
    SCOPE_PROJECT,
    SCOPE_ZONE,
    ApplicationRole,
    UserRoleAssignment,
)
from apps.organisation.models import EmployeeProfile, OrganisationUnit
from apps.projects.models import Project, ProjectActivity, UnitOfMeasure
from apps.reporting.models import DailyProgressEntry, DailyProgressReport


def make_user(username, password=None):
    return get_user_model().objects.create_user(username=username, password=password)


def make_profile(user, role, unit, display_name=None, designation=None):
    return EmployeeProfile.objects.create(
        user=user,
        display_name=display_name or username_display(user),
        role=role,
        unit=unit,
        designation=designation,
    )


def username_display(user):
    return f"{user.username} (Test)"


class AuthorizationTestBase(TestCase):
    """Shared fixtures: two divisions, HQ, projects, assignment-driven users."""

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

        # Zone-scoped headquarters officer.
        cls.user_hq = make_user("hq.auth")
        cls.profile_hq = make_profile(cls.user_hq, "hq_officer", cls.hq)
        assign(cls.profile_hq, "hq_officer", SCOPE_ZONE)

        # Divisional head of Sonpur.
        cls.user_head = make_user("head.auth")
        cls.profile_head = make_profile(cls.user_head, "divisional_head", cls.see)
        assign(cls.profile_head, "divisional_head", SCOPE_DIVISION, unit=cls.see)

        # Divisional officer of Sonpur (verify/return only, no create/edit).
        cls.user_officer = make_user("officer.auth")
        cls.profile_officer = make_profile(
            cls.user_officer, "divisional_officer", cls.see
        )
        assign(cls.profile_officer, "divisional_officer", SCOPE_DIVISION, unit=cls.see)

        # Project supervisor on the Sonpur project only.
        cls.user_sse = make_user("sse.auth")
        cls.profile_sse = make_profile(cls.user_sse, "project_officer", cls.see)
        assign(
            cls.profile_sse,
            "project_officer",
            SCOPE_PROJECT,
            unit=cls.see,
            project=cls.project_a,
        )

        # Field engineer on the Sonpur project only.
        cls.user_je = make_user("je.auth")
        cls.profile_je = make_profile(cls.user_je, "field_engineer", cls.see)
        assign(
            cls.profile_je,
            "field_engineer",
            SCOPE_PROJECT,
            unit=cls.see,
            project=cls.project_a,
        )

        # Read-only viewer of Sonpur.
        cls.user_viewer = make_user("viewer.auth")
        cls.profile_viewer = make_profile(cls.user_viewer, "viewer", cls.see)
        assign(cls.profile_viewer, "viewer", SCOPE_DIVISION, unit=cls.see)

        # System administrator (zone, administration only - no DPR authority).
        cls.user_admin = make_user("admin.auth")
        cls.profile_admin = make_profile(cls.user_admin, "system_admin", cls.hq)
        assign(cls.profile_admin, "system_admin", SCOPE_ZONE)

        # Legacy profile: field_engineer with NO assignment (fallback path).
        cls.user_legacy = make_user("legacy.auth")
        cls.profile_legacy = make_profile(
            cls.user_legacy, "field_engineer", cls.see
        )

        # Assignment is authoritative: stored role says divisional_head but the
        # only active assignment is a read-only viewer grant.
        cls.user_mixed = make_user("mixed.auth")
        cls.profile_mixed = make_profile(cls.user_mixed, "divisional_head", cls.see)
        assign(cls.profile_mixed, "viewer", SCOPE_DIVISION, unit=cls.see)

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
            submitted_by=user if status != "draft" else None,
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
    def test_field_engineer_project_list_scoped_to_own_project(self):
        self.login_as(self.user_je)
        response = self.client.get("/api/v1/projects/")
        self.assertEqual(response.status_code, 200)
        codes = [row["project_code"] for row in response.json()]
        self.assertEqual(codes, ["AUTH-SEE-1"])

    def test_field_engineer_foreign_project_detail_is_404(self):
        self.login_as(self.user_je)
        response = self.client.get(f"/api/v1/projects/{self.project_b.id}/")
        self.assertEqual(response.status_code, 404)

    def test_field_engineer_foreign_project_update_is_404(self):
        self.login_as(self.user_je)
        response = self.client.patch(
            f"/api/v1/projects/{self.project_b.id}/", {"status": "on_hold"}, format="json"
        )
        self.assertEqual(response.status_code, 404)

    def test_divisional_officer_sees_only_own_division(self):
        self.login_as(self.user_officer)
        response = self.client.get("/api/v1/projects/")
        codes = [row["project_code"] for row in response.json()]
        self.assertEqual(codes, ["AUTH-SEE-1"])

    def test_divisional_head_cross_division_detail_is_404(self):
        self.login_as(self.user_head)
        response = self.client.get(f"/api/v1/projects/{self.project_b.id}/")
        self.assertEqual(response.status_code, 404)

    def test_zone_user_sees_all_projects(self):
        self.login_as(self.user_hq)
        response = self.client.get("/api/v1/projects/")
        codes = {row["project_code"] for row in response.json()}
        self.assertEqual(codes, {"AUTH-SEE-1", "AUTH-DHN-1"})

    def test_out_of_jurisdiction_report_transition_is_404(self):
        report = self.create_report(self.project_b, self.user_sse, status="draft")
        self.login_as(self.user_je)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/submit/")
        self.assertEqual(response.status_code, 404)


class DivisionScopingTests(AuthorizationTestBase):
    def test_division_list_scoped_for_project_scope_user(self):
        self.login_as(self.user_je)
        response = self.client.get("/api/v1/divisions/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        codes = [row["code"] for row in data["divisions"]]
        self.assertIn("SEE", codes)
        self.assertNotIn("DHN", codes)
        self.assertEqual(data["division_count"], 1)

    def test_division_detail_out_of_scope_is_404(self):
        self.login_as(self.user_viewer)  # viewer scoped to SEE
        response = self.client.get(f"/api/v1/divisions/{self.dhn.id}/")
        self.assertEqual(response.status_code, 404)

    def test_division_dashboard_out_of_scope_is_404(self):
        self.login_as(self.user_viewer)
        response = self.client.get(f"/api/v1/divisions/{self.dhn.id}/dashboard/")
        self.assertEqual(response.status_code, 404)


class HeadquartersDashboardTests(AuthorizationTestBase):
    def test_headquarters_dashboard_allows_zone_scope(self):
        self.login_as(self.user_hq)
        response = self.client.get("/api/v1/dashboard/headquarters/")
        self.assertEqual(response.status_code, 200)

    def test_headquarters_dashboard_denied_for_divisional_head(self):
        self.login_as(self.user_head)
        response = self.client.get("/api/v1/dashboard/headquarters/")
        self.assertEqual(response.status_code, 403)

    def test_headquarters_dashboard_denied_for_viewer(self):
        self.login_as(self.user_viewer)
        response = self.client.get("/api/v1/dashboard/headquarters/")
        self.assertEqual(response.status_code, 403)


class WritePermissionTests(AuthorizationTestBase):
    def project_payload(self, code, division_id):
        return {
            "project_code": code,
            "project_name": "New Project",
            "category": "OTHER",
            "division": division_id,
            "status": "planned",
        }

    def test_field_engineer_cannot_create_project(self):
        self.login_as(self.user_je)
        response = self.client.post(
            "/api/v1/projects/", self.project_payload("AUTH-NEW-1", self.see.id), format="json"
        )
        self.assertEqual(response.status_code, 403)

    def test_viewer_cannot_create_project(self):
        self.login_as(self.user_viewer)
        response = self.client.post(
            "/api/v1/projects/", self.project_payload("AUTH-NEW-2", self.see.id), format="json"
        )
        self.assertEqual(response.status_code, 403)

    def test_divisional_officer_cannot_create_project(self):
        self.login_as(self.user_officer)
        response = self.client.post(
            "/api/v1/projects/", self.project_payload("AUTH-NEW-3", self.see.id), format="json"
        )
        self.assertEqual(response.status_code, 403)

    def test_divisional_head_creates_project_in_own_division(self):
        self.login_as(self.user_head)
        response = self.client.post(
            "/api/v1/projects/", self.project_payload("AUTH-NEW-4", self.see.id), format="json"
        )
        self.assertEqual(response.status_code, 201)

    def test_divisional_head_cannot_create_project_in_other_division(self):
        self.login_as(self.user_head)
        response = self.client.post(
            "/api/v1/projects/", self.project_payload("AUTH-NEW-5", self.dhn.id), format="json"
        )
        self.assertEqual(response.status_code, 403)

    def test_divisional_officer_cannot_edit_project(self):
        self.login_as(self.user_officer)
        response = self.client.patch(
            f"/api/v1/projects/{self.project_a.id}/",
            {"status": "on_hold"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_divisional_head_cannot_add_activity_out_of_scope(self):
        self.login_as(self.user_head)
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
    def dpr_payload(self, project, activity, date=None):
        return {
            "project": project.id,
            "reporting_date": (date or self.today).isoformat(),
            "entries": [
                {"activity_id": activity.id, "quantity_completed": 2.0, "manpower": 6}
            ],
        }

    def test_field_engineer_creates_and_submits_own_report(self):
        self.login_as(self.user_je)
        create = self.client.post(
            "/api/v1/reports/daily/",
            self.dpr_payload(self.project_a, self.activity_a),
            format="json",
        )
        self.assertEqual(create.status_code, 201)
        report_id = create.json()["report"]["id"]

        submit = self.client.post(f"/api/v1/reports/daily/{report_id}/submit/")
        self.assertEqual(submit.status_code, 200)
        self.assertEqual(submit.json()["report"]["status"], "submitted")

    def test_field_engineer_cannot_create_report_out_of_jurisdiction(self):
        self.login_as(self.user_je)
        response = self.client.post(
            "/api/v1/reports/daily/",
            self.dpr_payload(self.project_b, self.activity_b),
            format="json",
        )
        self.assertEqual(response.status_code, 404)

    def test_divisional_officer_cannot_create_report(self):
        self.login_as(self.user_officer)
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

    def test_divisional_head_reviews_and_approves_report(self):
        report = self.create_report(
            self.project_a, self.user_sse, status="submitted"
        )
        self.login_as(self.user_head)

        review = self.client.post(f"/api/v1/reports/daily/{report.id}/review/")
        self.assertEqual(review.status_code, 200)
        self.assertEqual(review.json()["report"]["status"], "reviewed")

        approve = self.client.post(f"/api/v1/reports/daily/{report.id}/approve/")
        self.assertEqual(approve.status_code, 200)
        self.assertEqual(approve.json()["report"]["status"], "approved")

    def test_divisional_officer_cannot_approve_report(self):
        report = self.create_report(
            self.project_a, self.user_sse, status="reviewed"
        )
        self.login_as(self.user_officer)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/approve/")
        self.assertEqual(response.status_code, 403)

    def test_divisional_officer_cannot_reopen_approved_report(self):
        report = self.create_report(
            self.project_a, self.user_sse, status="approved"
        )
        self.login_as(self.user_officer)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/return/")
        self.assertEqual(response.status_code, 400)
        report.refresh_from_db()
        self.assertEqual(report.status, 'approved')

    def test_field_engineer_cannot_review_others_report(self):
        report = self.create_report(
            self.project_a, self.user_sse, status="submitted"
        )
        self.login_as(self.user_je)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/review/")
        self.assertEqual(response.status_code, 403)

    def test_admin_cannot_approve_report(self):
        report = self.create_report(
            self.project_a, self.user_sse, status="reviewed"
        )
        self.login_as(self.user_admin)
        # System administrators carry no engineering/report authority: the
        # report is not even visible to them (out of jurisdiction -> 404).
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/approve/")
        self.assertEqual(response.status_code, 404)

    def test_only_creator_can_submit(self):
        report = self.create_report(
            self.project_a, self.user_sse, status="draft", entries=True
        )
        # Make it look like someone else's draft.
        DailyProgressReport.objects.filter(pk=report.pk).update(
            submitted_by=self.user_head
        )
        self.login_as(self.user_je)
        response = self.client.post(f"/api/v1/reports/daily/{report.id}/submit/")
        self.assertEqual(response.status_code, 403)


class WeeklyExportTests(AuthorizationTestBase):
    def export_url(self, project):
        start = (self.today - timedelta(days=self.today.weekday())).isoformat()
        end = (
            self.today + timedelta(days=6 - self.today.weekday())
        ).isoformat()
        return f"/api/v1/reports/weekly/export/?project={project.id}&start={start}&end={end}"

    def test_field_engineer_cannot_export_weekly(self):
        self.login_as(self.user_je)
        response = self.client.get(self.export_url(self.project_a))
        self.assertEqual(response.status_code, 403)

    def test_weekly_export_out_of_scope_is_404(self):
        self.login_as(self.user_je)
        response = self.client.get(self.export_url(self.project_b))
        self.assertEqual(response.status_code, 404)

    def test_divisional_officer_exports_weekly(self):
        self.create_report(self.project_a, self.user_sse, status="submitted")
        self.login_as(self.user_officer)
        response = self.client.get(self.export_url(self.project_a))
        self.assertEqual(response.status_code, 200)
        self.assertIn("spreadsheetml", response["Content-Type"])


class AdministrationTests(AuthorizationTestBase):
    def test_admin_can_view_user_directory(self):
        self.login_as(self.user_admin)
        response = self.client.get("/api/v1/users/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("results", response.json())

    def test_divisional_head_cannot_view_user_directory(self):
        self.login_as(self.user_head)
        response = self.client.get("/api/v1/users/")
        self.assertEqual(response.status_code, 403)

    def test_viewer_cannot_view_user_directory(self):
        self.login_as(self.user_viewer)
        response = self.client.get("/api/v1/users/")
        self.assertEqual(response.status_code, 403)


class DashboardSessionTests(AuthorizationTestBase):
    def test_dashboard_me_returns_assignment_and_permissions(self):
        self.login_as(self.user_head)
        response = self.client.get("/api/v1/dashboard/me/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["assignment"]["role"], "divisional_head")
        self.assertEqual(data["assignment"]["scope_type"], SCOPE_DIVISION)
        self.assertIn("projects.create", data["permissions"])
        self.assertIn("destination", data)

    def test_dashboard_me_field_engineer_has_no_write_permissions(self):
        self.login_as(self.user_je)
        data = self.client.get("/api/v1/dashboard/me/").json()
        self.assertNotIn("projects.create", data["permissions"])
        self.assertIn("dpr.submit", data["permissions"])

    def test_pending_actions_counts_for_verifier(self):
        self.create_report(self.project_a, self.user_sse, status="submitted")
        self.login_as(self.user_head)
        response = self.client.get("/api/v1/dashboard/pending-actions/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["awaiting_verification"], 1)
        self.assertEqual(data["awaiting_approval"], 0)
        self.assertEqual(
            data["total"],
            data["to_submit"] + data["awaiting_verification"] + data["awaiting_approval"],
        )


class LegacyAndAssignmentPrecedenceTests(AuthorizationTestBase):
    def test_legacy_profile_without_assignments_has_no_access(self):
        self.login_as(self.user_legacy)
        response = self.client.get("/api/v1/projects/")
        self.assertEqual(response.status_code, 403)

        foreign = self.client.get(f"/api/v1/projects/{self.project_b.id}/")
        self.assertEqual(foreign.status_code, 403)

        create = self.client.post(
            "/api/v1/projects/",
            {
                "project_code": "AUTH-LEG-1",
                "project_name": "Blocked",
                "category": "OTHER",
                "division": self.see.id,
            },
            format="json",
        )
        self.assertEqual(create.status_code, 403)

    def test_assignments_are_authoritative_over_profile_role(self):
        # profile.role claims divisional_head (which can create projects) but
        # the only active assignment is a viewer grant: no permission mixing.
        self.assertEqual(self.profile_mixed.role, "divisional_head")
        self.login_as(self.user_mixed)
        response = self.client.post(
            "/api/v1/projects/",
            {
                "project_code": "AUTH-MIX-1",
                "project_name": "Blocked",
                "category": "OTHER",
                "division": self.see.id,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 403)

        projects = self.client.get("/api/v1/projects/")
        self.assertEqual(projects.status_code, 200)  # viewer can still read
