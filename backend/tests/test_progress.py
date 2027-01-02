"""Unit tests for the centralised progress calculation engine.

Three-tier progress policy under test:

* VERIFIED totals (default) count only ``reviewed`` / ``approved`` reports.
* REPORTED totals additionally count ``submitted`` (pending review) and are
  used for over-completion validation, report expectations and manpower.
* Draft and returned reports never contribute to either total.
"""
from datetime import timedelta
from decimal import Decimal

from django.test import TestCase
from django.utils import timezone

from apps.core.progress import (
    REPORTED_STATUSES,
    VERIFIED_STATUSES,
    activity_stats,
    completion_percent,
    cumulative_completed,
    opening_before_period,
    period_progress,
    progress_before,
    project_indicative_progress,
    week_bounds,
)
from apps.organisation.models import OrganisationUnit
from apps.projects.models import Project, ProjectActivity, UnitOfMeasure
from apps.reporting.models import DailyProgressEntry, DailyProgressReport
from apps.reporting.services import ReportValidationError, build_rows, validate_entries


class ProgressCalculationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.today = timezone.localdate()
        cls.division = OrganisationUnit.objects.create(
            name="Test Division", code="TST", unit_type="division"
        )
        cls.unit = UnitOfMeasure.objects.create(code="KM", name="Kilometres", symbol="km")
        cls.project = Project.objects.create(
            project_code="TST-001",
            project_name="Test Project",
            category="ABS",
            division=cls.division,
            status="in_progress",
            start_date=cls.today - timedelta(days=100),
            target_date=cls.today + timedelta(days=30),
        )
        cls.activity = ProjectActivity.objects.create(
            project=cls.project,
            activity_code="A1",
            activity_name="Cable laying",
            unit=cls.unit,
            total_quantity=Decimal("171.000"),
            opening_completed=Decimal("106.000"),
            opening_reference_date=cls.today - timedelta(days=49),
            target_date=cls.today + timedelta(days=60),
            status="in_progress",
        )

    def _report(self, day, status="reviewed", quantity=None, manpower=None, activity=None):
        report = DailyProgressReport.objects.create(
            project=self.project, reporting_date=day, status=status
        )
        if quantity is not None:
            DailyProgressEntry.objects.create(
                report=report,
                activity=activity or self.activity,
                quantity_completed=quantity,
                manpower=manpower,
            )
        return report

    def test_opening_balance_only_counts_entries_after_reference_date(self):
        before = self.today - timedelta(days=60)
        self._report(before, quantity=Decimal("5.000"))
        self.assertEqual(cumulative_completed(self.activity), Decimal("106.000"))

    def test_reviewed_counts_but_draft_and_submitted_do_not(self):
        day1 = self.today - timedelta(days=3)
        day2 = self.today - timedelta(days=2)
        day3 = self.today - timedelta(days=1)
        self._report(day1, status="submitted", quantity=Decimal("2.000"))
        self._report(day2, status="draft", quantity=Decimal("3.000"))
        self._report(day3, status="reviewed", quantity=Decimal("1.500"))
        # Only the reviewed entry inflates the verified cumulative total;
        # the submitted entry shows up in REPORTED totals only.
        self.assertEqual(cumulative_completed(self.activity), Decimal("107.500"))
        self.assertEqual(
            cumulative_completed(self.activity, statuses=REPORTED_STATUSES),
            Decimal("109.500"),
        )

    def test_submitted_increases_reported_but_not_verified_cumulative(self):
        day = self.today - timedelta(days=2)
        self._report(day, status="submitted", quantity=Decimal("6.900"))
        self.assertEqual(cumulative_completed(self.activity), Decimal("106.000"))
        self.assertEqual(
            cumulative_completed(self.activity, statuses=REPORTED_STATUSES),
            Decimal("112.900"),
        )
        # Returned work is counted by neither total.
        self._report(self.today - timedelta(days=1), status="returned", quantity=Decimal("4.000"))
        self.assertEqual(cumulative_completed(self.activity), Decimal("106.000"))
        self.assertEqual(
            cumulative_completed(self.activity, statuses=REPORTED_STATUSES),
            Decimal("112.900"),
        )

    def test_review_flips_pending_to_verified_exactly_once(self):
        report = self._report(self.today - timedelta(days=2), status="submitted", quantity=Decimal("6.900"))
        self.assertEqual(cumulative_completed(self.activity), Decimal("106.000"))
        report.status = "reviewed"
        report.save(update_fields=["status"])
        self.assertEqual(cumulative_completed(self.activity), Decimal("112.900"))
        # A report lives in exactly one status, so the entry is counted once.
        self.assertEqual(
            cumulative_completed(self.activity, statuses=VERIFIED_STATUSES),
            cumulative_completed(self.activity, statuses=REPORTED_STATUSES),
        )
        self.assertEqual(activity_stats(self.activity)["cumulative_completed"], Decimal("112.900"))

        from apps.core.progress import eligible_entries_queryset

        self.assertEqual(eligible_entries_queryset(self.activity).count(), 1)

    def test_over_completion_validation_counts_pending_and_verified(self):
        # (c) A pending (submitted) quantity is counted against the scope.
        pending = self._report(
            self.today - timedelta(days=4), status="submitted", quantity=Decimal("6.900")
        )
        entries = [{"activity_id": self.activity.id, "quantity_completed": 60}]
        # verified 106 + pending 6.9 + 60 = 172.9 > 171 -> flagged.
        with self.assertRaises(ReportValidationError) as ctx:
            validate_entries(self.project, self.today, entries)
        self.assertIn("over_completion", ctx.exception.field_errors)
        # The pending total itself never over-completes: 106 + 6.9 + 50 <= 171.
        validate_entries(
            self.project, self.today,
            [{"activity_id": self.activity.id, "quantity_completed": 50}],
        )
        # Drafts are ignored entirely: 106 + 60 = 166 <= 171.
        DailyProgressReport.objects.filter(pk=pending.pk).update(status="draft")
        validate_entries(self.project, self.today, entries)

        # verified 165 + pending 10 against 171 must flag even a single unit.
        second = ProjectActivity.objects.create(
            project=self.project,
            activity_code="A6",
            activity_name="Second activity",
            unit=self.unit,
            total_quantity=Decimal("171.000"),
            opening_completed=Decimal("106.000"),
            opening_reference_date=self.today - timedelta(days=49),
            status="in_progress",
        )
        self._report(self.today - timedelta(days=3), status="reviewed", quantity=Decimal("59.000"), activity=second)
        self._report(self.today - timedelta(days=2), status="submitted", quantity=Decimal("10.000"), activity=second)
        with self.assertRaises(ReportValidationError) as ctx:
            validate_entries(
                self.project, self.today,
                [{"activity_id": second.id, "quantity_completed": 1}],
            )
        self.assertIn("over_completion", ctx.exception.field_errors)

    def test_build_rows_reports_pending_quantity(self):
        rows = build_rows(self.project, self.today, {})
        self.assertEqual(rows[0]["previously_completed"], 106.0)
        self.assertEqual(rows[0]["pending_quantity"], 0.0)
        self.assertEqual(rows[0]["cumulative_completed"], 106.0)

        self._report(self.today - timedelta(days=2), status="submitted", quantity=Decimal("6.900"))
        rows = build_rows(self.project, self.today, {})
        # Pending work is surfaced separately; verified totals stay put.
        self.assertEqual(rows[0]["previously_completed"], 106.0)
        self.assertEqual(rows[0]["pending_quantity"], 6.9)
        self.assertEqual(rows[0]["cumulative_completed"], 106.0)

        DailyProgressReport.objects.filter(reporting_date=self.today - timedelta(days=2)).update(status="reviewed")
        rows = build_rows(self.project, self.today, {})
        self.assertEqual(rows[0]["previously_completed"], 112.9)
        self.assertEqual(rows[0]["pending_quantity"], 0.0)

    def test_remaining_and_percent(self):
        self._report(self.today - timedelta(days=2), quantity=Decimal("6.900"))
        stats = activity_stats(self.activity)
        self.assertEqual(stats["cumulative_completed"], Decimal("112.900"))
        self.assertEqual(stats["remaining_quantity"], Decimal("58.100"))
        self.assertEqual(stats["completion_percent"], Decimal("66.0"))

    def test_weekly_progress_and_opening_week(self):
        self._report(self.today - timedelta(days=10), quantity=Decimal("4.000"))
        for i in range(7):
            self._report(self.today - timedelta(days=i), quantity=Decimal("1.000"))
        start, end = week_bounds(self.today)
        # use an explicit 7-day window covering the last week of entries
        start = self.today - timedelta(days=6)
        opening = opening_before_period(self.activity, start)
        self.assertEqual(opening, Decimal("110.000"))  # 106 + 4
        self.assertEqual(period_progress(self.activity, start, end if end >= start else self.today), Decimal("7.000"))

    def test_zero_planned_quantity_returns_none_percent(self):
        activity = ProjectActivity.objects.create(
            project=self.project,
            activity_code="A2",
            activity_name="Placeholder",
            unit=self.unit,
            total_quantity=Decimal("0"),
            opening_completed=Decimal("0"),
        )
        stats = activity_stats(activity)
        self.assertIsNone(stats["completion_percent"])
        self.assertFalse(stats["overdue"])

    def test_over_completion_is_flagged_not_capped(self):
        self._report(self.today - timedelta(days=2), quantity=Decimal("70.000"))
        stats = activity_stats(self.activity)
        self.assertTrue(stats["over_completed"])
        self.assertEqual(stats["cumulative_completed"], Decimal("176.000"))
        self.assertEqual(stats["remaining_quantity"], Decimal("-5.000"))

    def test_progress_before_excludes_current_day(self):
        self._report(self.today, quantity=Decimal("1.000"))
        self.assertEqual(progress_before(self.activity, self.today), Decimal("106.000"))
        self.assertEqual(cumulative_completed(self.activity), Decimal("107.000"))

    def test_completion_percent_helper(self):
        self.assertIsNone(completion_percent(Decimal("5"), Decimal("0")))
        self.assertEqual(completion_percent(Decimal("50"), Decimal("200")), Decimal("25.0"))

    def test_indicative_project_progress_is_unweighted_average(self):
        second = ProjectActivity.objects.create(
            project=self.project,
            activity_code="A3",
            activity_name="Termination",
            unit=self.unit,
            total_quantity=Decimal("100.000"),
            opening_completed=Decimal("0.000"),
            opening_reference_date=self.today - timedelta(days=10),
            status="in_progress",
        )
        report = self._report(self.today - timedelta(days=1), quantity=Decimal("6.900"))
        DailyProgressEntry.objects.create(
            report=report, activity=second, quantity_completed=Decimal("50.000")
        )
        value = project_indicative_progress(self.project)
        # activity 1: 112.9/171 = 66.0%; activity 2: 50/100 = 50.0%; average = 58.0
        self.assertEqual(value, Decimal("58.0"))

    def test_overdue_activity_detection(self):
        activity = ProjectActivity.objects.create(
            project=self.project,
            activity_code="A4",
            activity_name="Late work",
            unit=self.unit,
            total_quantity=Decimal("10.000"),
            opening_completed=Decimal("0.000"),
            target_date=self.today - timedelta(days=3),
            status="in_progress",
        )
        self.assertTrue(activity_stats(activity)["overdue"])
        self._report(self.today - timedelta(days=5), quantity=Decimal("10.000"), activity=activity)
        self.assertFalse(activity_stats(activity)["overdue"])

    def test_missing_target_date_is_not_overdue(self):
        activity = ProjectActivity.objects.create(
            project=self.project,
            activity_code="A5",
            activity_name="No target",
            unit=self.unit,
            total_quantity=Decimal("10.000"),
            opening_completed=Decimal("0.000"),
            target_date=None,
            status="in_progress",
        )
        self.assertFalse(activity_stats(activity)["overdue"])
