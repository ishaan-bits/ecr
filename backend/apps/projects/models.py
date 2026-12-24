from django.conf import settings
from django.db import models

from apps.core.models import DemoTaggedModel, TimeStampedModel

PROJECT_CATEGORIES = [
    ("ABS", "Automatic Block Signalling (ABS)"),
    ("EI", "Electronic Interlocking (EI)"),
    ("KAVACH", "Kavach"),
    ("OFC", "Optical Fibre Cable (OFC)"),
    ("TELECOM", "Telecom Infrastructure"),
    ("SIGNAL_UP", "Signalling Upgradation"),
    ("MAINT", "Maintenance Works"),
    ("OTHER", "Other"),
]

PROJECT_STATUSES = [
    ("planned", "Planned"),
    ("in_progress", "In Progress"),
    ("on_hold", "On Hold"),
    ("completed", "Completed"),
    ("cancelled", "Cancelled"),
]

PROJECT_PRIORITIES = [
    ("low", "Low"),
    ("medium", "Medium"),
    ("high", "High"),
    ("critical", "Critical"),
]

ACTIVITY_STATUSES = [
    ("not_started", "Not Started"),
    ("in_progress", "In Progress"),
    ("completed", "Completed"),
    ("on_hold", "On Hold"),
    ("cancelled", "Cancelled"),
]


class UnitOfMeasure(TimeStampedModel):
    code = models.CharField(max_length=16, unique=True)
    name = models.CharField(max_length=80)
    symbol = models.CharField(max_length=16, blank=True, default="")
    is_active = models.BooleanField(default=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "code"]

    def __str__(self):
        return self.symbol or self.code


class Project(DemoTaggedModel, TimeStampedModel):
    project_code = models.CharField(max_length=40, unique=True)
    project_name = models.CharField(max_length=255)
    category = models.CharField(max_length=32, choices=PROJECT_CATEGORIES, default="OTHER")
    description = models.TextField(blank=True, default="")
    division = models.ForeignKey(
        "organisation.OrganisationUnit",
        on_delete=models.PROTECT,
        related_name="projects",
        help_text="Zonal headquarters projects use the headquarters unit.",
    )
    responsible_unit = models.ForeignKey(
        "organisation.OrganisationUnit",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="responsible_projects",
    )
    section_name = models.CharField(max_length=200, blank=True, default="")
    contractor = models.ForeignKey(
        "contractors.Contractor",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="projects",
    )
    railway_site_supervisor = models.CharField(max_length=150, blank=True, default="")
    agency_site_supervisor = models.CharField(max_length=150, blank=True, default="")
    responsible_officer = models.ForeignKey(
        "organisation.EmployeeProfile",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="officed_projects",
    )
    start_date = models.DateField(null=True, blank=True)
    target_date = models.DateField(null=True, blank=True)
    actual_completion_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=PROJECT_STATUSES, default="planned")
    priority = models.CharField(max_length=20, choices=PROJECT_PRIORITIES, default="medium")
    remarks = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["project_code"]

    def __str__(self):
        return f"{self.project_code} - {self.project_name}"

    @property
    def is_overdue(self):
        from apps.core.progress import project_is_overdue

        return project_is_overdue(self)


class ProjectActivity(DemoTaggedModel, TimeStampedModel):
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="activities")
    activity_code = models.CharField(max_length=40)
    activity_name = models.CharField(max_length=255)
    activity_category = models.CharField(max_length=80, blank=True, default="")
    description = models.TextField(blank=True, default="")
    unit = models.ForeignKey(
        UnitOfMeasure,
        on_delete=models.PROTECT,
        related_name="activities",
    )
    total_quantity = models.DecimalField(max_digits=14, decimal_places=3, default=0)
    opening_completed = models.DecimalField(max_digits=14, decimal_places=3, default=0)
    opening_reference_date = models.DateField(
        null=True,
        blank=True,
        help_text="Work completed up to and including this date is treated as opening balance.",
    )
    target_date = models.DateField(null=True, blank=True)
    actual_completion_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=ACTIVITY_STATUSES, default="not_started")
    display_order = models.PositiveIntegerField(default=0)
    remarks = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["display_order", "activity_code"]
        unique_together = [("project", "activity_code")]
        verbose_name = "Project activity"

    def __str__(self):
        return f"{self.activity_code} - {self.activity_name}"

    @property
    def unit_symbol(self):
        return self.unit.symbol or self.unit.code


class AuditEntry(models.Model):
    """Lightweight activity history for projects, activities and reports."""

    TIMESTAMP_FIELD = "created_at"

    project = models.ForeignKey(
        Project, null=True, blank=True, on_delete=models.CASCADE, related_name="audit_entries"
    )
    entity_type = models.CharField(max_length=40)
    entity_id = models.CharField(max_length=40, blank=True, default="")
    action = models.CharField(max_length=40)
    summary = models.CharField(max_length=500)
    actor = models.CharField(max_length=150, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.entity_type} {self.action}: {self.summary}"
