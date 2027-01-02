"""Employee management. Only zonal administrators may delegate portal access."""
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.sessions.models import Session
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.organisation.models import Designation, EmployeeProfile, OrganisationUnit
from apps.projects.audit import log_audit
from apps.projects.models import Project
from . import access, permissions as p
from .models import ApplicationRole, ProjectAssignment, UserRoleAssignment
from .serializers import ProfileSerializer
from .views import _assignment_payload

User = get_user_model()
ALLOWED_SCOPES = {
    # Active three-tier departmental roles.
    'cste': ['zone'],
    'deputy_cste': ['division'],
    'sse': ['assigned_records'],
    # Legacy entries retained only so historical assignments stay valid and
    # editable; these roles are deactivated by accounts.0007.
    'system_admin': ['zone'], 'hq_executive': ['zone'], 'hq_officer': ['zone', 'division', 'project'],
    'divisional_head': ['division', 'project'], 'divisional_officer': ['division', 'section', 'project'],
    'project_officer': ['project', 'section'], 'field_engineer': ['project', 'section'],
    'data_entry_operator': ['project', 'section', 'division'], 'viewer': ['division', 'project', 'zone'],
}
PROFILES = EmployeeProfile.objects.filter(user__isnull=False).select_related(
    'user', 'designation', 'unit', 'section', 'admin_manager', 'functional_manager'
).prefetch_related('role_assignments__role', 'role_assignments__project', 'role_assignments__unit')


def authorize(request, code=p.USERS_VIEW):
    """Zone-wide administration authority (CSTE; legacy zone admins)."""
    profile = access.profile_of(request.user)
    if not any(a.scope_type == 'zone'
               for a in access.assignments_granting(profile, code)):
        raise PermissionDenied('Administrator authority required.')


def writable(request, employee):
    if employee.user_id == request.user.id or employee.user.is_superuser or employee.user.is_staff:
        raise PermissionDenied('Self-management and Django staff changes are prohibited.')
    if employee.role_assignments.filter(role__code='system_admin').exists():
        authorize(request, p.PERMISSIONS_MANAGE)
        other_admins = access.valid_roles().filter(role__code='system_admin', scope_type='zone').exclude(profile=employee)
        if not other_admins.filter(end_date__isnull=True).exists():
            raise PermissionDenied('Keep at least one permanent system administrator.')


def revoke_sessions(employee):
    # SQLite demonstration: invalidate all devices, including before reactivation.
    for session in Session.objects.filter(expire_date__gt=timezone.now()).iterator():
        if session.get_decoded().get('_auth_user_id') == str(employee.user_id):
            session.delete()


def audit(request, employee, action, message):
    log_audit(request, entity_type='employee', entity_id=employee.pk, action=action,
              summary=f'{employee.employee_code} · {employee.unit} · {message}')


def employee_data(employee):
    data = ProfileSerializer(employee).data
    assignments = [_assignment_payload(a) for a in employee.role_assignments.all()]
    data.update(assignments=assignments, last_login=employee.user.last_login,
                is_active=employee.is_active and employee.user.is_active,
                protected=employee.user.is_superuser or employee.user.is_staff)
    return data


class AssignmentInput(serializers.Serializer):
    role = serializers.SlugRelatedField(slug_field='code', queryset=ApplicationRole.objects.filter(is_active=True))
    scope_type = serializers.CharField()
    unit = serializers.PrimaryKeyRelatedField(queryset=OrganisationUnit.objects.filter(is_active=True))
    project = serializers.PrimaryKeyRelatedField(queryset=Project.objects.all(), required=False, allow_null=True)
    projects = serializers.PrimaryKeyRelatedField(
        queryset=Project.objects.all(), many=True, required=False
    )
    start_date = serializers.DateField(default=timezone.localdate)
    end_date = serializers.DateField(required=False, allow_null=True)
    replace = serializers.BooleanField(default=False)

    def validate(self, attrs):
        scope, unit, project = attrs['scope_type'], attrs['unit'], attrs.get('project')
        projects = attrs.get('projects') or []
        if scope not in ALLOWED_SCOPES.get(attrs['role'].code, []):
            raise ValidationError('Scope is not permitted for this role.')
        if scope == 'zone' and unit.unit_type != 'headquarters':
            raise ValidationError('Zonal authority requires headquarters.')
        if attrs['role'].code == 'system_admin' and attrs.get('end_date'):
            raise ValidationError('System administration requires a permanent assignment.')
        if scope in ('section', 'division') and unit.unit_type != scope:
            raise ValidationError('Choose a matching unit for the selected scope.')
        if scope == 'assigned_records':
            if unit.unit_type != 'division':
                raise ValidationError('SSE assignments require a division.')
            for pj in projects:
                if pj.division_id != unit.pk:
                    raise ValidationError('Assigned projects must belong to the division.')
        if scope == 'project':
            if not project or project.division_id != unit.pk:
                raise ValidationError('Select a project in the assigned division.')
        elif project:
            raise ValidationError('Select project scope to assign a project.')
        if attrs.get('end_date') and attrs['end_date'] < max(attrs['start_date'], timezone.localdate()):
            raise ValidationError('Assignment end date is invalid.')
        return attrs


class EmployeeInput(serializers.ModelSerializer):
    employee_code = serializers.CharField(max_length=50)
    designation = serializers.PrimaryKeyRelatedField(queryset=Designation.objects.filter(is_active=True))
    unit = serializers.PrimaryKeyRelatedField(queryset=OrganisationUnit.objects.filter(
        unit_type__in=['headquarters', 'division'], is_active=True))

    class Meta:
        model = EmployeeProfile
        fields = ['employee_code', 'display_name', 'designation', 'unit', 'email', 'phone',
                  'section', 'admin_manager', 'functional_manager']

    def validate(self, attrs):
        code = attrs.get('employee_code')
        if code and (EmployeeProfile.objects.filter(employee_code__iexact=code).exclude(
                pk=getattr(self.instance, 'pk', None)).exists() or User.objects.filter(username__iexact=code).exclude(
                pk=getattr(self.instance, 'user_id', None)).exists()):
            raise ValidationError('Employee ID already in use.')
        unit = attrs.get('unit', getattr(self.instance, 'unit', None))
        section = attrs.get('section', getattr(self.instance, 'section', None))
        if section and (not section.is_active or section.unit_type != 'section' or section.parent != unit):
            raise ValidationError('Choose a section in the assigned division.')
        for key in ('admin_manager', 'functional_manager'):
            officer = attrs.get(key)
            if officer and (not officer.is_active or officer == self.instance):
                raise ValidationError('Choose a different, active reporting officer.')
        return attrs


class CreateInput(EmployeeInput):
    username = serializers.CharField(max_length=150, validators=User._meta.get_field('username').validators)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=256)
    assignment = AssignmentInput()
    is_active = serializers.BooleanField(default=True)

    class Meta(EmployeeInput.Meta):
        fields = EmployeeInput.Meta.fields + ['username', 'password', 'assignment', 'is_active']

    def validate_username(self, value):
        value = User.normalize_username(value)
        if User.objects.filter(username__iexact=value).exists() or EmployeeProfile.objects.filter(
                employee_code__iexact=value).exists():
            raise ValidationError('Username already in use.')
        return value


def _is_zone_admin(profile, code=p.ROLES_ASSIGN):
    return any(a.scope_type == 'zone'
               for a in access.assignments_granting(profile, code))


def _last_cste_guard(employee, new_role_code):
    """Refuse actions that would leave the department without a CSTE."""
    had_cste = employee.role_assignments.filter(
        role__code='cste', role__is_active=True, is_active=True
    ).exists()
    if not had_cste or new_role_code == 'cste':
        return
    others = UserRoleAssignment.objects.filter(
        role__code='cste', role__is_active=True, is_active=True, profile__is_active=True,
        profile__user__is_active=True,
    ).exclude(profile=employee)
    if not others.exists():
        raise ValidationError('Keep at least one active CSTE account.')


def assign(request, employee, attrs, *, primary=False):
    profile = access.profile_of(request.user)
    projects = attrs.pop('projects', None) or []
    zone_admin = _is_zone_admin(profile, p.ROLES_ASSIGN)
    if not zone_admin:
        # Deputy CSTE: assign SSEs inside their own division only.
        deputy_ok = (
            attrs['role'].code == 'sse'
            and any(
                a.scope_type == 'division' and a.unit_id == attrs['unit'].pk
                for a in access.assignments_granting(profile, p.ROLES_ASSIGN)
            )
        )
        if not deputy_ok:
            raise PermissionDenied('Assignment authority required.')
    if attrs['role'].code == 'system_admin':
        authorize(request, p.PERMISSIONS_MANAGE)
    _last_cste_guard(employee, attrs['role'].code)
    replace = attrs.pop('replace') or primary

    # Merge project links into an existing SSE grant instead of duplicating it.
    if (
        not replace
        and attrs['scope_type'] == 'assigned_records'
        and projects
    ):
        existing = employee.role_assignments.filter(
            role=attrs['role'], unit=attrs['unit'], scope_type='assigned_records',
            is_active=True,
        ).exclude(end_date__lt=timezone.localdate()).first()
        if existing is not None:
            for pj in projects:
                ProjectAssignment.objects.update_or_create(
                    profile=employee, project=pj,
                    defaults={'assigned_by': request.user, 'is_active': True,
                              'responsibility': attrs['role'].name,
                              'start_date': existing.start_date, 'end_date': existing.end_date},
                )
                audit(request, employee, 'project_assigned', pj.project_code)
            return

    if replace:
        if attrs['unit'] != (employee.section if attrs['scope_type'] == 'section' else employee.unit):
            raise ValidationError('Primary assignment must match the employee posting.')
        employee.role_assignments.filter(is_active=True).update(is_active=False, is_primary=False)
        employee.project_assignments.filter(is_active=True).update(is_active=False)
        employee.role = attrs['role'].code
        employee.save(update_fields=['role', 'updated_at'])
    elif employee.role_assignments.filter(role=attrs['role'], project=attrs.get('project'),
                                          unit=attrs['unit'], is_active=True).exclude(end_date__lt=timezone.localdate()).exists():
        raise ValidationError('This assignment already exists.')
    grant = UserRoleAssignment(profile=employee, assigned_by=request.user, is_primary=replace, **attrs)
    grant.full_clean()
    grant.save()
    if grant.project_id:
        ProjectAssignment.objects.update_or_create(profile=employee, project=grant.project, defaults={
            'assigned_by': request.user, 'is_active': True, 'responsibility': grant.role.name,
            'start_date': grant.start_date, 'end_date': grant.end_date,
        })
        audit(request, employee, 'project_assigned', grant.project.project_code)
    for pj in projects:
        ProjectAssignment.objects.update_or_create(profile=employee, project=pj, defaults={
            'assigned_by': request.user, 'is_active': True, 'responsibility': grant.role.name,
            'start_date': grant.start_date, 'end_date': grant.end_date,
        })
        audit(request, employee, 'project_assigned', pj.project_code)
    audit(request, employee, 'role_assigned', f'{grant.role} · {grant.unit} · {grant.scope_type} · #{grant.pk}')


def validated(serializer):
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def _division_directory_qs(profile):
    """Employees visible to a division-scoped directory grant (My team)."""
    division_ids = [
        a.unit_id for a in access.assignments_granting(profile, p.USERS_VIEW)
        if a.scope_type == 'division'
    ]
    if not division_ids:
        raise PermissionDenied('Directory authority required.')
    from apps.accounts.access import unit_ids

    visible = set()
    for division_id in division_ids:
        unit = OrganisationUnit.objects.get(pk=division_id)
        visible |= unit_ids(unit)
    return PROFILES.filter(unit_id__in=visible)


@api_view(['GET', 'POST'])
@transaction.atomic
def users(request):
    profile = access.profile_of(request.user)
    zone_admin = _is_zone_admin(profile, p.USERS_VIEW)
    if request.method == 'POST':
        if not zone_admin:
            raise PermissionDenied('Administrator authority required.')
        authorize(request, p.USERS_CREATE)
        attrs = validated(CreateInput(data=request.data))
        assignment = attrs.pop('assignment')
        user = User(username=attrs.pop('username'), is_active=attrs['is_active'], email=attrs.get('email', ''))
        password = attrs.pop('password')
        validate_password(password, user)
        user.set_password(password)
        user.save()
        employee = EmployeeProfile.objects.create(user=user, must_change_password=True, **attrs)
        audit(request, employee, 'created', 'Employee account created')
        assign(request, employee, assignment, primary=True)
        return Response(employee_data(employee), status=201)
    params = request.query_params
    if zone_admin:
        qs = PROFILES.all()
    else:
        qs = _division_directory_qs(profile)
    if params.get('search'):
        text = params['search'].strip()
        qs = qs.filter(Q(display_name__icontains=text) | Q(employee_code__icontains=text) | Q(user__username__icontains=text))
    for key in ('unit', 'designation'):
        if params.get(key):
            if not params[key].isdigit():
                raise ValidationError('Invalid filter.')
            qs = qs.filter(**{key: params[key]})
    if params.get('role'):
        qs = qs.filter(pk__in=access.valid_roles().filter(role__code=params['role']).values('profile_id'))
    if params.get('status'):
        active = Q(is_active=True, user__is_active=True)
        qs = qs.filter(active if params['status'] == 'active' else ~active)
    page = serializers.IntegerField(min_value=1, max_value=100000).run_validation(params.get('page', 1))
    offset = (page - 1) * 20
    return Response({'results': [employee_data(e) for e in qs.order_by('display_name', 'id')[offset:offset+20]],
                     'count': qs.count()})


@api_view(['GET', 'PATCH'])
@transaction.atomic
def employee_detail(request, pk):
    authorize(request)
    employee = get_object_or_404(PROFILES, pk=pk)
    if request.method == 'PATCH':
        authorize(request, p.USERS_EDIT)
        writable(request, employee)
        form = EmployeeInput(employee, data=request.data, partial=True)
        validated(form)
        old = (employee.unit_id, employee.section_id)
        form.save()
        if employee.user.email != employee.email:
            employee.user.email = employee.email
            employee.user.save(update_fields=['email'])
        if old != (employee.unit_id, employee.section_id):
            assignment = validated(AssignmentInput(data=request.data.get('assignment', {})))
            assign(request, employee, assignment, primary=True)
            audit(request, employee, 'transfer', f'Previous posting: {old}')
        elif 'assignment' in request.data:
            assign(request, employee, validated(AssignmentInput(data=request.data['assignment'])))
        audit(request, employee, 'updated', 'Profile updated')
        revoke_sessions(employee)
        employee = PROFILES.get(pk=pk)
    return Response(employee_data(employee))


@api_view(['POST'])
@transaction.atomic
def employee_action(request, pk, action):
    employee = get_object_or_404(PROFILES, pk=pk)
    if action != 'assignments':
        # 'assignments' authority is evaluated inside assign() so Deputy
        # CSTE can link SSEs within their division.
        authorize(request)
        writable(request, employee)
    else:
        writable(request, employee)
    user = employee.user
    if action in ('activate', 'deactivate'):
        authorize(request, p.USERS_DEACTIVATE)
        if action == 'deactivate':
            _last_cste_guard(employee, None)  # block deactivating the last CSTE
        user.is_active = employee.is_active = action == 'activate'
        user.save(update_fields=['is_active'])
        employee.save(update_fields=['is_active', 'updated_at'])
    elif action == 'reset-password':
        authorize(request, p.USERS_RESET_PASSWORD)
        password = serializers.CharField(trim_whitespace=False, max_length=256).run_validation(request.data.get('password'))
        validate_password(password, user)
        user.set_password(password)
        user.save(update_fields=['password'])
        employee.must_change_password = True
        employee.save(update_fields=['must_change_password', 'updated_at'])
    elif action == 'assignments':
        assign(request, employee, validated(AssignmentInput(data=request.data)))
    elif action == 'revoke':
        authorize(request, p.ROLES_ASSIGN)
        key = serializers.IntegerField(min_value=1).run_validation(request.data.get('assignment_id'))
        grant = get_object_or_404(employee.role_assignments, pk=key, is_active=True)
        grant.is_active = False
        grant.save(update_fields=['is_active', 'updated_at'])
        if grant.project_id and not employee.role_assignments.filter(project=grant.project, is_active=True).exists():
            employee.project_assignments.filter(project=grant.project).update(is_active=False)
        audit(request, employee, 'role_revoked', f'Assignment #{key} · project {grant.project_id}')
    else:
        raise ValidationError('Unknown account action.')
    audit(request, employee, action, 'Account action completed')
    revoke_sessions(employee)
    return Response(employee_data(PROFILES.get(pk=pk)))


@api_view(['GET'])
def roles(request):
    authorize(request, p.ROLES_VIEW)
    roles = ApplicationRole.objects.filter(is_active=True).prefetch_related('role_permissions')
    from django.db.models import Count
    counts = dict(access.valid_roles().values('role_id').annotate(n=Count('profile_id', distinct=True)).values_list('role_id', 'n'))
    return Response({'roles': [{'code': r.code, 'name': r.name, 'description': r.description,
                                'scopes': ALLOWED_SCOPES.get(r.code, []), 'employees': counts.get(r.pk, 0),
                                'permissions': sorted(access.role_permission_codes(r))} for r in roles]})


@api_view(['GET'])
def choices(request):
    authorize(request)
    profiles = EmployeeProfile.objects.filter(is_active=True, user__is_active=True)
    return Response({
        'units': OrganisationUnit.objects.filter(is_active=True).values('id', 'name', 'unit_type', 'parent'),
        'designations': Designation.objects.filter(is_active=True).values('id', 'name'),
        'managers': profiles.values('id', 'display_name'),
        'projects': Project.objects.values('id', 'division', 'project_code', 'project_name'),
        'unassigned': profiles.exclude(pk__in=access.valid_roles().values('profile_id')).count(),
        'inactive': PROFILES.filter(Q(is_active=False) | Q(user__is_active=False)).count(),
        'temporary': profiles.filter(must_change_password=True).count(),
    })
