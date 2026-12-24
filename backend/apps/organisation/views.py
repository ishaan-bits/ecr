from rest_framework import viewsets
from rest_framework.decorators import api_view
from rest_framework.decorators import action
from rest_framework.response import Response

from .models import Designation, EmployeeProfile, OrganisationUnit
from .serializers import (
    DesignationSerializer,
    EmployeeProfileSerializer,
    HierarchyNodeSerializer,
    OrganisationUnitSerializer,
)


class OrganisationUnitViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = OrganisationUnit.objects.all()
    serializer_class = OrganisationUnitSerializer
    filterset_fields = ["unit_type", "is_active", "parent"]

    def get_queryset(self):
        qs = OrganisationUnit.objects.all().order_by("order", "name")
        unit_type = self.request.query_params.get("unit_type")
        if unit_type:
            qs = qs.filter(unit_type=unit_type)
        return qs


class DesignationViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Designation.objects.all().order_by("order", "name")
    serializer_class = DesignationSerializer


class EmployeeProfileViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = EmployeeProfile.objects.all().select_related(
        "designation", "unit", "admin_manager", "functional_manager"
    )
    serializer_class = EmployeeProfileSerializer

    def get_queryset(self):
        qs = super().get_queryset()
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
    roots = (
        OrganisationUnit.objects.filter(parent__isnull=True, is_active=True)
        .order_by("order", "name")
        .prefetch_related(
            "children__children__children__children",
            "employees__designation",
            "children__employees__designation",
            "children__children__employees__designation",
            "children__children__children__employees__designation",
            "children__children__children__children__employees__designation",
        )
    )
    data = HierarchyNodeSerializer(roots, many=True, context={"request": request}).data
    return Response({"roots": data})
