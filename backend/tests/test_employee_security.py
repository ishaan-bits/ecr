import secrets
from datetime import timedelta

from rest_framework.test import APIClient

from apps.accounts import access
from apps.accounts.models import (
    SCOPE_DIVISION,
    SCOPE_ZONE,
    ApplicationRole,
    RolePermission,
    UserRoleAssignment,
)
from apps.organisation.models import Designation, EmployeeProfile, OrganisationUnit
from apps.projects.models import Project, AuditEntry
from .test_authorization import AuthorizationTestBase, make_profile, make_user


class EmployeeSecurityTests(AuthorizationTestBase):
    """Account lifecycle, session revocation and privilege-escalation guards."""

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        # A zonal system administrator (kept active for these tests) acts as
        # the non-CSTE authority needed to exercise the last-CSTE guard.
        # The guard tests below prove that even a full zonal administrator
        # cannot leave the department without a CSTE.
        cls.admin_role = ApplicationRole.objects.create(
            code="system_admin",
            name="System Administrator",
            description="Zonal account administration (demonstration).",
            is_active=True,
        )
        for code in (
            "users.view",
            "users.create",
            "users.edit",
            "users.deactivate",
            "users.reset_password",
            "roles.view",
            "roles.assign",
            "permissions.manage",
            "settings.manage",
        ):
            RolePermission.objects.create(role=cls.admin_role, code=code)
        cls.user_admin = make_user("admin.auth")
        cls.profile_admin = make_profile(cls.user_admin, "system_admin", cls.hq)
        UserRoleAssignment.objects.create(
            profile=cls.profile_admin,
            role=cls.admin_role,
            scope_type=SCOPE_ZONE,
            unit=cls.hq,
            is_primary=True,
        )

    def setUp(self):
        super().setUp()
        self.login_as(self.user_admin)
        self.password = secrets.token_urlsafe(20)
        self.assignment = dict(
            role="sse",
            scope_type="assigned_records",
            unit=self.see.pk,
            projects=[self.project_a.pk],
        )
        self.payload = dict(
            username="onboard",
            display_name="Test employee",
            employee_code="T-900",
            designation=self.designation.pk,
            unit=self.see.pk,
            password=self.password,
            assignment=self.assignment,
        )

    def create(self):
        result = self.client.post("/api/v1/users/", self.payload, format="json")
        self.assertEqual(result.status_code, 201, result.data)
        self.assertNotIn(self.password, result.content.decode())
        return EmployeeProfile.objects.get(pk=result.data["id"])

    # ------------------------------------------------------------------ #
    # Onboarding / sessions / transfer / reset
    # ------------------------------------------------------------------ #
    def test_onboarding_requires_change_then_session_survives(self):
        employee = self.create()
        self.assertTrue(employee.user.check_password(self.password))
        browser = APIClient(enforce_csrf_checks=True)
        login = dict(username="T-900", password=self.password)
        self.assertEqual(browser.post("/api/v1/auth/login/", login).status_code, 403)
        token = browser.get("/api/v1/auth/csrf/").data["csrfToken"]
        result = browser.post("/api/v1/auth/login/", login, HTTP_X_CSRFTOKEN=token)
        self.assertTrue(result.data["must_change_password"])
        self.assertTrue(browser.cookies["sessionid"]["httponly"])
        self.assertEqual(browser.get("/api/v1/projects/").status_code, 403)
        new = secrets.token_urlsafe(20)
        body = dict(current_password=self.password, new_password=new, confirm_password=new)
        token = browser.cookies["csrftoken"].value
        self.assertEqual(
            browser.post("/api/v1/auth/change-password/", body, HTTP_X_CSRFTOKEN=token).status_code,
            200,
        )
        response = browser.get("/api/v1/projects/")
        self.assertEqual([r["id"] for r in response.data], [self.project_a.pk])
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(browser.post("/api/v1/auth/logout/").status_code, 403)
        self.assertEqual(
            browser.post("/api/v1/auth/logout/", HTTP_X_CSRFTOKEN=token).status_code, 200
        )
        self.assertEqual(browser.get("/api/v1/projects/").status_code, 401)

    def test_transfer_closes_grants_and_invalidates_session(self):
        employee = self.create()
        browser = APIClient()
        browser.force_login(employee.user)
        grant = dict(
            role="sse",
            scope_type="assigned_records",
            unit=self.dhn.pk,
            projects=[self.project_b.pk],
        )
        url = f"/api/v1/users/{employee.pk}/"
        # A unit move without a matching assignment is refused atomically.
        self.assertEqual(
            self.client.patch(url, {"unit": self.dhn.pk}, format="json").status_code, 400
        )
        employee.refresh_from_db()
        self.assertEqual(employee.unit_id, self.see.pk)
        response = self.client.patch(
            url, {"unit": self.dhn.pk, "assignment": grant}, format="json"
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(len(response.data["assignments"]), 2)
        self.assertEqual(
            access.visible_project_ids(employee, "projects.view"), {self.project_b.id}
        )
        # Every session of the transferred employee is revoked.
        self.assertFalse(browser.get("/api/v1/auth/me/").data["authenticated"])

    def test_reactivation_does_not_revive_old_session(self):
        browser = APIClient()
        browser.force_login(self.user_sse)
        url = f"/api/v1/users/{self.profile_sse.pk}/"
        for action in ("deactivate", "activate"):
            self.assertEqual(self.client.post(url + action + "/").status_code, 200)
        self.assertEqual(browser.get("/api/v1/projects/").status_code, 401)

    def test_reset_does_not_disclose_password(self):
        result = self.client.post(
            f"/api/v1/users/{self.profile_sse.pk}/reset-password/",
            {"password": self.password},
        )
        self.assertEqual(result.status_code, 200)
        self.assertTrue(result.data["must_change_password"])
        self.assertNotIn(self.password, result.content.decode())
        self.assertFalse(AuditEntry.objects.filter(summary__contains=self.password).exists())

    # ------------------------------------------------------------------ #
    # Escalation guards
    # ------------------------------------------------------------------ #
    def test_sse_cannot_self_escalate_or_manage_others(self):
        # An SSE cannot change its own account or grant itself a new role.
        self.login_as(self.user_sse)
        profile_url = f"/api/v1/users/{self.profile_sse.pk}/"
        self.assertEqual(
            self.client.patch(
                profile_url, {"display_name": "Renamed"}, format="json"
            ).status_code,
            403,
        )
        escalate = dict(
            role="deputy_cste", scope_type="division", unit=self.see.pk
        )
        self.assertEqual(
            self.client.post(profile_url + "assignments/", escalate, format="json").status_code,
            403,
        )
        self.assertEqual(
            self.client.post(profile_url + "deactivate/").status_code, 403
        )
        # Nor can an SSE assign a role to a colleague.
        target_user = make_user("sse.target")
        target = make_profile(target_user, "sse", self.see, designation=self.designation)
        self.assertEqual(
            self.client.post(
                f"/api/v1/users/{target.pk}/assignments/",
                self.assignment,
                format="json",
            ).status_code,
            403,
        )

    def test_reject_mismatched_assignment_atomically(self):
        self.assignment["projects"] = [self.project_b.pk]  # other division
        self.assertEqual(
            self.client.post("/api/v1/users/", self.payload, format="json").status_code, 400
        )
        self.assertFalse(EmployeeProfile.objects.filter(employee_code="T-900").exists())

    def test_expired_and_inactive_grants_do_not_restore_legacy_authority(self):
        self.login_as(self.user_deputy_see)
        for state in (
            {"end_date": self.today - timedelta(days=1)},
            {"end_date": None, "is_active": False},
        ):
            self.profile_deputy_see.role_assignments.update(**state)
            me = self.client.get("/api/v1/auth/me/").data
            self.assertEqual(me["permissions"], [])
            self.assertEqual(me["default_destination"], "/unauthorized")
            self.assertEqual(self.client.get("/api/v1/projects/").status_code, 403)

    def test_no_zone_scope_borrowing_and_no_foreign_switch(self):
        # A second, narrower assignment must not leak the CSTE's zone scope.
        edit = UserRoleAssignment.objects.create(
            profile=self.profile_cste,
            role=self.roles["deputy_cste"],
            scope_type="project",
            project=self.project_a,
            unit=self.see,
        )
        self.login_as(self.user_cste)
        self.assertEqual(len(self.client.get("/api/v1/projects/").data), 3)
        switch = "/api/v1/auth/switch-assignment/"
        foreign = self.profile_deputy_dhn.role_assignments.first()
        self.assertEqual(
            self.client.post(switch, {"assignment_id": foreign.pk}, format="json").status_code,
            404,
        )
        self.assertEqual(
            self.client.post(switch, {"assignment_id": edit.pk}, format="json").status_code, 200
        )
        # After switching, only the project-scoped assignment applies.
        for project, expected in ((self.project_a, 200), (self.project_b, 404)):
            result = self.client.patch(
                f"/api/v1/projects/{project.pk}/", {"remarks": "checked"}, format="json"
            )
            self.assertEqual(result.status_code, expected)

    def test_unrelated_project_and_employee_filters(self):
        Project.objects.create(project_code="HIDDEN", project_name="Hidden", division=self.see)
        self.login_as(self.user_sse_single)
        self.assertEqual(self.client.get("/api/v1/projects/?search=HIDDEN").data, [])
        self.assertEqual(
            self.client.get(f"/api/v1/divisions/{self.see.pk}/").data["total_projects"], 1
        )
        for endpoint in (
            "organisation/employees",
            "monitoring/history",
            "monitoring/manpower",
            "users/choices",
            "roles",
        ):
            self.assertEqual(self.client.get(f"/api/v1/{endpoint}/").status_code, 403)

    def test_readonly_cannot_delete_activity(self):
        self.login_as(self.user_sse)
        self.assertEqual(
            self.client.delete(f"/api/v1/activities/{self.activity_a.pk}/").status_code, 405
        )

    def test_forged_status_author_and_duplicate_draft(self):
        self.login_as(self.user_sse)
        body = dict(
            project=self.project_a.pk,
            reporting_date=str(self.today),
            submitted_by=self.user_admin.pk,
            entries=[dict(activity_id=self.activity_a.pk, quantity=2)],
        )
        url = "/api/v1/reports/daily/"
        # Forged statuses are refused on create and on edit.
        self.assertEqual(
            self.client.post(url, dict(body, status="approved"), format="json").status_code, 400
        )
        report = self.client.post(url, body, format="json").data["report"]
        self.assertEqual(report["submitted_by"], self.user_sse.username)
        detail = f"{url}{report['id']}/"
        self.assertEqual(
            self.client.patch(detail, dict(body, status="approved"), format="json").status_code,
            400,
        )
        self.assertEqual(self.client.patch(detail, body, format="json").status_code, 200)
        # A second SSE can neither duplicate nor edit someone else's draft.
        self.login_as(self.user_sse_single)
        self.assertEqual(self.client.post(url, body, format="json").status_code, 400)
        self.assertEqual(self.client.patch(detail, body, format="json").status_code, 403)

    def test_return_requires_remark_and_resubmission_preserves_actor(self):
        report = self.create_report(self.project_a, self.user_sse, status="submitted")
        url = f"/api/v1/reports/daily/{report.pk}/"
        self.login_as(self.user_deputy_see)
        self.assertEqual(self.client.post(url + "return/").status_code, 400)
        response = self.client.post(url + "return/", {"remark": "Check quantities"})
        self.assertEqual(response.data["report"]["reviewer_remark"], "Check quantities")
        self.login_as(self.user_sse)
        self.assertEqual(
            self.client.post(url + "submit/").data["report"]["submitted_by"],
            self.user_sse.username,
        )

    def test_self_verification_denied_even_when_granted(self):
        report = self.create_report(
            self.project_a, self.user_deputy_see, status="submitted"
        )
        self.login_as(self.user_deputy_see)
        self.assertEqual(
            self.client.post(f"/api/v1/reports/daily/{report.pk}/review/").status_code, 403
        )

    # ------------------------------------------------------------------ #
    # Administration filters and history
    # ------------------------------------------------------------------ #
    def test_admin_filters_and_history(self):
        employee = self.create()
        grant = employee.role_assignments.get()
        filtered = self.client.get("/api/v1/users/?search=T-900&role=sse&status=active")
        self.assertEqual(filtered.data["count"], 1)
        self.assertEqual(self.client.get("/api/v1/roles/").status_code, 200)
        self.assertEqual(self.client.get("/api/v1/users/choices/").status_code, 200)
        self.assertEqual(
            self.client.post(
                f"/api/v1/users/{employee.pk}/revoke/", {"assignment_id": grant.pk}
            ).status_code,
            200,
        )
        self.assertFalse(access.active_assignments(employee).exists())
        # The row itself is preserved for history.
        self.assertTrue(employee.role_assignments.exists())

    def test_hq_five_divisions_and_separate_headquarters(self):
        for code in ("DNR", "SPJ", "DDU"):
            division = OrganisationUnit.objects.create(
                name=code, code=code, unit_type="division"
            )
            Project.objects.create(project_code=code, project_name=code, division=division)
        self.login_as(self.user_cste)
        data = self.client.get("/api/v1/dashboard/headquarters/").data
        # SEE-1 + SEE-2 + DHN-1 + DNR + SPJ + DDU
        self.assertEqual(data["metrics"]["total_projects"], 6)
        self.assertEqual(len(data["divisions"]), 5)
        divisions = self.client.get("/api/v1/divisions/").data
        self.assertEqual(divisions["division_count"], 5)
        self.assertEqual(
            len([d for d in divisions["divisions"] if d["unit_type"] == "headquarters"]), 1
        )
        dash = self.client.get(f"/api/v1/divisions/{self.see.pk}/dashboard/")
        self.assertEqual(dash.status_code, 200)

    def test_designation_cannot_promote_a_field_user(self):
        self.profile_sse.designation = Designation.objects.create(name="Executive")
        self.profile_sse.save()
        self.login_as(self.user_sse)
        self.assertEqual(
            self.client.get("/api/v1/dashboard/headquarters/").status_code, 403
        )

    def test_inactive_role_cannot_authenticate_operational_requests(self):
        role = ApplicationRole.objects.get(code="sse")
        role.is_active = False
        role.save(update_fields=["is_active"])
        self.login_as(self.user_sse)
        self.assertEqual(self.client.get("/api/v1/projects/").status_code, 403)

    def test_other_project_cannot_receive_activity_by_patch(self):
        self.login_as(self.user_deputy_see)
        result = self.client.patch(
            f"/api/v1/activities/{self.activity_a.pk}/", {"project": self.project_b.pk}
        )
        self.assertEqual(result.status_code, 403)
        self.activity_a.refresh_from_db()
        self.assertEqual(self.activity_a.project_id, self.project_a.pk)

    # ------------------------------------------------------------------ #
    # Last-CSTE guard (successor of the old last-admin guard)
    # ------------------------------------------------------------------ #
    def test_deactivating_the_last_cste_is_blocked(self):
        self.login_as(self.user_admin)
        response = self.client.post(f"/api/v1/users/{self.profile_cste.pk}/deactivate/")
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn("Keep at least one active CSTE account.", str(response.data))
        self.profile_cste.user.refresh_from_db()
        self.assertTrue(self.profile_cste.user.is_active)

    def test_replacing_the_last_cste_assignment_is_blocked(self):
        self.login_as(self.user_admin)
        response = self.client.post(
            f"/api/v1/users/{self.profile_cste.pk}/assignments/",
            {"role": "deputy_cste", "scope_type": SCOPE_DIVISION, "unit": self.see.pk},
            format="json",
        )
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn("Keep at least one active CSTE account.", str(response.data))
        self.assertTrue(
            self.profile_cste.role_assignments.filter(
                role__code="cste", role__is_active=True, is_active=True
            ).exists()
        )

    def test_second_cste_present_allows_handover(self):
        extra_user = make_user("cste.second")
        extra_profile = make_profile(extra_user, "cste", self.hq)
        UserRoleAssignment.objects.create(
            profile=extra_profile,
            role=self.roles["cste"],
            scope_type=SCOPE_ZONE,
            unit=self.hq,
            is_primary=True,
        )
        self.login_as(self.user_admin)
        response = self.client.post(f"/api/v1/users/{self.profile_cste.pk}/deactivate/")
        self.assertEqual(response.status_code, 200, response.data)
        self.profile_cste.user.refresh_from_db()
        self.assertFalse(self.profile_cste.user.is_active)

    def test_legacy_system_admin_last_admin_guard_still_exists(self):
        # The historical "keep at least one permanent system administrator"
        # guard remains in administration.writable().
        from apps.accounts.administration import writable
        from rest_framework.exceptions import PermissionDenied

        actor = type("StubRequest", (), {"user": self.user_cste})()
        with self.assertRaises(PermissionDenied) as ctx:
            writable(actor, self.profile_admin)
        self.assertIn("at least one permanent system administrator", str(ctx.exception))
