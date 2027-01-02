"""Install the three-tier departmental roles and retire legacy roles.

Stakeholder-confirmed reporting arrangement: CSTE, Deputy CSTE and SSE.
This migration is additive and idempotent:

- creates the three active roles with their permission sets from
  DEFAULT_ROLES (fresh and existing installations);
- marks the nine legacy roles inactive so their historical assignments
  stop granting access without deleting any records;
- ensures the CSTE / Dy. CSTE / SSE designations exist.

Existing projects, reports, employees, assignments and audit rows are
untouched. Legacy rows remain queryable for history.
"""
from django.db import migrations

from apps.accounts.permissions import DEFAULT_ROLES, LEGACY_ROLE_CODES

DESIGNATIONS = [
    # (name, abbreviation, level, order)
    ("Chief Signal and Telecommunication Engineer", "CSTE", "zonal", 5),
    ("Deputy Chief Signal and Telecommunication Engineer", "Dy. CSTE", "zonal", 6),
    ("Senior Section Engineer", "SSE", "field", 10),
]


def install_three_tier_roles(apps, schema_editor):
    ApplicationRole = apps.get_model("accounts", "ApplicationRole")
    RolePermission = apps.get_model("accounts", "RolePermission")

    for order, (code, (name, description, codes)) in enumerate(DEFAULT_ROLES.items()):
        role, _created = ApplicationRole.objects.get_or_create(
            code=code,
            defaults={
                "name": name,
                "description": description,
                "is_active": True,
                "display_order": order,
            },
        )
        # Re-activate if a previous run had it disabled, keep admin edits to
        # the permission set otherwise intact by only adding missing codes.
        ApplicationRole.objects.filter(pk=role.pk).update(is_active=True, name=name)
        for value in codes:
            RolePermission.objects.get_or_create(role=role, code=value)

    # Retire legacy roles: assignments remain for history but stop granting
    # access because valid_roles() requires role__is_active=True.
    ApplicationRole.objects.filter(code__in=LEGACY_ROLE_CODES).update(is_active=False)

    Designation = apps.get_model("organisation", "Designation")
    for name, abbreviation, level, order in DESIGNATIONS:
        if not Designation.objects.filter(abbreviation=abbreviation).exists():
            Designation.objects.create(
                name=name,
                abbreviation=abbreviation,
                level=level,
                description=name,
                order=order,
            )


def uninstall_three_tier_roles(apps, schema_editor):
    # Reverse: reactivate legacy roles; leave the three-tier roles in place
    # because historical assignments may already reference them.
    ApplicationRole = apps.get_model("accounts", "ApplicationRole")
    ApplicationRole.objects.filter(code__in=LEGACY_ROLE_CODES).update(is_active=True)


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0006_excel_import_opening_balance"),
        ("organisation", "0002_employeeprofile_email_and_more"),
    ]

    operations = [
        migrations.RunPython(install_three_tier_roles, uninstall_three_tier_roles),
    ]
