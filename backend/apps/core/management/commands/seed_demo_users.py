"""Create synthetic demonstration employee accounts with role assignments.

Run with:  python manage.py seed_demo_users
Supply a password:  python manage.py seed_demo_users --password <value>

Idempotent: existing users, profiles, assignments and project assignments are
never duplicated and existing passwords are never reset. Newly created
accounts receive either the explicitly supplied password (local environment
configuration) or a securely generated temporary password. Credentials for
accounts created in this run are written once to ``backend/.demo_credentials``
(development mode only, excluded from Git, chmod 600) and are never exposed
through the frontend or any API.

Requires the organisation seed (``seed_demo``) so that units and demonstration
projects exist.
"""
from __future__ import annotations

import os
import secrets
from datetime import date
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import (
    ApplicationRole,
    ProjectAssignment,
    SCOPE_DIVISION,
    SCOPE_PROJECT,
    SCOPE_ZONE,
    UserRoleAssignment,
)
from apps.organisation.models import Designation, EmployeeProfile, OrganisationUnit
from apps.projects.models import Project

CREDENTIALS_FILE = Path(settings.BASE_DIR) / ".demo_credentials"

ABS_PROJECT_CODE = "ECR-SEE-ABS-001"
DHN_PROJECT_CODE = "ECR-DHN-OFC-003"

# username, display name, designation abbreviation ("" = none), role code,
# unit code, scope type, project code (project scope only), responsibility
DEMO_ACCOUNTS = [
    (
        "demo.pcste",
        "PCSTE (Demo)",
        "PCSTE",
        "hq_executive",
        "ECR-HQ",
        SCOPE_ZONE,
        None,
        "",
    ),
    (
        "demo.hq",
        "Dy. CSTE (Demo)",
        "Dy. CSTE",
        "hq_officer",
        "ECR-HQ",
        SCOPE_ZONE,
        None,
        "",
    ),
    (
        "demo.srdste.see",
        "Sr. DSTE - Sonpur (Demo)",
        "Sr. DSTE",
        "divisional_head",
        "SEE",
        SCOPE_DIVISION,
        None,
        "",
    ),
    (
        "demo.srdste.dnr",
        "Sr. DSTE - Danapur (Demo)",
        "Sr. DSTE",
        "divisional_head",
        "DNR",
        SCOPE_DIVISION,
        None,
        "",
    ),
    (
        "demo.dste.see",
        "DSTE - Sonpur (Demo)",
        "DSTE",
        "divisional_officer",
        "SEE",
        SCOPE_DIVISION,
        None,
        "",
    ),
    (
        "demo.sse.see",
        "SSE - Sonpur ABS (Demo)",
        "SSE",
        "project_officer",
        "SEE",
        SCOPE_PROJECT,
        ABS_PROJECT_CODE,
        "Section Supervisor",
    ),
    (
        "demo.je.see",
        "JE - Sonpur ABS (Demo)",
        "JE",
        "field_engineer",
        "SEE",
        SCOPE_PROJECT,
        ABS_PROJECT_CODE,
        "Field Engineer",
    ),
    (
        "demo.je.dhn",
        "JE - Dhanbad OFC (Demo)",
        "JE",
        "field_engineer",
        "DHN",
        SCOPE_PROJECT,
        DHN_PROJECT_CODE,
        "Field Engineer",
    ),
    (
        "demo.viewer",
        "Demonstration Viewer (Demo)",
        "",
        "viewer",
        "SEE",
        SCOPE_DIVISION,
        None,
        "",
    ),
    (
        "demo.admin",
        "System Administrator (Demo)",
        "ADMIN",
        "system_admin",
        "ECR-HQ",
        SCOPE_ZONE,
        None,
        "",
    ),
]



class Command(BaseCommand):
    help = (
        "Create idempotent demonstration employee accounts with role and "
        "project assignments (development only)."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--password",
            dest="password",
            default=None,
            help=(
                "Explicitly supplied demonstration password for accounts "
                "created by this run (e.g. from local environment "
                "configuration). Existing passwords are never reset."
            ),
        )

    def handle(self, *args, **options):
        if not settings.DEBUG and not settings.DEMO_MODE:
            raise CommandError(
                'Demo sign-in accounts require DEBUG or DEMO_MODE=true.'
            )
        supplied_password = options["password"]
        User = get_user_model()

        roles = {role.code: role for role in ApplicationRole.objects.filter(is_active=True)}
        missing_roles = {row[3] for row in DEMO_ACCOUNTS} - set(roles)
        if missing_roles:
            raise CommandError(
                "Application roles missing: "
                + ", ".join(sorted(missing_roles))
                + ". Run `python manage.py migrate` first."
            )

        units = {
            unit.code: unit
            for unit in OrganisationUnit.objects.filter(
                code__in=["ECR-HQ", "SEE", "DNR", "DHN"]
            )
        }
        required_units = {"ECR-HQ", "SEE", "DNR", "DHN"}
        if set(units) != required_units:
            raise CommandError(
                "Organisation units missing ("
                + ", ".join(sorted(required_units - set(units)))
                + "). Run `python manage.py seed_demo` first."
            )

        projects = {
            project.project_code: project
            for project in Project.objects.filter(
                project_code__in=[ABS_PROJECT_CODE, DHN_PROJECT_CODE]
            )
        }
        if set(projects) != {ABS_PROJECT_CODE, DHN_PROJECT_CODE}:
            raise CommandError(
                "Demonstration projects missing. Run `python manage.py seed_demo` first."
            )

        created_credentials: list[tuple[str, str]] = []

        with transaction.atomic():
            for (
                username,
                display_name,
                designation_abbr,
                role_code,
                unit_code,
                scope_type,
                project_code,
                responsibility,
            ) in DEMO_ACCOUNTS:
                password = supplied_password or secrets.token_urlsafe(18)
                created = self._ensure_account(
                    User=User,
                    roles=roles,
                    units=units,
                    projects=projects,
                    username=username,
                    display_name=display_name,
                    designation_abbr=designation_abbr,
                    role_code=role_code,
                    unit_code=unit_code,
                    scope_type=scope_type,
                    project_code=project_code,
                    responsibility=responsibility,
                    password=password,
                )
                if created:
                    created_credentials.append((username, password))

            if created_credentials:
                self._write_credentials(created_credentials)

        if created_credentials:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(created_credentials)} demonstration account(s)."
                )
            )
            for username, _ in created_credentials:
                self.stdout.write(f"  - {username}")
        else:
            self.stdout.write("No new demonstration accounts created (already present).")

        self.stdout.write("Existing passwords were not modified.")
        if created_credentials:
            self.stdout.write(
                "Credentials for the new accounts were written to "
                "backend/.demo_credentials (development only)."
            )

    # ------------------------------------------------------------------ #
    # Account creation
    # ------------------------------------------------------------------ #
    def _ensure_account(
        self,
        *,
        User,
        roles,
        units,
        projects,
        username,
        display_name,
        designation_abbr,
        role_code,
        unit_code,
        scope_type,
        project_code,
        responsibility,
        password,
    ) -> bool:
        """Create one demo account (user, profile, assignment, project link).

        Returns True only when a new user account was created in this run.
        """
        user, user_created = User.objects.get_or_create(
            username=username,
            defaults={
                "is_active": True,
                "is_staff": False,
            },
        )
        if not user_created:
            return False  # Never restore revoked access or adopt an existing username.
        user.set_password(password)
        user.save(update_fields=["password"])

        designation = None
        if designation_abbr:
            designation = Designation.objects.filter(
                abbreviation=designation_abbr
            ).first()
            if designation is None:
                raise CommandError(
                    f"Designation {designation_abbr!r} missing. "
                    "Run `python manage.py seed_demo` first."
                )

        profile, _ = EmployeeProfile.objects.get_or_create(
            user=user,
            defaults={
                "display_name": display_name,
                "employee_code": f"DEMO-{username.upper()}",
                "role": role_code,
                "designation": designation,
                "unit": units[unit_code],
            },
        )
        if profile.role != role_code:
            profile.role = role_code
            profile.save(update_fields=["role"])

        project = projects.get(project_code) if project_code else None
        assignment, _ = UserRoleAssignment.objects.get_or_create(
            profile=profile,
            role=roles[role_code],
            scope_type=scope_type,
            unit=units[unit_code] if scope_type != SCOPE_ZONE else None,
            project=project,
            defaults={"is_primary": True, "is_active": True},
        )
        if not assignment.is_primary or not assignment.is_active:
            assignment.is_primary = True
            assignment.is_active = True
            assignment.save(update_fields=["is_primary", "is_active"])

        if project is not None:
            ProjectAssignment.objects.get_or_create(
                profile=profile,
                project=project,
                defaults={
                    "responsibility": responsibility,
                    "is_active": True,
                    "start_date": timezone.localdate(),
                },
            )

        return user_created

    # ------------------------------------------------------------------ #
    # Credentials file
    # ------------------------------------------------------------------ #
    def _write_credentials(self, credentials: list[tuple[str, str]]) -> None:
        if not settings.DEBUG:
            self.stdout.write(
                self.style.WARNING(
                    "DEBUG is off: credentials file was not written. Supply "
                    "the password via --password / environment configuration."
                )
            )
            return

        header = (
            f"# ECR S&T demonstration credentials\n"
            f"# Generated {date.today().isoformat()} by seed_demo_users.\n"
            f"# Development only - never commit, never expose via API or UI.\n"
        )
        lines = [header]
        for username, password in credentials:
            lines.append(f"{username}:{password}\n")
        fd = os.open(CREDENTIALS_FILE, os.O_WRONLY | os.O_CREAT | os.O_APPEND | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'a') as output:
            os.fchmod(output.fileno(), 0o600)
            output.writelines(lines)
        self.stdout.write(f"Credentials written to {CREDENTIALS_FILE} (mode 600).")
