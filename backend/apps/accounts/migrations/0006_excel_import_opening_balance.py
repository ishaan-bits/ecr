"""Seed the Excel opening-balance permission into roles that import workbooks.

Additive data migration: only inserts RolePermission rows that are missing.
Re-running is a no-op.
"""
from django.db import migrations

from apps.accounts.permissions import DEFAULT_ROLES, EXCEL_IMPORT_INITIALIZE_OPENING


def seed_opening_permission(apps, schema_editor):
    ApplicationRole = apps.get_model("accounts", "ApplicationRole")
    RolePermission = apps.get_model("accounts", "RolePermission")

    for code, (_name, _description, codes) in DEFAULT_ROLES.items():
        if EXCEL_IMPORT_INITIALIZE_OPENING not in codes:
            continue
        role = ApplicationRole.objects.filter(code=code).first()
        if role is None:
            continue
        RolePermission.objects.get_or_create(role=role, code=EXCEL_IMPORT_INITIALIZE_OPENING)


def remove_opening_permission(apps, schema_editor):
    RolePermission = apps.get_model("accounts", "RolePermission")
    RolePermission.objects.filter(code=EXCEL_IMPORT_INITIALIZE_OPENING).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0005_excel_import_permissions"),
    ]

    operations = [
        migrations.RunPython(seed_opening_permission, remove_opening_permission),
    ]
