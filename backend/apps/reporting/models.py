from django.conf import settings
from django.db import models

from apps.core.models import DemoTaggedModel, TimeStampedModel

# User-facing workflow: Draft -> Pending review -> Verified / Returned.
# Internal values are unchanged for compatibility with existing rows;
# "approved" is a historical alias that presents as Verified.
REPORT_STATUSES = [
    ("draft", "Draft"),
    ("submitted", "Pending review"),
    ("reviewed", "Verified"),
    ("approved", "Verified"),
    ("returned", "Returned for correction"),
]

EDITABLE_REPORT_STATUSES = ("draft", "returned")

# Statuses that represent filed/finalised reports for reconciliation purposes
# (an Excel import must not silently overwrite a filed report).
# Official progress calculations use core.progress.VERIFIED_STATUSES only.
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
    # Date-level manpower snapshot (Excel import and future manual capture).
    # Stored once per report, never duplicated across activity entries.
    # Entries: [{"category": str, "label": str, "value": int|null}, ...]
    manpower_categories = models.JSONField(default=list, blank=True)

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


IMPORT_BATCH_STATUSES = [
    ("uploaded", "Uploaded"),
    ("awaiting_review", "Awaiting Review"),
    ("validation_failed", "Validation Failed"),
    ("imported", "Imported"),
    ("cancelled", "Cancelled"),
    ("expired", "Expired"),
]


class ExcelImportBatch(TimeStampedModel):
    """One uploaded Excel workbook and its extracted preview state.

    The preview payload is transient, bounded, server-held state for the
    review/confirm round trip. The original workbook is never retained:
    only its SHA-256 fingerprint and the normalised extract are stored.
    """

    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="excel_import_batches",
    )
    project = models.ForeignKey(
        "projects.Project",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="excel_import_batches",
    )
    original_filename = models.CharField(max_length=255)
    worksheet_name = models.CharField(max_length=120, blank=True, default="")
    fingerprint = models.CharField(max_length=64, db_index=True)
    template_code = models.CharField(max_length=40, default="")
    template_version = models.CharField(max_length=20, default="")
    reporting_start = models.DateField(null=True, blank=True)
    reporting_end = models.DateField(null=True, blank=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=24, choices=IMPORT_BATCH_STATUSES, default="uploaded")
    total_detected_rows = models.PositiveIntegerField(default=0)
    imported_rows = models.PositiveIntegerField(default=0)
    skipped_rows = models.PositiveIntegerField(default=0)
    warning_count = models.PositiveIntegerField(default=0)
    error_count = models.PositiveIntegerField(default=0)
    # Normalised extract + corrections + resolutions (JSON, bounded).
    payload = models.JSONField(default=dict, blank=True)
    # Report ids created or updated by a confirmed import.
    linked_report_ids = models.JSONField(default=list, blank=True)

    class Meta:
        ordering = ["-uploaded_at"]
        indexes = [models.Index(fields=["uploaded_by", "status"])]

    def __str__(self):
        return f"Excel import #{self.pk} {self.original_filename} ({self.status})"


class ExcelActivityMapping(TimeStampedModel):
    """Confirmed workbook-activity -> project-activity mapping.

    Scoped to a project so future uploads of the same template reuse the
    employee's earlier confirmation instead of asking again.
    """

    project = models.ForeignKey(
        "projects.Project", on_delete=models.CASCADE, related_name="excel_activity_mappings"
    )
    activity = models.ForeignKey(
        "projects.ProjectActivity", on_delete=models.CASCADE, related_name="excel_mappings"
    )
    # Normalised source description (lowercased, whitespace collapsed).
    source_key = models.CharField(max_length=255)
    source_label = models.CharField(max_length=255, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="excel_activity_mappings",
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["project", "source_key"],
                name="unique_excel_mapping_project_source",
            )
        ]

    def __str__(self):
        return f"{self.project_id}: {self.source_key} -> {self.activity_id}"
