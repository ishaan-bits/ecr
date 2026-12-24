"""Retire the old shared-login fixtures while keeping authorship and links."""
from django.db import migrations


def secure_access(apps, schema_editor):
    Profile = apps.get_model('organisation', 'EmployeeProfile')
    User = apps.get_model('auth', 'User')
    Role = apps.get_model('accounts', 'ApplicationRole')
    Grant = apps.get_model('accounts', 'RolePermission')
    legacy = ('admin.demo', 'hq.exec', 'hq.officer', 'div.danapur', 'div.dhanbad',
              'div.sonpur', 'div.samastipur', 'div.ddu', 'proj.officer', 'field.abs', 'viewer.demo')
    for username in legacy:
        User.objects.filter(username=username, employee_profile__employee_code='DEMO-' + username.upper(),
                            is_superuser=False).update(is_active=False, is_staff=False, password='!')
    admin = Profile.objects.filter(user__username='demo.admin', employee_code='DEMO-DEMO.ADMIN')
    User.objects.filter(employee_profile__in=admin, is_superuser=False).update(is_staff=False)
    designation = apps.get_model('organisation', 'Designation').objects.filter(abbreviation='ADMIN').first()
    if designation:
        admin.filter(designation=None).update(designation=designation)
    for role in Role.objects.filter(code__in=['hq_executive', 'hq_officer']):
        Grant.objects.get_or_create(role=role, code='dashboard.view_division')


class Migration(migrations.Migration):
    dependencies = [('accounts', '0003_alter_userroleassignment_scope_type')]
    operations = [migrations.RunPython(secure_access, migrations.RunPython.noop)]
