"""Account, role and assignment models for access control.

Three independent dimensions drive authorization:

1. Designation   - the employee's organisational position (organisation app).
2. Application role - what the employee may do in the software
                      (``ApplicationRole`` + ``RolePermission``).
3. Jurisdiction / data scope - which records the assignment covers
                      (``UserRoleAssignment.scope_type`` + scope references).

Permissions are always evaluated together with the scope of the *same*
assignment: permissions from one assignment never inherit the unrestricted
scope of another.
"""
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

from apps.core.models import TimeStampedModel

SCOPE_ZONE = "zone"
SCOPE_ORG_UNIT = "organisational_unit"
SCOPE_DIVISION = "division"
SCOPE_SECTION = "section"
SCOPE_PROJECT = "project"
SCOPE_ASSIGNED_RECORDS = "assigned_records"
SCOPE_OWN_RECORDS = "own_records"
SCOPE_NONE = "none"

SCOPE_CHOICES = [
    (SCOPE_ZONE, "Zone"),
    (SCOPE_ORG_UNIT, "Organisational Unit"),
    (SCOPE_DIVISION, "Division"),
    (SCOPE_SECTION, "Section"),
    (SCOPE_PROJECT, "Project"),
    (SCOPE_ASSIGNED_RECORDS, "Assigned Records"),
    (SCOPE_OWN_RECORDS, "Own Records"),
    (SCOPE_NONE, "No Data Access"),
]

# Scope types that require a matching organisational unit reference.
UNIT_SCOPES = (SCOPE_ORG_UNIT, SCOPE_DIVISION, SCOPE_SECTION)


class ApplicationRole(TimeStampedModel):
    """An application role (software authority), configurable in the database."""

    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "name"]
        verbose_name = "application role"

    def __str__(self):
        return self.name


class RolePermission(models.Model):
    """A single permission code granted to an application role."""

    role = models.ForeignKey(
        ApplicationRole, on_delete=models.CASCADE, related_name="role_permissions"
    )
    code = models.CharField(max_length=80, db_index=True)

    class Meta:
        ordering = ["code"]
        unique_together = [("role", "code")]
        verbose_name = "role permission"

    def __str__(self):
        return f"{self.role.code}: {self.code}"


class UserRoleAssignment(TimeStampedModel):
    """Binds an employee to an application role with a bounded data scope.

    Permission and scope always travel together on the same assignment.
    Expired or inactive assignments grant nothing.
    """

    profile = models.ForeignKey(
        "organisation.EmployeeProfile",
        on_delete=models.CASCADE,
        related_name="role_assignments",
    )
    role = models.ForeignKey(
        ApplicationRole, on_delete=models.PROTECT, related_name="assignments"
    )
    scope_type = models.CharField(
        max_length=32, choices=SCOPE_CHOICES, default=SCOPE_NONE
    )
    # Scope reference: organisational unit for zone-adjacent unit scopes
    # (division/section/general unit), project for project scope.
    unit = models.ForeignKey(
        "organisation.OrganisationUnit",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="+",
        help_text="Required for unit, division and section scopes.",
    )
    project = models.ForeignKey(
        "projects.Project",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="+",
        help_text="Required for project scope.",
    )
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    is_primary = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )

    class Meta:
        ordering = ["-is_primary", "id"]
        indexes = [
            models.Index(fields=["is_active", "profile"]),
            models.Index(fields=["scope_type", "unit"]),
        ]
        verbose_name = "user role assignment"

    def __str__(self):
        return f"{self.profile_id} -> {self.role.code} ({self.scope_type})"

    @property
    def is_current(self):
        """True when the assignment is active and inside its validity window."""
        if not self.is_active:
            return False
        today = timezone.localdate()
        if self.start_date and today < self.start_date:
            return False
        if self.end_date and today > self.end_date:
            return False
        return True

    def clean(self):
        errors = {}
        if self.scope_type == SCOPE_PROJECT and self.project_id is None:
            errors["project"] = "A project is required for project-scoped assignments."
        if self.scope_type in UNIT_SCOPES and self.unit_id is None:
            errors["unit"] = "An organisational unit is required for this scope type."
        if self.scope_type == SCOPE_DIVISION and self.unit_id is not None:
            if self.unit.unit_type != "division":
                errors["unit"] = "Division scope requires a division unit."
        if self.scope_type == SCOPE_SECTION and self.unit_id is not None:
            if self.unit.unit_type != "section":
                errors["unit"] = "Section scope requires a section unit."
        if (
            self.start_date
            and self.end_date
            and self.end_date < self.start_date
        ):
            errors["end_date"] = "End date cannot precede the start date."
        if errors:
            raise ValidationError(errors)


class ProjectAssignment(TimeStampedModel):
    """Explicit employee-to-project responsibility (additional to role scope)."""

    profile = models.ForeignKey(
        "organisation.EmployeeProfile",
        on_delete=models.CASCADE,
        related_name="project_assignments",
    )
    project = models.ForeignKey(
        "projects.Project", on_delete=models.CASCADE, related_name="employee_assignments"
    )
    responsibility = models.CharField(max_length=120, blank=True, default="")
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )

    class Meta:
        ordering = ["-is_active", "id"]
        unique_together = [("profile", "project")]
        indexes = [models.Index(fields=["is_active", "profile"])]
        verbose_name = "project assignment"

    def __str__(self):
        return f"{self.profile_id} -> project {self.project_id}"

    @property
    def is_current(self):
        if not self.is_active:
            return False
        today = timezone.localdate()
        if self.start_date and today < self.start_date:
            return False
        if self.end_date and today > self.end_date:
            return False
        return True

    def clean(self):
        errors = {}
        if self.start_date and self.end_date and self.end_date < self.start_date:
            errors["end_date"] = "End date cannot precede the start date."
        if errors:
            raise ValidationError(errors)
