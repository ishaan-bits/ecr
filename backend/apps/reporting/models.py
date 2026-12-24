from django.conf import settings
from django.db import models

from apps.core.models import DemoTaggedModel, TimeStampedModel

REPORT_STATUSES = [
    ("draft", "Draft"),
    ("submitted", "Submitted"),
    ("reviewed", "Verified"),
    ("approved", "Approved"),
    ("returned", "Returned for Correction"),
]

EDITABLE_REPORT_STATUSES = ("draft", "returned")

# Statuses that represent finalised progress for calculation purposes.
# (documented in docs/ASSUMPTIONS.md: submitted, verified and approved all
# contribute exactly once each; drafts and returns never do.)
FINALISED_REPORT_STATUSES = ("submitted", "reviewed", "approved")


class DailyProgressReport(DemoTaggedModel, TimeStampedModel):
    project = models.ForeignKey(
        "projects.Project", on_delete=models.CASCADE, related_name="daily_reports"
    )
    reporting_date = models.DateField()
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="submitted_daily_reports",
    )
    railway_site_supervisor = models.CharField(max_length=150, blank=True, default="")
    agency_site_supervisor = models.CharField(max_length=150, blank=True, default="")
    contractor = models.ForeignKey(
        "contractors.Contractor",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="daily_reports",
    )
    general_remarks = models.TextField(blank=True, default="")
    constraints = models.TextField(blank=True, default="")
    status = models.CharField(max_length=20, choices=REPORT_STATUSES, default="draft")
    submitted_at = models.DateTimeField(null=True, blank=True)
    reviewer_remark = models.CharField(max_length=400, blank=True, default='')

    class Meta:
        ordering = ["-reporting_date", "id"]
        indexes = [models.Index(fields=['status', 'reporting_date'])]
        constraints = [
            models.UniqueConstraint(
                fields=["project", "reporting_date"],
                name="unique_daily_report_per_project_date",
            )
        ]
        verbose_name = "Daily progress report"

    def __str__(self):
        return f"{self.project.project_code} DPR {self.reporting_date}"

    @property
    def is_editable(self):
        return self.status in EDITABLE_REPORT_STATUSES


class DailyProgressEntry(models.Model):
    report = models.ForeignKey(
        DailyProgressReport, on_delete=models.CASCADE, related_name="entries"
    )
    activity = models.ForeignKey(
        "projects.ProjectActivity", on_delete=models.CASCADE, related_name="daily_entries"
    )
    quantity_completed = models.DecimalField(
        max_digits=14,
        decimal_places=3,
        null=True,
        blank=True,
        help_text="Blank means 'not reported'; 0 means 'no progress today'.",
    )
    manpower = models.PositiveIntegerField(
        null=True, blank=True, help_text="Manpower deployed for this activity."
    )
    remarks = models.CharField(max_length=500, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["activity__display_order", "activity__activity_code"]
        constraints = [
            models.UniqueConstraint(fields=["report", "activity"], name="unique_entry_report_activity"),
        ]

    def __str__(self):
        return f"{self.report_id}/{self.activity_id}: {self.quantity_completed}"


class ReportTemplate(TimeStampedModel):
    """Configuration point for departmental report formats.

    Phase 1 uses a single daily/weekly physical-progress template. Additional
    departmental formats can be registered here without changing the core
    relational progress records.
    """

    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    version = models.CharField(max_length=20, default="1.0")
    reporting_frequency = models.CharField(
        max_length=20,
        choices=[("daily", "Daily"), ("weekly", "Weekly"), ("monthly", "Monthly")],
        default="daily",
    )
    applicable_categories = models.CharField(
        max_length=255,
        blank=True,
        default="",
        help_text="Comma separated project category codes; empty means all.",
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} v{self.version}"


class ReportField(TimeStampedModel):
    template = models.ForeignKey(ReportTemplate, on_delete=models.CASCADE, related_name="fields")
    field_key = models.CharField(max_length=60)
    label = models.CharField(max_length=200)
    data_type = models.CharField(
        max_length=20,
        choices=[("text", "Text"), ("number", "Number"), ("date", "Date"), ("choice", "Choice")],
        default="text",
    )
    required = models.BooleanField(default=False)
    unit = models.CharField(max_length=30, blank=True, default="")
    display_order = models.PositiveIntegerField(default=0)
    validation_rules = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["display_order", "field_key"]
        unique_together = [("template", "field_key")]

    def __str__(self):
        return f"{self.template.code}.{self.field_key}"
