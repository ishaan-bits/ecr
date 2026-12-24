from django.contrib.auth import authenticate
from rest_framework import serializers

from apps.organisation.models import EmployeeProfile


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=4096)

    def validate(self, attrs):
        identifier = attrs['username']
        from django.contrib.auth import get_user_model
        if not get_user_model().objects.filter(username=identifier).exists():
            matches = EmployeeProfile.objects.filter(employee_code__iexact=identifier, user__isnull=False)
            names = list(matches.values_list('user__username', flat=True)[:2])
            if len(names) == 1:
                identifier = names[0]
        user = authenticate(
            username=identifier,
            password=attrs.get("password", ""),
        )
        if user is None:
            # Generic message: never reveal whether an employee ID exists.
            raise serializers.ValidationError("Invalid username or password.")
        if not user.is_active:
            # Inactive accounts authenticate as failure upstream; keep the
            # same generic response if a backend ever returns the user.
            raise serializers.ValidationError("Invalid username or password.")
        attrs["user"] = user
        return attrs


class ProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    role_label = serializers.SerializerMethodField()
    designation_name = serializers.SerializerMethodField()
    designation_abbreviation = serializers.SerializerMethodField()
    designation_level = serializers.SerializerMethodField()
    unit_name = serializers.SerializerMethodField()
    unit_code = serializers.SerializerMethodField()
    unit_type = serializers.SerializerMethodField()
    section_name = serializers.SerializerMethodField()
    section_code = serializers.SerializerMethodField()
    division = serializers.SerializerMethodField()
    admin_manager_name = serializers.SerializerMethodField()
    functional_manager_name = serializers.SerializerMethodField()
    designation_detail = serializers.SerializerMethodField()

    class Meta:
        model = EmployeeProfile
        fields = [
            "id",
            "display_name",
            "employee_code",
            "email",
            "phone",
            "role",
            "role_label",
            "designation",
            "designation_name",
            "designation_abbreviation",
            "designation_level",
            "designation_detail",
            "unit",
            "unit_name",
            "unit_code",
            "unit_type",
            "section",
            "section_name",
            "section_code",
            "division",
            "admin_manager",
            "admin_manager_name",
            "functional_manager",
            "functional_manager_name",
            "must_change_password",
            "is_active",
            "username",
        ]
        read_only_fields = fields

    def get_role_label(self, obj):
        from apps.accounts.roles import ROLE_LABELS

        return ROLE_LABELS.get(obj.role, obj.role)

    def get_designation_name(self, obj):
        return obj.designation.name if obj.designation else None

    def get_designation_abbreviation(self, obj):
        return obj.designation.abbreviation if obj.designation else None

    def get_designation_level(self, obj):
        return obj.designation.level if obj.designation else None

    def get_designation_detail(self, obj):
        if not obj.designation:
            return None
        return {
            "id": obj.designation.id,
            "name": obj.designation.name,
            "abbreviation": obj.designation.abbreviation,
            "level": obj.designation.level,
        }

    def get_unit_name(self, obj):
        return obj.unit.name if obj.unit else None

    def get_unit_code(self, obj):
        return obj.unit.code if obj.unit else None

    def get_unit_type(self, obj):
        return obj.unit.unit_type if obj.unit else None

    def get_section_name(self, obj):
        return obj.section.name if obj.section else None

    def get_section_code(self, obj):
        return obj.section.code if obj.section else None

    def get_division(self, obj):
        from apps.accounts.views import _division_of

        division = _division_of(obj)
        if division is None:
            return None
        return {
            "id": division.id,
            "name": division.name,
            "code": division.code,
            "unit_type": division.unit_type,
        }

    def get_admin_manager_name(self, obj):
        return obj.admin_manager.display_name if obj.admin_manager else None

    def get_functional_manager_name(self, obj):
        return obj.functional_manager.display_name if obj.functional_manager else None
