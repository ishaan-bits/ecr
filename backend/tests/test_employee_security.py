import secrets
from datetime import timedelta

from rest_framework.test import APIClient

from apps.accounts import access
from apps.accounts.models import UserRoleAssignment
from apps.organisation.models import Designation, EmployeeProfile, OrganisationUnit
from apps.projects.models import Project, AuditEntry
from .test_authorization import AuthorizationTestBase


class EmployeeSecurityTests(AuthorizationTestBase):
    def setUp(self):
        super().setUp()
        self.login_as(self.user_admin)
        self.password = secrets.token_urlsafe(20)
        self.assignment = dict(role='field_engineer', scope_type='project', unit=self.see.pk, project=self.project_a.pk)
        self.payload = dict(username='onboard', display_name='Test employee', employee_code='T-900',
                            designation=Designation.objects.create(name='Engineer').pk, unit=self.see.pk,
                            password=self.password, assignment=self.assignment)

    def create(self):
        result = self.client.post('/api/v1/users/', self.payload, format='json')
        self.assertEqual(result.status_code, 201, result.data)
        self.assertNotIn(self.password, result.content.decode())
        return EmployeeProfile.objects.get(pk=result.data['id'])

    def test_onboarding_requires_change_then_session_survives(self):
        employee = self.create()
        self.assertTrue(employee.user.check_password(self.password))
        browser = APIClient(enforce_csrf_checks=True)
        login = dict(username='T-900', password=self.password)
        self.assertEqual(browser.post('/api/v1/auth/login/', login).status_code, 403)
        token = browser.get('/api/v1/auth/csrf/').data['csrfToken']
        result = browser.post('/api/v1/auth/login/', login, HTTP_X_CSRFTOKEN=token)
        self.assertTrue(result.data['must_change_password'])
        self.assertTrue(browser.cookies['sessionid']['httponly'])
        self.assertEqual(browser.get('/api/v1/projects/').status_code, 403)
        new = secrets.token_urlsafe(20)
        body = dict(current_password=self.password, new_password=new, confirm_password=new)
        token = browser.cookies['csrftoken'].value
        self.assertEqual(browser.post('/api/v1/auth/change-password/', body, HTTP_X_CSRFTOKEN=token).status_code, 200)
        response = browser.get('/api/v1/projects/')
        self.assertEqual([r['id'] for r in response.data], [self.project_a.pk])
        self.assertIn('no-store', response['Cache-Control'])
        self.assertEqual(browser.post('/api/v1/auth/logout/').status_code, 403)
        self.assertEqual(browser.post('/api/v1/auth/logout/', HTTP_X_CSRFTOKEN=token).status_code, 200)
        self.assertEqual(browser.get('/api/v1/projects/').status_code, 401)

    def test_transfer_closes_grants_and_invalidates_session(self):
        employee = self.create()
        browser = APIClient()
        browser.force_login(employee.user)
        grant = dict(self.assignment, project=self.project_b.pk, unit=self.dhn.pk)
        url = f'/api/v1/users/{employee.pk}/'
        self.assertEqual(self.client.patch(url, {'unit': self.dhn.pk}, format='json').status_code, 400)
        response = self.client.patch(url, {'unit': self.dhn.pk, 'assignment': grant}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(len(response.data['assignments']), 2)
        self.assertEqual(access.visible_project_ids(employee, 'projects.view'), {self.project_b.id})
        self.assertFalse(browser.get('/api/v1/auth/me/').data['authenticated'])

    def test_reactivation_does_not_revive_old_session(self):
        browser = APIClient()
        browser.force_login(self.user_je)
        url = f'/api/v1/users/{self.profile_je.pk}/'
        for action in ('deactivate', 'activate'):
            self.assertEqual(self.client.post(url + action + '/').status_code, 200)
        self.assertEqual(browser.get('/api/v1/projects/').status_code, 401)

    def test_reset_does_not_disclose_password(self):
        result = self.client.post(f'/api/v1/users/{self.profile_je.pk}/reset-password/', {'password': self.password})
        self.assertEqual(result.status_code, 200)
        self.assertTrue(result.data['must_change_password'])
        self.assertNotIn(self.password, result.content.decode())
        self.assertFalse(AuditEntry.objects.filter(summary__contains=self.password).exists())

    def test_self_escalation_and_last_admin_guard(self):
        url = f'/api/v1/users/{self.profile_admin.pk}/'
        self.assertEqual(self.client.patch(url, {'unit': self.see.pk}).status_code, 403)
        for action in ('assignments', 'deactivate', 'reset-password', 'revoke'):
            self.assertEqual(self.client.post(url + action + '/', self.assignment).status_code, 403)

    def test_reject_mismatched_assignment_atomically(self):
        self.assignment['project'] = self.project_b.pk
        self.assertEqual(self.client.post('/api/v1/users/', self.payload, format='json').status_code, 400)
        self.assertFalse(EmployeeProfile.objects.filter(employee_code='T-900').exists())

    def test_expired_and_inactive_grants_do_not_restore_legacy_authority(self):
        self.login_as(self.user_head)
        for state in ({'end_date': self.today - timedelta(days=1)}, {'end_date': None, 'is_active': False}):
            self.profile_head.role_assignments.update(**state)
            me = self.client.get('/api/v1/auth/me/').data
            self.assertEqual(me['permissions'], [])
            self.assertEqual(me['default_destination'], '/unauthorized')
            self.assertEqual(self.client.get('/api/v1/projects/').status_code, 403)

    def test_no_zone_scope_borrowing_and_no_foreign_switch(self):
        edit = UserRoleAssignment.objects.create(profile=self.profile_hq, role=self.roles['divisional_head'],
                                                  scope_type='project', project=self.project_a)
        self.login_as(self.user_hq)
        self.assertEqual(len(self.client.get('/api/v1/projects/').data), 2)
        switch = '/api/v1/auth/switch-assignment/'
        self.assertEqual(self.client.post(switch, {'assignment_id': self.profile_admin.role_assignments.first().pk}, format='json').status_code, 404)
        self.assertEqual(self.client.post(switch, {'assignment_id': edit.pk}, format='json').status_code, 200)
        for project, expected in ((self.project_a, 200), (self.project_b, 404)):
            result = self.client.patch(f'/api/v1/projects/{project.pk}/', {'remarks': 'checked'})
            self.assertEqual(result.status_code, expected)

    def test_unrelated_project_and_employee_filters(self):
        Project.objects.create(project_code='HIDDEN', project_name='Hidden', division=self.see)
        self.login_as(self.user_je)
        self.assertEqual(self.client.get('/api/v1/projects/?search=HIDDEN').data, [])
        self.assertEqual(self.client.get(f'/api/v1/divisions/{self.see.pk}/').data['total_projects'], 1)
        for endpoint in ('organisation/employees', 'monitoring/history', 'monitoring/manpower', 'users/choices', 'roles'):
            self.assertEqual(self.client.get(f'/api/v1/{endpoint}/').status_code, 403)

    def test_readonly_cannot_delete_activity(self):
        self.login_as(self.user_viewer)
        self.assertEqual(self.client.delete(f'/api/v1/activities/{self.activity_a.pk}/').status_code, 405)

    def test_forged_status_author_and_duplicate_draft(self):
        self.login_as(self.user_je)
        body = dict(project=self.project_a.pk, reporting_date=str(self.today), submitted_by=self.user_admin.pk,
                    entries=[dict(activity_id=self.activity_a.pk, quantity=2)])
        url = '/api/v1/reports/daily/'
        self.assertEqual(self.client.post(url, dict(body, status='approved'), format='json').status_code, 400)
        report = self.client.post(url, body, format='json').data['report']
        self.assertEqual(report['submitted_by'], self.user_je.username)
        detail = f"{url}{report['id']}/"
        self.assertEqual(self.client.patch(detail, dict(body, status='approved'), format='json').status_code, 400)
        self.assertEqual(self.client.patch(detail, body, format='json').status_code, 200)
        self.login_as(self.user_sse)
        self.assertEqual(self.client.post(url, body, format='json').status_code, 400)
        self.assertEqual(self.client.patch(detail, body, format='json').status_code, 403)

    def test_return_requires_remark_and_resubmission_preserves_actor(self):
        report = self.create_report(self.project_a, self.user_je, status='submitted')
        url = f'/api/v1/reports/daily/{report.pk}/'
        self.login_as(self.user_sse)
        self.assertEqual(self.client.post(url + 'return/').status_code, 400)
        response = self.client.post(url + 'return/', {'remark': 'Check quantities'})
        self.assertEqual(response.data['report']['reviewer_remark'], 'Check quantities')
        self.login_as(self.user_je)
        self.assertEqual(self.client.post(url + 'submit/').data['report']['submitted_by'], self.user_je.username)

    def test_admin_filters_and_history(self):
        employee = self.create()
        grant = employee.role_assignments.get()
        filtered = self.client.get('/api/v1/users/?search=T-900&role=field_engineer&status=active')
        self.assertEqual(filtered.data['count'], 1)
        self.assertEqual(self.client.get('/api/v1/roles/').status_code, 200)
        self.assertEqual(self.client.get('/api/v1/users/choices/').status_code, 200)
        self.assertEqual(self.client.post(f'/api/v1/users/{employee.pk}/revoke/', {'assignment_id': grant.pk}).status_code, 200)
        self.assertFalse(access.active_assignments(employee).exists())
        self.assertTrue(employee.role_assignments.exists())

    def test_hq_five_divisions_and_separate_headquarters(self):
        for code in ('DNR', 'SPJ', 'DDU'):
            division = OrganisationUnit.objects.create(name=code, code=code, unit_type='division')
            Project.objects.create(project_code=code, project_name=code, division=division)
        self.profile_hq.role_assignments.update(role=self.roles['hq_executive'])
        self.login_as(self.user_hq)
        data = self.client.get('/api/v1/dashboard/headquarters/').data
        self.assertEqual(data['metrics']['total_projects'], 5)
        self.assertEqual(len(data['divisions']), 5)
        divisions = self.client.get('/api/v1/divisions/').data
        self.assertEqual(divisions['division_count'], 5)
        self.assertEqual(len([d for d in divisions['divisions'] if d['unit_type'] == 'headquarters']), 1)
        self.assertEqual(self.client.get(f'/api/v1/divisions/{self.see.pk}/dashboard/').status_code, 200)

    def test_designation_cannot_promote_viewer(self):
        self.profile_viewer.designation = Designation.objects.create(name='Executive')
        self.profile_viewer.save()
        self.login_as(self.user_viewer)
        self.assertEqual(self.client.get('/api/v1/dashboard/headquarters/').status_code, 403)

    def test_self_approval_denied_even_when_granted(self):
        report = self.create_report(self.project_a, self.user_head, status='reviewed')
        self.login_as(self.user_head)
        self.assertEqual(self.client.post(f'/api/v1/reports/daily/{report.pk}/approve/').status_code, 403)

    def test_inactive_role_cannot_authenticate_operational_requests(self):
        self.roles['field_engineer'].is_active = False
        self.roles['field_engineer'].save()
        self.login_as(self.user_je)
        self.assertEqual(self.client.get('/api/v1/projects/').status_code, 403)

    def test_other_project_cannot_receive_activity_by_patch(self):
        self.login_as(self.user_head)
        result = self.client.patch(f'/api/v1/activities/{self.activity_a.pk}/', {'project': self.project_b.pk})
        self.assertEqual(result.status_code, 403)
        self.activity_a.refresh_from_db()
        self.assertEqual(self.activity_a.project_id, self.project_a.pk)
