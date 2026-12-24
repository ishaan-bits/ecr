from django.conf import settings
from django.db import models

from apps.accounts.roles import ROLE_CHOICES
from apps.core.models import TimeStampedModel

UNIT_TYPES = [
    ("zone", "Zone"),
    ("headquarters", "Headquarters"),
    ("division", "Division"),
    ("construction", "Construction Organisation"),
    ("project_unit", "Project Unit"),
    ("section", "Section"),
    ("site", "Site"),
]


class OrganisationUnit(TimeStampedModel):
    name = models.CharField(max_length=200)
    code = models.CharField(max_length=32, unique=True)
    unit_type = models.CharField(max_length=32, choices=UNIT_TYPES, default="section")
    parent = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="children",
    )
    description = models.TextField(blank=True, default="")
    order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["order", "name"]
        verbose_name = "Organisation unit"

    def __str__(self):
        return f"{self.name} ({self.code})"


class Designation(TimeStampedModel):
    name = models.CharField(max_length=150)
    abbreviation = models.CharField(max_length=32, blank=True, default="")
    level = models.CharField(
        max_length=32,
        choices=[
            ("zonal", "Zonal"),
            ("divisional", "Divisional"),
            ("field", "Field / Project"),
            ("other", "Other"),
        ],
        default="other",
    )
    description = models.TextField(blank=True, default="")
    order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["order", "name"]

    def __str__(self):
        return self.abbreviation or self.name


class EmployeeProfile(TimeStampedModel):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="employee_profile",
        null=True,
        blank=True,
    )
    display_name = models.CharField(max_length=150)
    employee_code = models.CharField(max_length=50, blank=True, default="")
    email = models.EmailField(blank=True, default="", help_text="Official e-mail, optional.")
    phone = models.CharField(max_length=30, blank=True, default="")
    role = models.CharField(
        max_length=32,
        choices=ROLE_CHOICES,
        default="viewer",
        help_text="Primary role code; kept in sync with the primary role assignment.",
    )
    designation = models.ForeignKey(
        Designation,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="employees",
    )
    unit = models.ForeignKey(
        OrganisationUnit,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="employees",
        help_text="Primary organisational unit (headquarters or division).",
    )
    section = models.ForeignKey(
        OrganisationUnit,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="section_employees",
        help_text="Section, when assigned.",
    )
    admin_manager = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="admin_reports",
    )
    functional_manager = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="functional_reports",
    )
    must_change_password = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["display_name"]
        constraints = [
            models.UniqueConstraint(
                fields=["employee_code"],
                condition=~models.Q(employee_code=""),
                name="unique_employee_code_when_present",
            ),
        ]
        indexes = [models.Index(fields=["employee_code"])]

    def __str__(self):
        return self.display_name
