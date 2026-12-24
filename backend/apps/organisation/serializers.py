from rest_framework import serializers

from .models import Designation, EmployeeProfile, OrganisationUnit


class OrganisationUnitSerializer(serializers.ModelSerializer):
    unit_type_label = serializers.CharField(source="get_unit_type_display", read_only=True)
    parent_code = serializers.CharField(source="parent.code", read_only=True, default=None)

    class Meta:
        model = OrganisationUnit
        fields = [
            "id",
            "name",
            "code",
            "unit_type",
            "unit_type_label",
            "parent",
            "parent_code",
            "description",
            "order",
            "is_active",
        ]


class DesignationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Designation
        fields = [
            "id",
            "name",
            "abbreviation",
            "level",
            "description",
            "order",
            "is_active",
        ]


class EmployeeProfileSerializer(serializers.ModelSerializer):
    def to_representation(self, instance):
        row = super().to_representation(instance)
        ids = self.context.get('employee_ids', getattr(self.context.get('view'), 'employee_ids', None))
        for key in ('admin_manager', 'functional_manager'):
            if ids is not None and row[key] not in ids:
                row[key] = row[key + '_name'] = None
        return row

    designation_name = serializers.CharField(source="designation.name", read_only=True, default=None)
    designation_abbreviation = serializers.CharField(
        source="designation.abbreviation", read_only=True, default=None
    )
    unit_name = serializers.CharField(source="unit.name", read_only=True, default=None)
    unit_code = serializers.CharField(source="unit.code", read_only=True, default=None)
    admin_manager_name = serializers.CharField(source="admin_manager.display_name", read_only=True, default=None)
    functional_manager_name = serializers.CharField(
        source="functional_manager.display_name", read_only=True, default=None
    )

    class Meta:
        model = EmployeeProfile
        fields = [
            "id",
            "display_name",
            "employee_code",
            "role",
            "designation",
            "designation_name",
            "designation_abbreviation",
            "unit",
            "unit_name",
            "unit_code",
            "admin_manager",
            "admin_manager_name",
            "functional_manager",
            "functional_manager_name",
            "is_active",
        ]


class HierarchyNodeSerializer(serializers.ModelSerializer):
    children = serializers.SerializerMethodField()
    employees = EmployeeProfileSerializer(many=True, read_only=True)
    unit_type_label = serializers.CharField(source="get_unit_type_display", read_only=True)

    class Meta:
        model = OrganisationUnit
        fields = [
            "id",
            "name",
            "code",
            "unit_type",
            "unit_type_label",
            "description",
            "order",
            "is_active",
            "children",
            "employees",
        ]

    def get_children(self, obj):
        children = obj.children.filter(is_active=True).order_by("order", "name")
        return HierarchyNodeSerializer(children, many=True, context=self.context).data
