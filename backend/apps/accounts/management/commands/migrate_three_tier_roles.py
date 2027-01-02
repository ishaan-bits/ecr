"""Install or report the three-tier (CSTE / Deputy CSTE / SSE) role setup.

Safe and idempotent: running it twice changes nothing the second time.

    python manage.py migrate_three_tier_roles            # dry-run report
    python manage.py migrate_three_tier_roles --apply    # install + retire legacy

The same installation runs automatically via migration
accounts.0007_three_tier_roles; this command exists for operator visibility,
drift repair and deployment verification.
"""
from django.core.management.base import BaseCommand

from apps.accounts.models import ApplicationRole, RolePermission, UserRoleAssignment
from apps.accounts.permissions import DEFAULT_ROLES, LEGACY_ROLE_CODES
from apps.organisation.models import Designation, EmployeeProfile
from apps.projects.models import AuditEntry, Project
from apps.reporting.models import DailyProgressReport

DESIGNATIONS = [
    ("Chief Signal and Telecommunication Engineer", "CSTE", "zonal", 5),
    ("Deputy Chief Signal and Telecommunication Engineer", "Dy. CSTE", "zonal", 6),
    ("Senior Section Engineer", "SSE", "field", 10),
]


class Command(BaseCommand):
    help = "Report or apply the three-tier role migration (idempotent)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--apply",
            action="store_true",
            help="Create the three roles, retire legacy roles, ensure designations.",
        )

    def handle(self, *args, **options):
        apply = options["apply"]
        style = self.style

        # --- Pre-flight inventory -------------------------------------------
        total_roles = ApplicationRole.objects.count()
        active_roles = list(
            ApplicationRole.objects.filter(is_active=True).values_list("code", flat=True)
        )
        legacy_active = list(
            ApplicationRole.objects.filter(
                code__in=LEGACY_ROLE_CODES, is_active=True
            ).values_list("code", flat=True)
        )
        assignments = UserRoleAssignment.objects.count()
        active_assignments = UserRoleAssignment.objects.filter(is_active=True).count()
        reports = DailyProgressReport.objects.count()
        projects = Project.objects.count()
        employees = EmployeeProfile.objects.count()
        audits = AuditEntry.objects.count()

        self.stdout.write(style.MIGRATE_HEADING("Pre-migration inventory"))
        self.stdout.write(f"  roles: {total_roles} (active: {len(active_roles)})")
        self.stdout.write(
            f"  assignments: {assignments} (active: {active_assignments})"
        )
        self.stdout.write(f"  employees: {employees} · projects: {projects}")
        self.stdout.write(f"  daily reports: {reports} · audit entries: {audits}")

        # --- Accounts that will keep working vs need reassignment -----------
        keep_working = []
        need_reassignment = []
        for profile in EmployeeProfile.objects.filter(
            role_assignments__is_active=True
        ).distinct():
            codes = set(
                profile.role_assignments.filter(is_active=True).values_list(
                    "role__code", flat=True
                )
            )
            if codes & set(DEFAULT_ROLES):
                keep_working.append(profile.employee_code or profile.display_name)
            else:
                need_reassignment.append(
                    (
                        profile.employee_code or profile.display_name,
                        ",".join(sorted(codes)),
                    )
                )

        self.stdout.write(style.MIGRATE_HEADING("Accounts"))
        self.stdout.write(
            f"  already on three-tier roles: {len(keep_working)} (kept as-is)"
        )
        self.stdout.write(
            f"  requiring explicit reassignment: {len(need_reassignment)}"
        )
        for name, codes in need_reassignment:
            self.stdout.write(f"    - {name}  [legacy: {codes}]")

        # --- Reporting relationships ---------------------------------------
        divisions_without_deputy = []
        from apps.organisation.models import OrganisationUnit

        for division in OrganisationUnit.objects.filter(
            unit_type="division", is_active=True
        ):
            has_deputy = UserRoleAssignment.objects.filter(
                is_active=True,
                role__code="deputy_cste",
                role__is_active=True,
                unit=division,
            ).exists()
            if not has_deputy:
                divisions_without_deputy.append(division.code)
        self.stdout.write(style.MIGRATE_HEADING("Reporting relationships"))
        if divisions_without_deputy:
            self.stdout.write(
                style.WARNING(
                    f"  divisions without an active Deputy CSTE: "
                    f"{', '.join(divisions_without_deputy)}"
                )
            )
        else:
            self.stdout.write("  every division has an active Deputy CSTE")

        if not apply:
            self.stdout.write(
                style.NOTICE(
                    "\nDry run only — no changes made. Re-run with --apply to "
                    "install the three-tier roles and retire legacy roles."
                )
            )
            return

        # --- Apply -----------------------------------------------------------
        self._install_roles()
        self._ensure_designations()

        self.stdout.write(style.MIGRATE_HEADING("Applied"))
        self.stdout.write(
            f"  active roles now: "
            f"{', '.join(ApplicationRole.objects.filter(is_active=True).values_list('code', flat=True))}"
        )
        self.stdout.write(
            "  legacy roles deactivated (assignments preserved for history)"
        )
        self.stdout.write(
            style.SUCCESS(
                f"  preserved: {projects} projects · {reports} reports · "
                f"{employees} employees · {audits} audit entries"
            )
        )
        if need_reassignment:
            self.stdout.write(
                style.WARNING(
                    "  employees still on legacy assignments need explicit "
                    "reassignment by a CSTE before they regain access."
                )
            )

    def _install_roles(self):
        for order, (code, (name, description, codes)) in enumerate(DEFAULT_ROLES.items()):
            role, _ = ApplicationRole.objects.get_or_create(
                code=code,
                defaults={
                    "name": name,
                    "description": description,
                    "is_active": True,
                    "display_order": order,
                },
            )
            ApplicationRole.objects.filter(pk=role.pk).update(
                is_active=True, name=name
            )
            for value in codes:
                RolePermission.objects.get_or_create(role=role, code=value)
        ApplicationRole.objects.filter(code__in=LEGACY_ROLE_CODES).update(
            is_active=False
        )

    def _ensure_designations(self):
        for name, abbreviation, level, order in DESIGNATIONS:
            if not Designation.objects.filter(abbreviation=abbreviation).exists():
                Designation.objects.create(
                    name=name,
                    abbreviation=abbreviation,
                    level=level,
                    description=name,
                    order=order,
                )
