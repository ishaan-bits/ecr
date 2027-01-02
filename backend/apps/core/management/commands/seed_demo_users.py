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
    SCOPE_ASSIGNED_RECORDS,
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
# unit code, scope type, project code(s) (comma-separated for SSEs),
# responsibility
#
# Three-tier demonstration set: 1 CSTE + 5 Deputy CSTE + 10 SSE = 16.
# SSEs carry scope "assigned_records" with one or more project links; at
# least one Sonpur SSE holds the ABS demonstration project.
DEMO_ACCOUNTS = [
    # --- Headquarters -----------------------------------------------------
    (
        "demo.cste",
        "CSTE (Demo)",
        "CSTE",
        "cste",
        "ECR-HQ",
        SCOPE_ZONE,
        None,
        "",
    ),
    # --- Deputy CSTE, one per division -----------------------------------
    (
        "demo.dycste.dnr",
        "Dy. CSTE - Danapur (Demo)",
        "Dy. CSTE",
        "deputy_cste",
        "DNR",
        SCOPE_DIVISION,
        None,
        "",
    ),
    (
        "demo.dycste.dhn",
        "Dy. CSTE - Dhanbad (Demo)",
        "Dy. CSTE",
        "deputy_cste",
        "DHN",
        SCOPE_DIVISION,
        None,
        "",
    ),
    (
        "demo.dycste.see",
        "Dy. CSTE - Sonpur (Demo)",
        "Dy. CSTE",
        "deputy_cste",
        "SEE",
        SCOPE_DIVISION,
        None,
        "",
    ),
    (
        "demo.dycste.spj",
        "Dy. CSTE - Samastipur (Demo)",
        "Dy. CSTE",
        "deputy_cste",
        "SPJ",
        SCOPE_DIVISION,
        None,
        "",
    ),
    (
        "demo.dycste.ddu",
        "Dy. CSTE - DDU (Demo)",
        "Dy. CSTE",
        "deputy_cste",
        "DDU",
        SCOPE_DIVISION,
        None,
        "",
    ),
    # --- SSEs, two per division ------------------------------------------
    (
        "demo.sse.dnr.01",
        "SSE - Danapur 01 (Demo)",
        "SSE",
        "sse",
        "DNR",
        SCOPE_ASSIGNED_RECORDS,
        "ECR-DNR-ABS-014,ECR-DNR-EI-007",
        "",
    ),
    (
        "demo.sse.dnr.02",
        "SSE - Danapur 02 (Demo)",
        "SSE",
        "sse",
        "DNR",
        SCOPE_ASSIGNED_RECORDS,
        "ECR-DNR-TEL-010,ECR-DNR-ABS-014",
        "",
    ),
    (
        "demo.sse.dhn.01",
        "SSE - Dhanbad 01 (Demo)",
        "SSE",
        "sse",
        "DHN",
        SCOPE_ASSIGNED_RECORDS,
        "ECR-DHN-OFC-003,ECR-DHN-MAINT-015",
        "",
    ),
    (
        "demo.sse.dhn.02",
        "SSE - Dhanbad 02 (Demo)",
        "SSE",
        "sse",
        "DHN",
        SCOPE_ASSIGNED_RECORDS,
        "ECR-DHN-KVC-002",
        "",
    ),
    (
        "demo.sse.see.01",
        "SSE - Sonpur 01 (Demo)",
        "SSE",
        "sse",
        "SEE",
        SCOPE_ASSIGNED_RECORDS,
        "ECR-SEE-ABS-001,ECR-SEE-SUP-013",
        "",
    ),
    (
        "demo.sse.see.02",
        "SSE - Sonpur 02 (Demo)",
        "SSE",
        "sse",
        "SEE",
        SCOPE_ASSIGNED_RECORDS,
        "ECR-SEE-TEL-009,ECR-SEE-ABS-001",
        "",
    ),
    (
        "demo.sse.spj.01",
        "SSE - Samastipur 01 (Demo)",
        "SSE",
        "sse",
        "SPJ",
        SCOPE_ASSIGNED_RECORDS,
        "ECR-SPJ-SUP-005,ECR-SPJ-ABS-011",
        "",
    ),
    (
        "demo.sse.spj.02",
        "SSE - Samastipur 02 (Demo)",
        "SSE",
        "sse",
        "SPJ",
        SCOPE_ASSIGNED_RECORDS,
        "ECR-SPJ-MAINT-008",
        "",
    ),
    (
        "demo.sse.ddu.01",
        "SSE - DDU 01 (Demo)",
        "SSE",
        "sse",
        "DDU",
        SCOPE_ASSIGNED_RECORDS,
        "ECR-DDU-ABS-006,ECR-DDU-EI-012",
        "",
    ),
    (
        "demo.sse.ddu.02",
        "SSE - DDU 02 (Demo)",
        "SSE",
        "sse",
        "DDU",
        SCOPE_ASSIGNED_RECORDS,
        "ECR-DDU-TEL-017,ECR-DDU-ABS-006",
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

        required_units = {"ECR-HQ", "SEE", "DNR", "DHN", "SPJ", "DDU"}
        units = {
            unit.code: unit
            for unit in OrganisationUnit.objects.filter(code__in=required_units)
        }
        if set(units) != required_units:
            raise CommandError(
                "Organisation units missing ("
                + ", ".join(sorted(required_units - set(units)))
                + "). Run `python manage.py seed_demo` first."
            )

        required_projects = {
            code.strip()
            for row in DEMO_ACCOUNTS
            if row[6]
            for code in row[6].split(",")
        }
        projects = {
            project.project_code: project
            for project in Project.objects.filter(project_code__in=required_projects)
        }
        if set(projects) != required_projects:
            raise CommandError(
                "Demonstration projects missing ("
                + ", ".join(sorted(required_projects - set(projects)))
                + "). Run `python manage.py seed_demo` first."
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

        project_codes = (
            [c.strip() for c in project_code.split(",") if c.strip()]
            if project_code
            else []
        )
        single_project = projects.get(project_codes[0]) if scope_type == SCOPE_PROJECT and project_codes else None
        assignment, _ = UserRoleAssignment.objects.get_or_create(
            profile=profile,
            role=roles[role_code],
            scope_type=scope_type,
            unit=units[unit_code] if scope_type != SCOPE_ZONE else None,
            project=single_project,
            defaults={"is_primary": True, "is_active": True},
        )
        if not assignment.is_primary or not assignment.is_active:
            assignment.is_primary = True
            assignment.is_active = True
            assignment.save(update_fields=["is_primary", "is_active"])

        for code in project_codes:
            if code not in projects:
                raise CommandError(
                    f"Project {code!r} missing for {username}. "
                    "Run `python manage.py seed_demo` first."
                )
            ProjectAssignment.objects.get_or_create(
                profile=profile,
                project=projects[code],
                defaults={
                    "responsibility": responsibility or role_code,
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
