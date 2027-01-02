"""Tests for the analytics API (overview / reporting / projects).

Covered contracts:

* the status donut is mutually exclusive and always sums to the population,
* headquarters is never presented as a division,
* division scope is enforced before aggregation (403 without a division for
  non-zone callers, 404 for a foreign division),
* verified progress and the reconstructed trend count VERIFIED reports only,
* trend dates are contiguous and non-decreasing for additions only,
* coverage never contains future dates and distinguishes none/missing,
* filters and an empty population stay well-formed,
* units are never summed across activities,
* workflow status counts reconcile and waiting ages are correct,
* manpower counts REPORTED entries only (draft excluded).
"""
from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from apps.organisation.models import OrganisationUnit
from apps.projects.models import Project, ProjectActivity, UnitOfMeasure
from apps.reporting.models import DailyProgressEntry, DailyProgressReport

from .test_authorization import AuthorizationTestBase


class AnalyticsTestBase(AuthorizationTestBase):
    """Two seeded divisions plus the remaining three and an HQ project."""

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.dnr = _division(cls.zone, "Danapur Division", "DNR")
        cls.spj = _division(cls.zone, "Samastipur Division", "SPJ")
        cls.ddu = _division(
            cls.zone, "Pandit Deen Dayal Upadhyaya Division", "DDU"
        )
        # HQ-managed project: it belongs to the population but to no division row.
        cls.hq_project = Project.objects.create(
            project_code="ANL-HQ-1",
            project_name="Headquarters Backbone",
            category="OFC",
            division=cls.hq,
            status="in_progress",
            start_date=cls.today - timedelta(days=60),
            target_date=cls.today + timedelta(days=60),
        )

    def get(self, url, user=None):
        if user is not None:
            self.login_as(user)
        return self.client.get(url)


def _division(parent, name, code):
    return OrganisationUnit.objects.create(
        name=name, code=code, unit_type="division", parent=parent
    )


def make_report(project, date, status="draft", user=None, submitted_at=None, entries=None):
    report = DailyProgressReport.objects.create(
        project=project,
        reporting_date=date,
        status=status,
        submitted_by=user,
        submitted_at=submitted_at,
    )
    for activity, quantity, manpower in entries or []:
        DailyProgressEntry.objects.create(
            report=report,
            activity=activity,
            quantity_completed=quantity,
            manpower=manpower,
        )
    return report


class StatusDonutTests(AnalyticsTestBase):
    def test_status_donut_is_mutually_exclusive_and_sums_to_total(self):
        today = self.today
        # One project per bucket, plus two that the precedence rules must
        # re-classify (past-target planned -> overdue, past-target on_hold
        # is also overdue because overdue outranks on_hold).
        Project.objects.create(
            project_code="ANL-CAN-1",
            project_name="Cancelled",
            category="OTHER",
            division=self.see,
            status="cancelled",
            target_date=today + timedelta(days=10),
        )
        Project.objects.create(
            project_code="ANL-CMP-1",
            project_name="Completed",
            category="OTHER",
            division=self.see,
            status="completed",
            target_date=today - timedelta(days=5),
        )
        Project.objects.create(
            project_code="ANL-ODU-1",
            project_name="Late in progress",
            category="OTHER",
            division=self.see,
            status="in_progress",
            target_date=today - timedelta(days=5),
        )
        Project.objects.create(
            project_code="ANL-HLD-1",
            project_name="Held",
            category="OTHER",
            division=self.see,
            status="on_hold",
            target_date=today + timedelta(days=10),
        )
        Project.objects.create(
            project_code="ANL-PLN-1",
            project_name="Planned",
            category="OTHER",
            division=self.see,
            status="planned",
            target_date=today + timedelta(days=10),
        )
        Project.objects.create(
            project_code="ANL-PLN-2",
            project_name="Planned but late",
            category="OTHER",
            division=self.see,
            status="planned",
            target_date=today - timedelta(days=5),
        )

        data = self.get("/api/v1/analytics/overview/", user=self.user_cste).json()
        donut = data["status_donut"]

        self.assertEqual(donut["total"], data["kpis"]["total_projects"])
        self.assertEqual(donut["total"], Project.objects.count())
        counts = {row["key"]: row["count"] for row in donut["items"]}
        # No key may appear twice and every project lands in exactly one bucket.
        self.assertEqual(len(counts), len(donut["items"]))
        self.assertEqual(sum(counts.values()), donut["total"])
        self.assertEqual(
            counts,
            {
                "cancelled": 1,
                "completed": 1,
                "overdue": 2,
                "on_hold": 1,
                "in_progress": 4,
                "planned": 1,
            },
        )
        for row in donut["items"]:
            self.assertEqual(
                row["percent"], round(row["count"] / donut["total"] * 100, 1)
            )
            self.assertTrue(row["count"] > 0)

        # A cancelled project is never also counted as completed/overdue.
        self.assertEqual(counts["cancelled"], 1)
        self.assertEqual(counts["completed"], 1)


class DivisionScopeTests(AnalyticsTestBase):
    def test_headquarters_overview_lists_five_divisions_only(self):
        data = self.get("/api/v1/analytics/overview/", user=self.user_cste).json()
        rows = data["division_progress"]
        codes = [row["code"] for row in rows]
        self.assertEqual(len(rows), 5)
        self.assertEqual(set(codes), {"DNR", "DHN", "SEE", "SPJ", "DDU"})
        self.assertNotIn("ECR-HQ", codes)
        self.assertNotIn(self.hq.code, codes)
        # The HQ-managed project belongs to no division row.
        self.assertEqual(
            sum(row["total_projects"] for row in rows), Project.objects.count() - 1
        )
        # Sorted by progress descending, None last.
        progresses = [row["progress"] for row in rows]
        known = [p for p in progresses if p is not None]
        self.assertEqual(known, sorted(known, reverse=True))
        for row in rows:
            for key in (
                "id",
                "name",
                "code",
                "progress",
                "measurable_projects",
                "delayed_projects",
                "total_projects",
                "latest_report_date",
            ):
                self.assertIn(key, row)

    def test_division_scoped_caller_sees_only_their_division(self):
        url = f"/api/v1/analytics/overview/?division={self.see.id}"
        data = self.get(url, user=self.user_deputy_see).json()
        self.assertEqual([row["code"] for row in data["division_progress"]], ["SEE"])
        self.assertEqual(data["filters"]["division"], self.see.id)

        reporting = self.get(
            f"/api/v1/analytics/reporting/?division={self.see.id}",
            user=self.user_deputy_see,
        ).json()
        self.assertEqual(
            [row["code"] for row in reporting["coverage"]["divisions"]], ["SEE"]
        )
        self.assertEqual([row["code"] for row in reporting["division_table"]], ["SEE"])

        portfolio = self.get(
            f"/api/v1/analytics/projects/?division={self.see.id}",
            user=self.user_deputy_see,
        ).json()
        self.assertEqual([row["code"] for row in portfolio["portfolio_by_division"]], ["SEE"])

    def test_foreign_division_is_not_found(self):
        for url in (
            f"/api/v1/analytics/overview/?division={self.dhn.id}",
            f"/api/v1/analytics/reporting/?division={self.dhn.id}",
            f"/api/v1/analytics/projects/?division={self.dhn.id}",
        ):
            response = self.get(url, user=self.user_deputy_see)
            self.assertEqual(response.status_code, 404, url)

    def test_non_zone_caller_requires_a_division(self):
        for url in (
            "/api/v1/analytics/overview/",
            "/api/v1/analytics/reporting/",
            "/api/v1/analytics/projects/",
        ):
            response = self.get(url, user=self.user_sse)
            self.assertEqual(response.status_code, 403, url)

        allowed = self.get(
            f"/api/v1/analytics/overview/?division={self.see.id}", user=self.user_sse
        )
        self.assertEqual(allowed.status_code, 200)
        # Scoping still limits the SSE to assigned projects.
        self.assertEqual(allowed.json()["kpis"]["total_projects"], 2)

        denied = self.get(
            f"/api/v1/analytics/overview/?division={self.dhn.id}", user=self.user_sse
        )
        self.assertEqual(denied.status_code, 404)

    def test_analytics_require_authentication(self):
        for url in (
            "/api/v1/analytics/overview/",
            "/api/v1/analytics/reporting/",
            "/api/v1/analytics/projects/",
        ):
            response = self.client.get(url)
            self.assertEqual(response.status_code, 401, url)


class VerifiedProgressTests(AnalyticsTestBase):
    """Draft/submitted work never moves verified progress or the trend."""

    def _overview(self, **extra):
        query = f"/api/v1/analytics/overview/?project={self.project_a.id}"
        if extra:
            query += "&" + "&".join(f"{k}={v}" for k, v in extra.items())
        return self.get(query, user=self.user_cste).json()

    def test_only_verified_reports_move_progress(self):
        day = self.today - timedelta(days=2)
        report = make_report(
            self.project_a,
            day,
            status="draft",
            user=self.user_sse,
            entries=[(self.activity_a, Decimal("10.000"), 4)],
        )

        data = self._overview()
        self.assertEqual(data["kpis"]["verified_progress"], 40.0)
        self.assertEqual(data["kpis"]["pending_verification"], 0)
        self.assertEqual(data["kpis"]["verified_dprs_in_range"], 0)
        self.assertEqual(data["trend"]["points"][-1]["percent"], 40.0)
        self.assertEqual(
            next(p for p in data["trend"]["points"] if p["date"] == day.isoformat())[
                "percent"
            ],
            40.0,
        )

        # Pending review: still invisible to verified maths, but counted as pending.
        report.status = "submitted"
        report.submitted_at = timezone.now()
        report.save(update_fields=["status", "submitted_at", "updated_at"])
        data = self._overview()
        self.assertEqual(data["kpis"]["verified_progress"], 40.0)
        self.assertEqual(data["kpis"]["pending_verification"], 1)
        self.assertEqual(data["kpis"]["verified_dprs_in_range"], 0)
        self.assertEqual(data["trend"]["points"][-1]["percent"], 40.0)

        # Verification folds the quantity in exactly once.
        report.status = "reviewed"
        report.save(update_fields=["status", "updated_at"])
        data = self._overview()
        self.assertEqual(data["kpis"]["verified_progress"], 50.0)
        self.assertEqual(data["kpis"]["pending_verification"], 0)
        self.assertEqual(data["kpis"]["verified_dprs_in_range"], 1)
        self.assertEqual(data["trend"]["points"][-1]["percent"], 50.0)
        self.assertEqual(
            next(p for p in data["trend"]["points"] if p["date"] == day.isoformat())[
                "percent"
            ],
            50.0,
        )
        # The quantity was added exactly once: 40 + 10 = 50, not 60/70.
        self.assertEqual(data["kpis"]["verified_progress"], 50.0)

    def test_trend_dates_are_contiguous_and_non_decreasing(self):
        make_report(
            self.project_a,
            self.today - timedelta(days=3),
            status="reviewed",
            user=self.user_sse,
            entries=[(self.activity_a, Decimal("5.000"), 3)],
        )
        make_report(
            self.project_a,
            self.today - timedelta(days=1),
            status="reviewed",
            user=self.user_sse,
            entries=[(self.activity_a, Decimal("5.000"), 3)],
        )

        data = self._overview(range="7d")
        trend = data["trend"]
        self.assertIn("Reconstructed", trend["label"])

        expected_dates = [
            (self.today - timedelta(days=offset)).isoformat() for offset in range(6, -1, -1)
        ]
        self.assertEqual([p["date"] for p in trend["points"]], expected_dates)

        percents = [p["percent"] for p in trend["points"]]
        self.assertTrue(all(p is not None for p in percents))
        self.assertEqual(percents, sorted(percents))
        self.assertEqual(percents, [40.0, 40.0, 40.0, 45.0, 45.0, 50.0, 50.0])
        self.assertEqual(
            [p["verified_reports"] for p in trend["points"]], [0, 0, 0, 1, 0, 1, 0]
        )

    def test_units_are_never_summed_across_activities(self):
        project = Project.objects.create(
            project_code="ANL-MIX-1",
            project_name="Mixed units",
            category="OTHER",
            division=self.see,
            status="in_progress",
            start_date=self.today - timedelta(days=20),
            target_date=self.today + timedelta(days=40),
        )
        nos = UnitOfMeasure.objects.create(code="NOS", name="Numbers", symbol="nos")
        ProjectActivity.objects.create(
            project=project,
            activity_code="MIX-KM",
            activity_name="Route work",
            unit=self.unit,  # KM
            total_quantity=Decimal("100.000"),
            opening_completed=Decimal("50.000"),
            status="in_progress",
        )
        ProjectActivity.objects.create(
            project=project,
            activity_code="MIX-NOS",
            activity_name="Cabinets",
            unit=nos,
            total_quantity=Decimal("10.000"),
            opening_completed=Decimal("10.000"),
            status="in_progress",
        )

        data = self.get(
            f"/api/v1/analytics/overview/?project={project.id}", user=self.user_cste
        ).json()
        # 50% and 100% (capped) averaged: 75.0 — never (50+10)/(100+10).
        self.assertEqual(data["kpis"]["verified_progress"], 75.0)
        self.assertNotEqual(data["kpis"]["verified_progress"], 54.5)


class FiltersAndEmptyPopulationTests(AnalyticsTestBase):
    def test_filters_change_the_population(self):
        base = self.get("/api/v1/analytics/overview/", user=self.user_cste).json()
        total = base["kpis"]["total_projects"]
        self.assertEqual(total, Project.objects.count())

        abs_total = Project.objects.filter(category="ABS").count()
        by_category = self.get(
            "/api/v1/analytics/overview/?category=ABS", user=self.user_cste
        ).json()
        self.assertEqual(by_category["kpis"]["total_projects"], abs_total)

        planned_total = Project.objects.filter(status="planned").count()
        self.assertEqual(planned_total, 0)
        Project.objects.create(
            project_code="ANL-PLN-9",
            project_name="Future works",
            category="OTHER",
            division=self.dhn,
            status="planned",
            start_date=self.today + timedelta(days=5),
            target_date=self.today + timedelta(days=40),
        )
        by_status = self.get(
            "/api/v1/analytics/overview/?status=planned", user=self.user_cste
        ).json()
        self.assertEqual(by_status["kpis"]["total_projects"], 1)
        self.assertEqual(by_status["kpis"]["in_progress"], 0)
        self.assertEqual(by_status["kpis"]["planned"], 1)

        by_project = self.get(
            f"/api/v1/analytics/overview/?project={self.project_a.id}",
            user=self.user_cste,
        ).json()
        self.assertEqual(by_project["kpis"]["total_projects"], 1)

        see_total = Project.objects.filter(division=self.see).count()
        by_division = self.get(
            f"/api/v1/analytics/overview/?division={self.see.id}", user=self.user_cste
        ).json()
        self.assertEqual(by_division["kpis"]["total_projects"], see_total)
        self.assertEqual(
            [row["code"] for row in by_division["division_progress"]], ["SEE"]
        )

    def test_empty_population_stays_well_formed(self):
        data = self.get(
            "/api/v1/analytics/overview/?project=999999", user=self.user_cste
        ).json()
        kpis = data["kpis"]
        self.assertEqual(kpis["total_projects"], 0)
        self.assertEqual(kpis["in_progress"], 0)
        self.assertEqual(kpis["delayed"], 0)
        self.assertEqual(kpis["pending_verification"], 0)
        self.assertEqual(kpis["verified_progress"], None)
        self.assertEqual(kpis["verified_dprs_in_range"], 0)
        self.assertEqual(data["status_donut"], {"total": 0, "items": []})
        self.assertEqual(data["attention"], [])
        self.assertEqual(len(data["division_progress"]), 5)
        self.assertTrue(all(row["total_projects"] == 0 for row in data["division_progress"]))
        self.assertTrue(all(row["progress"] is None for row in data["division_progress"]))
        self.assertTrue(
            all(point["percent"] is None for point in data["trend"]["points"])
        )

        reporting = self.get(
            "/api/v1/analytics/reporting/?project=999999", user=self.user_cste
        ).json()
        self.assertEqual(reporting["workflow"]["waiting"]["pending_total"], 0)
        self.assertEqual(reporting["workflow"]["waiting"]["oldest_hours"], None)
        self.assertEqual(sum(r["count"] for r in reporting["workflow"]["current_status"]), 0)

        portfolio = self.get(
            "/api/v1/analytics/projects/?project=999999", user=self.user_cste
        ).json()
        self.assertEqual(portfolio["categories"], [])
        self.assertEqual(portfolio["milestones"]["overdue"], [])
        self.assertTrue(all(t["total"] == 0 for t in portfolio["manpower"]["trend"]))


class CoverageTests(AnalyticsTestBase):
    def test_coverage_has_no_future_dates_and_marks_missing(self):
        data = self.get(
            f"/api/v1/analytics/reporting/?division={self.see.id}&range=7d",
            user=self.user_deputy_see,
        ).json()
        dates = data["coverage"]["dates"]
        expected = [
            (self.today - timedelta(days=offset)).isoformat() for offset in range(6, -1, -1)
        ]
        self.assertEqual(dates, expected)
        self.assertTrue(all(date <= self.today.isoformat() for date in dates))

        # SEE has two in-progress projects started 30 days ago and no reports:
        # every day is expected but nothing was filed.
        yesterday = (self.today - timedelta(days=1)).isoformat()
        cell = data["coverage"]["divisions"][0]["cells"][yesterday]
        self.assertEqual(cell["state"], "missing")
        self.assertEqual(cell["expected"], 2)
        self.assertEqual(cell["submitted"], 0)
        self.assertEqual(cell["missing"], 2)

    def test_coverage_marks_none_before_project_start(self):
        future_division = _division(self.zone, "Future Works Division", "FUT")
        Project.objects.create(
            project_code="ANL-FUT-1",
            project_name="Not started yet",
            category="OTHER",
            division=future_division,
            status="in_progress",
            start_date=self.today + timedelta(days=3),
        )
        # Custom range reaching into the future: dates stop at today.
        data = self.get(
            f"/api/v1/analytics/reporting/?division={future_division.id}"
            f"&range=custom&from={(self.today - timedelta(days=3)).isoformat()}"
            f"&to={(self.today + timedelta(days=5)).isoformat()}",
            user=self.user_cste,
        ).json()
        dates = data["coverage"]["dates"]
        self.assertEqual(dates[-1], self.today.isoformat())
        self.assertTrue(all(date <= self.today.isoformat() for date in dates))
        for date in dates:
            cell = data["coverage"]["divisions"][0]["cells"][date]
            self.assertEqual(cell["state"], "none")
            self.assertEqual(cell["expected"], 0)


class WorkflowTests(AnalyticsTestBase):
    def _seed_reports(self):
        now = timezone.now()
        reports = [
            make_report(self.project_a, self.today - timedelta(days=1), "draft", self.user_sse),
            make_report(
                self.project_a,
                self.today - timedelta(days=2),
                "submitted",
                self.user_sse,
                submitted_at=now - timedelta(hours=49),
            ),
            make_report(self.project_a, self.today - timedelta(days=3), "reviewed", self.user_sse),
            make_report(self.project_a, self.today - timedelta(days=4), "approved", self.user_sse),
            make_report(self.project_a, self.today - timedelta(days=5), "returned", self.user_sse),
            make_report(
                self.project_a,
                self.today - timedelta(days=6),
                "submitted",
                self.user_sse,
                submitted_at=now - timedelta(hours=2),
            ),
        ]
        return reports

    def test_current_status_counts_sum_to_the_in_range_total(self):
        self._seed_reports()
        data = self.get(
            f"/api/v1/analytics/reporting/?division={self.see.id}&range=7d",
            user=self.user_deputy_see,
        ).json()
        workflow = data["workflow"]
        counts = {row["key"]: row["count"] for row in workflow["current_status"]}
        # "approved" is merged into "Verified" so the chart never shows two
        # entries with the same label; the total is unchanged.
        self.assertEqual(
            counts,
            {"draft": 1, "submitted": 2, "reviewed": 2, "returned": 1},
        )
        self.assertNotIn("approved", counts)
        self.assertEqual(sum(counts.values()), 6)
        self.assertEqual(workflow["in_range"], {"submitted": 2, "verified": 2, "returned": 1})
        # in-range events cover every status except drafts.
        self.assertEqual(
            sum(workflow["in_range"].values()), sum(counts.values()) - counts["draft"]
        )

    def test_waiting_age_buckets(self):
        self._seed_reports()
        data = self.get(
            f"/api/v1/analytics/reporting/?division={self.see.id}&range=7d",
            user=self.user_deputy_see,
        ).json()
        waiting = data["workflow"]["waiting"]
        self.assertEqual(waiting["pending_total"], 2)
        self.assertEqual(waiting["over_24h"], 1)
        self.assertEqual(waiting["over_48h"], 1)
        self.assertAlmostEqual(waiting["oldest_hours"], 49.0, delta=0.2)
        self.assertIsNotNone(waiting["oldest_at"])

    def test_division_table_and_sse_performance(self):
        self._seed_reports()
        data = self.get(
            f"/api/v1/analytics/reporting/?division={self.see.id}&range=7d",
            user=self.user_deputy_see,
        ).json()

        table = {row["code"]: row for row in data["division_table"]}
        self.assertEqual(list(table), ["SEE"])
        self.assertEqual(table["SEE"]["expected_yesterday"], 2)
        self.assertEqual(table["SEE"]["submitted_yesterday"], 0)
        self.assertEqual(table["SEE"]["pending"], 2)
        self.assertEqual(table["SEE"]["verified_in_range"], 2)
        self.assertEqual(table["SEE"]["returned_in_range"], 1)

        by_profile = {row["profile_id"]: row for row in data["sse_performance"]}
        sse_row = by_profile[self.profile_sse.id]
        self.assertEqual(sse_row["projects"], 2)
        self.assertEqual(sse_row["submitted_in_range"], 2)
        self.assertEqual(sse_row["verified_in_range"], 2)
        self.assertEqual(sse_row["returned_in_range"], 1)
        self.assertEqual(sse_row["pending"], 2)
        self.assertEqual(
            sse_row["latest_submission"], (self.today - timedelta(days=2)).isoformat()
        )

        # Zone-wide reporting has no single division, so no SSE breakdown.
        zone_data = self.get("/api/v1/analytics/reporting/", user=self.user_cste).json()
        self.assertEqual(zone_data["sse_performance"], [])


class ManpowerTests(AnalyticsTestBase):
    def test_manpower_counts_reported_entries_only(self):
        make_report(
            self.project_a,
            self.today - timedelta(days=2),
            "draft",
            self.user_sse,
            entries=[(self.activity_a, Decimal("1.000"), 10)],
        )
        make_report(
            self.project_a,
            self.today - timedelta(days=1),
            "submitted",
            self.user_sse,
            entries=[(self.activity_a, Decimal("1.000"), 7)],
        )
        make_report(
            self.project_a,
            self.today,
            "reviewed",
            self.user_sse,
            entries=[(self.activity_a, Decimal("1.000"), 5)],
        )

        data = self.get(
            f"/api/v1/analytics/projects/?project={self.project_a.id}&range=7d",
            user=self.user_cste,
        ).json()
        by_date = {row["date"]: row["total"] for row in data["manpower"]["trend"]}
        self.assertEqual(by_date[(self.today - timedelta(days=2)).isoformat()], 0)
        self.assertEqual(by_date[(self.today - timedelta(days=1)).isoformat()], 7)
        self.assertEqual(by_date[self.today.isoformat()], 5)
        # Draft manpower (10) is excluded: 7 + 5, never 22.
        self.assertEqual(sum(row["total"] for row in data["manpower"]["trend"]), 12)
        self.assertIn("not unique workers", data["manpower"]["note"])
        self.assertTrue(
            all(
                date <= self.today.isoformat()
                for date in by_date
            )
        )


class ProjectsPortfolioTests(AnalyticsTestBase):
    def test_portfolio_reconciles_with_the_status_donut(self):
        overview = self.get("/api/v1/analytics/overview/", user=self.user_cste).json()
        portfolio = self.get("/api/v1/analytics/projects/", user=self.user_cste).json()

        donut_counts = {row["key"]: row["count"] for row in overview["status_donut"]["items"]}
        summed = {key: 0 for key in donut_counts}
        for row in portfolio["portfolio_by_division"]:
            self.assertEqual(
                sum(
                    row[key]
                    for key in (
                        "completed",
                        "in_progress",
                        "overdue",
                        "planned",
                        "on_hold",
                        "cancelled",
                    )
                ),
                Project.objects.filter(division_id=row["id"]).count(),
            )
            for key in summed:
                summed[key] += row[key]

        # Headquarters is not a portfolio row, so its in-progress project is
        # the only difference between the two aggregations.
        self.assertNotIn(
            self.hq.id, [row["id"] for row in portfolio["portfolio_by_division"]]
        )
        self.assertEqual(sum(summed.values()), overview["status_donut"]["total"] - 1)
        self.assertEqual(summed["in_progress"], donut_counts["in_progress"] - 1)
        for key, value in summed.items():
            if key != "in_progress":
                self.assertEqual(value, donut_counts[key])

    def test_milestones_and_categories_shape(self):
        Project.objects.create(
            project_code="ANL-LATE-1",
            project_name="Late project",
            category="MAINT",
            division=self.dhn,
            status="in_progress",
            start_date=self.today - timedelta(days=10),
            target_date=self.today - timedelta(days=3),
        )
        Project.objects.create(
            project_code="ANL-NOTGT-1",
            project_name="No target",
            category="MAINT",
            division=self.dhn,
            status="in_progress",
            start_date=self.today - timedelta(days=10),
        )
        data = self.get("/api/v1/analytics/projects/", user=self.user_cste).json()

        overdue = {row["project_code"]: row for row in data["milestones"]["overdue"]}
        self.assertIn("ANL-LATE-1", overdue)
        self.assertEqual(overdue["ANL-LATE-1"]["days_remaining"], -3)
        self.assertEqual(overdue["ANL-LATE-1"]["status_label"], "In Progress")

        missing = {row["project_code"]: row for row in data["milestones"]["missing_target"]}
        self.assertIn("ANL-NOTGT-1", missing)
        self.assertIsNone(missing["ANL-NOTGT-1"]["target_date"])
        self.assertIsNone(missing["ANL-NOTGT-1"]["days_remaining"])

        for row in data["milestones"]["overdue"] + data["milestones"]["next_30"]:
            for key in (
                "id",
                "project_code",
                "project_name",
                "division_code",
                "target_date",
                "days_remaining",
                "progress",
                "status",
                "status_label",
            ):
                self.assertIn(key, row)

        categories = {row["key"]: row for row in data["categories"]}
        self.assertIn("MAINT", categories)
        self.assertEqual(categories["MAINT"]["label"], "Maintenance Works")
        self.assertEqual(
            categories["MAINT"]["total"],
            Project.objects.filter(category="MAINT").count(),
        )
        self.assertEqual(sum(row["total"] for row in data["categories"]), Project.objects.count())
