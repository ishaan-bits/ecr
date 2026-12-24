from rest_framework import viewsets
from rest_framework.decorators import api_view
from django.db.models import Q
from rest_framework.response import Response

from apps.accounts import access
from apps.accounts.permissions import ORGANISATION_VIEW

from .models import Designation, EmployeeProfile, OrganisationUnit
from .serializers import (
    DesignationSerializer,
    EmployeeProfileSerializer,
    HierarchyNodeSerializer,
    OrganisationUnitSerializer,
)


def scope(request):
    access.require_any(request, ORGANISATION_VIEW)
    profile = access.profile_of(request.user)
    grant = access.assignments_granting(profile, ORGANISATION_VIEW)[0]
    if grant.scope_type == 'zone':
        return None, None
    if grant.scope_type in ('division', 'section', 'organisational_unit'):
        units = access.unit_ids(grant.unit)
        return units, EmployeeProfile.objects.filter(Q(unit_id__in=units) | Q(section_id__in=units))
    ids = access.visible_project_ids(profile, ORGANISATION_VIEW)
    employees = EmployeeProfile.objects.filter(pk__in=access.valid_roles().filter(project_id__in=ids).values('profile_id'))
    return access.visible_division_ids(profile, ORGANISATION_VIEW), employees


class OrganisationUnitViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = OrganisationUnit.objects.all()
    serializer_class = OrganisationUnitSerializer
    filterset_fields = ["unit_type", "is_active", "parent"]

    def get_queryset(self):
        units, _ = scope(self.request)
        qs = OrganisationUnit.objects.filter(is_active=True).order_by('order', 'name')
        if units is not None:
            qs = qs.filter(pk__in=units)
        unit_type = self.request.query_params.get("unit_type")
        if unit_type:
            qs = qs.filter(unit_type=unit_type)
        return qs


class DesignationViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Designation.objects.all().order_by("order", "name")
    serializer_class = DesignationSerializer

    def get_queryset(self):
        access.require_any(self.request, ORGANISATION_VIEW)
        return super().get_queryset()


class EmployeeProfileViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = EmployeeProfile.objects.all().select_related(
        "designation", "unit", "admin_manager", "functional_manager"
    )
    serializer_class = EmployeeProfileSerializer

    def get_queryset(self):
        _, employees = scope(self.request)
        qs = super().get_queryset().filter(is_active=True)
        if employees is not None:
            qs = qs.filter(pk__in=employees.values('pk'))
            self.employee_ids = set(employees.values_list('pk', flat=True))
        unit = self.request.query_params.get("unit")
        role = self.request.query_params.get("role")
        if unit:
            qs = qs.filter(unit_id=unit)
        if role:
            qs = qs.filter(role=role)
        return qs


@api_view(["GET"])
def hierarchy(request):
    """Nested organisational hierarchy generated from structured data."""
    units, employees = scope(request)
    qs = OrganisationUnit.objects.filter(is_active=True).select_related('parent')
    if units is not None:
        qs = qs.filter(pk__in=units)
    nodes = {u.pk: {**OrganisationUnitSerializer(u).data, 'children': [], 'employees': []} for u in qs}
    roots = []
    for node in nodes.values():
        parent = nodes.get(node['parent'])
        (parent['children'] if parent else roots).append(node)
    people = EmployeeProfile.objects.filter(is_active=True).select_related('unit', 'designation', 'admin_manager', 'functional_manager')
    if employees is not None:
        people = people.filter(pk__in=employees.values('pk'))
    context = {'employee_ids': {e.pk for e in people}}
    for employee in people:
        key = employee.section_id or employee.unit_id
        if key in nodes:
            nodes[key]['employees'].append(EmployeeProfileSerializer(employee, context=context).data)
    return Response({'roots': roots})
