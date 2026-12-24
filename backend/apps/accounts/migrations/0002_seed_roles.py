"""Seed the default application roles and their provisional permissions.

The role catalogue is editable application configuration; this migration
only installs the initial demonstration defaults. Re-running is a no-op
for rows that already exist.
"""
from django.db import migrations

from apps.accounts.permissions import DEFAULT_ROLES


def seed_roles(apps, schema_editor):
    ApplicationRole = apps.get_model("accounts", "ApplicationRole")
    RolePermission = apps.get_model("accounts", "RolePermission")

    for order, (code, (name, description, codes)) in enumerate(DEFAULT_ROLES.items()):
        role, created = ApplicationRole.objects.get_or_create(
            code=code,
            defaults={
                "name": name,
                "description": description,
                "is_active": True,
                "display_order": order,
            },
        )
        if not created:
            # Keep name/description in sync only when untouched by admins.
            ApplicationRole.objects.filter(pk=role.pk, name=role.name).update(
                name=name, description=description
            )
        for code_value in codes:
            RolePermission.objects.get_or_create(role=role, code=code_value)


def unseed_roles(apps, schema_editor):
    # Roles may hold live assignments; only remove roles without any.
    ApplicationRole = apps.get_model("accounts", "ApplicationRole")
    ApplicationRole.objects.filter(assignments__isnull=True).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(seed_roles, unseed_roles),
    ]
