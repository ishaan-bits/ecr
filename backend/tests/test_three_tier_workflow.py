"""End-to-end acceptance tests for the three-tier reporting workflow.

Covers the stakeholder-confirmed flow compactly:

* SSE files a draft -> submits -> "Pending review"
* Deputy CSTE verifies (final) or returns with a remark
* verified progress counts only reviewed/approved reports, pending work is
  surfaced separately and still drives over-completion validation
* Excel confirm can hand reports straight to the deputy's queue
* the three-tier migration command and the demonstration seed are stable
"""
import io
from datetime import timedelta
from decimal import Decimal

from django.core.management import call_command
from django.test import TestCase

from apps.accounts.models import ApplicationRole
from apps.core.management.commands.seed_demo_users import ABS_PROJECT_CODE, DEMO_ACCOUNTS
from apps.core.progress import cumulative_completed
from apps.organisation.models import Designation
from apps.projects.models import ProjectActivity
from apps.reporting.models import DailyProgressReport
from apps.reporting.services import build_rows

from .test_authorization import AuthorizationTestBase
from .test_excel_import import ExcelImportTestBase


class ThreeTierWorkflowTests(AuthorizationTestBase):
    def test_sse_draft_submit_shows_pending_review_label(self):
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

        listed = self.client.get("/api/v1/reports/daily/?mine=1").json()
        row = next(r for r in listed["results"] if r["id"] == report_id)
        self.assertEqual(row["status"], "submitted")
        self.assertEqual(row["status_label"], "Pending review")

    def test_verification_moves_report_into_verified_metrics(self):
        self.login_as(self.user_sse)
        create = self.client.post(
            "/api/v1/reports/daily/",
            self.dpr_payload(self.project_a, self.activity_a),
            format="json",
        )
        report_id = create.json()["report"]["id"]
        self.client.post(f"/api/v1/reports/daily/{report_id}/submit/")

        # Pending review bumps the headquarters counter.
        self.login_as(self.user_cste)
        hq = self.client.get("/api/v1/dashboard/headquarters/").json()
        self.assertEqual(hq["metrics"]["pending_verification"], 1)
        self.assertNotIn(
            report_id,
            [
                row["id"]
                for row in hq["recent_reports"]
                if row["status"] in ("reviewed", "approved")
            ],
        )

        # The deputy of the same division verifies it (final).
        self.login_as(self.user_deputy_see)
        verify = self.client.post(f"/api/v1/reports/daily/{report_id}/review/")
        self.assertEqual(verify.status_code, 200, verify.content)
        self.assertEqual(verify.json()["report"]["status"], "reviewed")
        self.assertEqual(verify.json()["report"]["status_label"], "Verified")
        # Authorship survives verification.
        self.assertEqual(verify.json()["report"]["submitted_by"], self.user_sse.username)

        # Headquarters now shows no pending work and lists the verified report.
        self.login_as(self.user_cste)
        hq = self.client.get("/api/v1/dashboard/headquarters/").json()
        self.assertEqual(hq["metrics"]["pending_verification"], 0)
        self.assertIn(report_id, [row["id"] for row in hq["recent_reports"]])
        verified = self.client.get("/api/v1/reports/daily/?status=verified").json()
        self.assertIn(report_id, [row["id"] for row in verified["results"]])

    def test_return_correct_resubmit_cycle(self):
        self.login_as(self.user_sse)
        create = self.client.post(
            "/api/v1/reports/daily/",
            self.dpr_payload(self.project_a, self.activity_a),
            format="json",
        )
        report_id = create.json()["report"]["id"]
        url = f"/api/v1/reports/daily/{report_id}/"
        self.client.post(url + "submit/")

        # Return without a remark is refused.
        self.login_as(self.user_deputy_see)
        self.assertEqual(self.client.post(url + "return/").status_code, 400)

        returned = self.client.post(
            url + "return/", {"remark": "Quantity for day 2 needs the site log"}
        )
        self.assertEqual(returned.status_code, 200)
        self.assertEqual(returned.json()["report"]["status"], "returned")
        self.assertEqual(
            returned.json()["report"]["status_label"], "Returned for correction"
        )

        # The SSE sees the remark, corrects and resubmits.
        self.login_as(self.user_sse)
        detail = self.client.get(url).json()
        self.assertEqual(
            detail["report"]["reviewer_remark"],
            "Quantity for day 2 needs the site log",
        )
        corrected = self.client.patch(
            url,
            {"entries": [{"activity_id": self.activity_a.id, "quantity_completed": 4.0}]},
            format="json",
        )
        self.assertEqual(corrected.status_code, 200, corrected.content)
        resubmit = self.client.post(url + "submit/")
        self.assertEqual(resubmit.status_code, 200)
        self.assertEqual(resubmit.json()["report"]["status"], "submitted")

        # Back in the deputy's queue for the final verification.
        self.login_as(self.user_deputy_see)
        queue = self.client.get("/api/v1/reports/daily/?queue=review").json()
        self.assertIn(report_id, [row["id"] for row in queue["results"]])
        verify = self.client.post(url + "review/")
        self.assertEqual(verify.status_code, 200)
        self.assertEqual(verify.json()["report"]["status"], "reviewed")

    def test_pending_submitted_quantity_blocks_over_completion(self):
        # activity_a: opening 40 of a 100 scope.
        self.login_as(self.user_sse)
        early = self.client.post(
            "/api/v1/reports/daily/",
            {
                "project": self.project_a.id,
                "reporting_date": (self.today - timedelta(days=2)).isoformat(),
                "entries": [
                    {"activity_id": self.activity_a.id, "quantity_completed": 6.9}
                ],
            },
            format="json",
        )
        self.assertEqual(early.status_code, 201, early.content)
        self.client.post(f"/api/v1/reports/daily/{early.json()['report']['id']}/submit/")

        # Pending (submitted) work counts: 40 + 6.9 + 60 > 100.
        blocked = self.client.post(
            "/api/v1/reports/daily/",
            {
                "project": self.project_a.id,
                "reporting_date": self.today.isoformat(),
                "entries": [
                    {"activity_id": self.activity_a.id, "quantity_completed": 60}
                ],
            },
            format="json",
        )
        self.assertEqual(blocked.status_code, 400)
        self.assertIn("over_completion", blocked.json().get("fields", {}))

        # 40 + 6.9 + 50 = 96.9 still fits the scope.
        allowed = self.client.post(
            "/api/v1/reports/daily/",
            {
                "project": self.project_a.id,
                "reporting_date": self.today.isoformat(),
                "entries": [
                    {"activity_id": self.activity_a.id, "quantity_completed": 50}
                ],
            },
            format="json",
        )
        self.assertEqual(allowed.status_code, 201, allowed.content)

    def test_draft_quantity_is_ignored_for_over_completion(self):
        self.login_as(self.user_sse)
        draft = self.client.post(
            "/api/v1/reports/daily/",
            {
                "project": self.project_a.id,
                "reporting_date": (self.today - timedelta(days=2)).isoformat(),
                "entries": [
                    {"activity_id": self.activity_a.id, "quantity_completed": 6.9}
                ],
            },
            format="json",
        )
        self.assertEqual(draft.status_code, 201, draft.content)
        # Never submitted: 40 + 59 = 99 <= 100 (a counted draft would be 105.9).
        allowed = self.client.post(
            "/api/v1/reports/daily/",
            {
                "project": self.project_a.id,
                "reporting_date": self.today.isoformat(),
                "entries": [
                    {"activity_id": self.activity_a.id, "quantity_completed": 59}
                ],
            },
            format="json",
        )
        self.assertEqual(allowed.status_code, 201, allowed.content)

    def test_verified_cumulative_progress_pattern(self):
        # Spec example: 106 verified opening + 6.9 pending against 171 scope.
        activity = ProjectActivity.objects.create(
            project=self.project_a,
            activity_code="ABS-1",
            activity_name="Cable trenching",
            unit=self.unit,
            total_quantity=Decimal("171.000"),
            opening_completed=Decimal("106.000"),
            opening_reference_date=self.today - timedelta(days=49),
            status="in_progress",
        )
        self.login_as(self.user_sse)
        create = self.client.post(
            "/api/v1/reports/daily/",
            {
                "project": self.project_a.id,
                "reporting_date": (self.today - timedelta(days=2)).isoformat(),
                "entries": [{"activity_id": activity.id, "quantity_completed": 6.9}],
            },
            format="json",
        )
        self.assertEqual(create.status_code, 201, create.content)
        self.client.post(f"/api/v1/reports/daily/{create.json()['report']['id']}/submit/")

        # Pending review: verified cumulative stays at 106; 6.9 is pending.
        self.assertEqual(cumulative_completed(activity), Decimal("106.000"))
        row = next(
            r
            for r in build_rows(self.project_a, self.today, {})
            if r["activity_id"] == activity.id
        )
        self.assertEqual(row["previously_completed"], 106.0)
        self.assertEqual(row["pending_quantity"], 6.9)

        # After verification the pending work is folded in exactly once.
        self.login_as(self.user_deputy_see)
        verify = self.client.post(
            f"/api/v1/reports/daily/{create.json()['report']['id']}/review/"
        )
        self.assertEqual(verify.status_code, 200, verify.content)

        self.assertEqual(cumulative_completed(activity), Decimal("112.900"))
        row = next(
            r
            for r in build_rows(self.project_a, self.today, {})
            if r["activity_id"] == activity.id
        )
        self.assertEqual(row["previously_completed"], 112.9)
        self.assertEqual(row["pending_quantity"], 0.0)

    def test_report_status_display_labels(self):
        self.login_as(self.user_sse)
        options = self.client.get("/api/v1/settings/options/").json()
        labels = {row["value"]: row["label"] for row in options["report_statuses"]}
        self.assertEqual(
            labels,
            {
                "draft": "Draft",
                "submitted": "Pending review",
                "reviewed": "Verified",
                "approved": "Verified",
                "returned": "Returned for correction",
            },
        )


class ExcelConfirmWorkflowTests(ExcelImportTestBase):
    """Excel confirmation feeds the three-tier review queue."""

    def test_confirm_submit_queues_reports_and_second_confirm_is_idempotent(self):
        data = self.upload().json()
        batch_id = data["batch"]["id"]

        confirmed = self.confirm(batch_id, options={"submit": True})
        self.assertEqual(confirmed.status_code, 200, confirmed.content)
        self.assertFalse(confirmed.json()["already_imported"])

        reports = DailyProgressReport.objects.filter(project=self.project)
        self.assertEqual(reports.count(), 2)
        self.assertEqual(set(reports.values_list("status", flat=True)), {"submitted"})

        # The division deputy picks them up for review.
        self.client.force_authenticate(user=self.deputy)
        queue = self.client.get("/api/v1/reports/daily/?queue=review").json()
        self.assertEqual(queue["count"], 2)
        pending = self.client.get("/api/v1/dashboard/pending-actions/").json()
        self.assertEqual(pending["awaiting_verification"], 2)
        self.assertNotIn("awaiting_approval", pending)

        # A second confirmation never duplicates the imported reports.
        again = self.confirm(batch_id, options={"submit": True})
        self.assertEqual(again.status_code, 200)
        self.assertTrue(again.json()["already_imported"])
        self.assertEqual(
            DailyProgressReport.objects.filter(project=self.project).count(), 2
        )


class MigrationAndSeedTests(TestCase):
    def test_migrate_three_tier_roles_is_idempotent(self):
        # A legacy role the command must retire on --apply.
        legacy = ApplicationRole.objects.create(
            code="hq_officer", name="Headquarters Officer", is_active=True
        )

        dry_run = io.StringIO()
        call_command("migrate_three_tier_roles", stdout=dry_run)
        self.assertIn("Dry run only", dry_run.getvalue())
        # Dry runs change nothing.
        legacy.refresh_from_db()
        self.assertTrue(legacy.is_active)

        for _ in range(2):
            call_command("migrate_three_tier_roles", "--apply", stdout=io.StringIO())

        active = set(
            ApplicationRole.objects.filter(is_active=True).values_list("code", flat=True)
        )
        self.assertEqual(active, {"cste", "deputy_cste", "sse"})
        legacy.refresh_from_db()
        self.assertFalse(legacy.is_active)

        # Designations required by the seed are ensured by the command.
        for abbreviation in ("CSTE", "Dy. CSTE", "SSE"):
            self.assertTrue(Designation.objects.filter(abbreviation=abbreviation).exists())

    def test_demo_seed_accounts_shape(self):
        self.assertEqual(len(DEMO_ACCOUNTS), 16)

        # Exactly the three active role codes.
        role_codes = {row[3] for row in DEMO_ACCOUNTS}
        self.assertEqual(role_codes, {"cste", "deputy_cste", "sse"})
        self.assertEqual(sum(1 for row in DEMO_ACCOUNTS if row[3] == "cste"), 1)
        self.assertEqual(sum(1 for row in DEMO_ACCOUNTS if row[3] == "sse"), 10)

        # Every division has a Deputy CSTE.
        deputy_divisions = {row[4] for row in DEMO_ACCOUNTS if row[3] == "deputy_cste"}
        self.assertEqual(deputy_divisions, {"DNR", "DHN", "SEE", "SPJ", "DDU"})
        self.assertEqual(
            {row[4] for row in DEMO_ACCOUNTS if row[3] == "sse"},
            {"DNR", "DHN", "SEE", "SPJ", "DDU"},
        )

        # Both Sonpur SSEs carry the ABS demonstration project.
        sonpur_sses = [
            row for row in DEMO_ACCOUNTS if row[3] == "sse" and row[4] == "SEE"
        ]
        self.assertEqual(len(sonpur_sses), 2)
        for row in sonpur_sses:
            self.assertIn(ABS_PROJECT_CODE, [c.strip() for c in row[6].split(",")])

        # One zonal CSTE account at headquarters.
        cste_row = next(row for row in DEMO_ACCOUNTS if row[3] == "cste")
        self.assertEqual(cste_row[4], "ECR-HQ")
        self.assertEqual(cste_row[5], "zone")
