"""Deny by default. Evaluate each action and its jurisdiction on the same grant.

The stored employee role, designation and Django staff flag are never grants.
None as a set of IDs means unrestricted, whereas an empty set means no access.
"""
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.accounts import permissions as perm
from apps.accounts.models import (
    ProjectAssignment, UserRoleAssignment, SCOPE_ASSIGNED_RECORDS, SCOPE_DIVISION,
    SCOPE_ORG_UNIT, SCOPE_OWN_RECORDS, SCOPE_PROJECT, SCOPE_SECTION, SCOPE_ZONE,
)
from apps.organisation.models import OrganisationUnit
from apps.projects.models import Project


def profile_of(user):
    if user and user.is_authenticated and user.is_active:
        return getattr(user, 'employee_profile', None)
    return None


def current(qs):
    today = timezone.localdate()
    return qs.filter(is_active=True).filter(
        Q(start_date__isnull=True) | Q(start_date__lte=today),
        Q(end_date__isnull=True) | Q(end_date__gte=today),
    )


def valid_roles():
    return current(UserRoleAssignment.objects).filter(
        role__is_active=True, profile__is_active=True, profile__user__is_active=True,
    ).filter(
        Q(scope_type__in=[SCOPE_ZONE, SCOPE_ASSIGNED_RECORDS, SCOPE_OWN_RECORDS])
        | Q(scope_type=SCOPE_DIVISION, unit__unit_type='division', unit__is_active=True)
        | Q(scope_type=SCOPE_SECTION, unit__unit_type='section', unit__is_active=True)
        | Q(scope_type=SCOPE_ORG_UNIT, unit__is_active=True)
        | Q(scope_type=SCOPE_PROJECT, project__isnull=False, project__division__is_active=True)
    )


def active_assignments(profile):
    if not profile or not profile.is_active:
        return UserRoleAssignment.objects.none()
    return valid_roles().filter(profile=profile).select_related(
        'role', 'unit', 'project__division'
    ).prefetch_related('role__role_permissions')


def role_permission_codes(role):
    return frozenset(rp.code for rp in role.role_permissions.all() if rp.code in perm.PERMISSION_LABELS)


def effective_codes(assignment):
    if assignment is None:
        return frozenset()
    codes = role_permission_codes(assignment.role)
    if assignment.scope_type != SCOPE_ZONE:
        codes -= perm.ZONE_ONLY_CODES | perm.SCOPE_AGNOSTIC_CODES
    if assignment.scope_type not in (SCOPE_ZONE, SCOPE_DIVISION, SCOPE_ORG_UNIT):
        codes -= {perm.DASHBOARD_VIEW_DIVISION, perm.PROJECTS_CREATE}
    if assignment.scope_type == SCOPE_OWN_RECORDS:
        codes &= {perm.DPR_VIEW, perm.DPR_EDIT_OWN_DRAFT, perm.DPR_SUBMIT, perm.DPR_VIEW_HISTORY,
                  perm.DASHBOARD_VIEW_PERSONAL}
    return codes


def assignments_granting(profile, code):
    # Request-bound by SessionRequiredPermission. Outside HTTP evaluate all
    # current grants separately, never a Cartesian product of roles and scopes.
    grants = getattr(profile, '_request_grants', None)
    if grants is None:
        grants = active_assignments(profile)
    return [a for a in grants if code in effective_codes(a)]


def unit_ids(unit):
    seen, pending = set(), {unit.pk}
    while pending:
        seen.update(pending)
        pending = set(OrganisationUnit.objects.filter(
            parent_id__in=pending, is_active=True
        ).values_list('pk', flat=True)) - seen
    return seen


def project_filter(a):
    scope = a.scope_type
    if scope == SCOPE_ZONE:
        return Q()
    if scope == SCOPE_PROJECT:
        return Q(pk=a.project_id)
    if scope == SCOPE_DIVISION:
        return Q(division_id=a.unit_id)
    if scope == SCOPE_ORG_UNIT:
        units = unit_ids(a.unit)
        return Q(division_id__in=units) | Q(responsible_unit_id__in=units)
    if scope == SCOPE_SECTION:
        # Section names are not unique across divisions.
        return Q(responsible_unit_id=a.unit_id) | Q(
            division_id=a.unit.parent_id, section_name=a.unit.name
        )
    if scope == SCOPE_ASSIGNED_RECORDS:
        links = current(ProjectAssignment.objects.filter(profile_id=a.profile_id))
        return Q(pk__in=links.values('project_id'))
    return Q(pk__in=[])


def visible_project_ids(profile, code):
    covered = Q(pk__in=[])
    for a in assignments_granting(profile, code):
        if a.scope_type == SCOPE_ZONE:
            return None
        covered |= project_filter(a)
    return set(Project.objects.filter(covered).values_list('pk', flat=True))


def filter_projects(queryset, profile, code):
    ids = visible_project_ids(profile, code)
    return queryset if ids is None else queryset.filter(pk__in=ids)


def filter_reports(qs, profile, code=perm.DPR_VIEW):
    grants = assignments_granting(profile, code)
    if grants and all(a.role.code == perm.ROLE_DATA_ENTRY for a in grants):
        qs = qs.filter(submitted_by_id=profile.user_id)
    ids = visible_project_ids(profile, code)
    if ids is None:
        return qs
    match = Q(project_id__in=ids)
    if any(a.scope_type == SCOPE_OWN_RECORDS for a in grants):
        match |= Q(submitted_by_id=profile.user_id)
    return qs.filter(match)


def visible_division_ids(profile, code):
    divisions = set()
    for a in assignments_granting(profile, code):
        if a.scope_type == SCOPE_ZONE:
            return None
        if a.scope_type == SCOPE_DIVISION:
            divisions.add(a.unit_id)
        elif a.scope_type == SCOPE_ORG_UNIT:
            divisions.update(unit_ids(a.unit))
        elif code != perm.DASHBOARD_VIEW_DIVISION:
            divisions.update(Project.objects.filter(project_filter(a)).values_list('division_id', flat=True))
    return divisions


def can_access_division(profile, division_id, code=perm.DASHBOARD_VIEW_DIVISION):
    ids = visible_division_ids(profile, code)
    return division_id is not None and (ids is None or division_id in ids)


def can(profile, code, *, project=None, division_id=None, owner_user_id=None):
    for a in assignments_granting(profile, code):
        if a.scope_type == SCOPE_ZONE:
            return True
        if a.scope_type == SCOPE_OWN_RECORDS:
            if owner_user_id and owner_user_id == profile.user_id:
                return True
        elif project is not None:
            if Project.objects.filter(project_filter(a), pk=project.pk).exists():
                return True
        elif division_id is not None:
            if a.scope_type == SCOPE_DIVISION and a.unit_id == division_id:
                return True
            if a.scope_type == SCOPE_ORG_UNIT and division_id in unit_ids(a.unit):
                return True
    return False


def can_view_project(profile, project):
    return project is not None and can(profile, perm.PROJECTS_VIEW, project=project)


def can_any(profile, code):
    return bool(assignments_granting(profile, code))


def require(request, code, **kwargs):
    if not can(profile_of(request.user), code, **kwargs):
        raise PermissionDenied('You do not have permission to perform this action.')


def require_any(request, code):
    if not can_any(profile_of(request.user), code):
        raise PermissionDenied('You do not have permission to perform this action.')
