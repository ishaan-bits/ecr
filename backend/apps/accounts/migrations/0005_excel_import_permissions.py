"""Seed the Excel import permission codes into existing roles.

Additive data migration: only inserts RolePermission rows that are missing.
Re-running is a no-op; roles customised by administrators keep their edits
for codes they already hold.
"""
from django.db import migrations

from apps.accounts.permissions import DEFAULT_ROLES, EXCEL_IMPORT_UPLOAD


def seed_excel_permissions(apps, schema_editor):
    ApplicationRole = apps.get_model("accounts", "ApplicationRole")
    RolePermission = apps.get_model("accounts", "RolePermission")

    for code, (_name, _description, codes) in DEFAULT_ROLES.items():
        if EXCEL_IMPORT_UPLOAD not in codes and not any(c.startswith("excel_import.") for c in codes):
            continue
        role = ApplicationRole.objects.filter(code=code).first()
        if role is None:
            continue
        for value in codes:
            if value.startswith("excel_import."):
                RolePermission.objects.get_or_create(role=role, code=value)


def remove_excel_permissions(apps, schema_editor):
    RolePermission = apps.get_model("accounts", "RolePermission")
    RolePermission.objects.filter(code__startswith="excel_import.").delete()


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0004_secure_demo_access"),
    ]

    operations = [
        migrations.RunPython(seed_excel_permissions, remove_excel_permissions),
    ]
