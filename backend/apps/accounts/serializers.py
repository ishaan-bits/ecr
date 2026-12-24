from django.contrib.auth import authenticate
from rest_framework import serializers

from apps.organisation.models import EmployeeProfile


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        user = authenticate(
            username=attrs["username"],
            password=attrs["password"],
        )
        if user is None:
            raise serializers.ValidationError("Invalid username or password.")
        if not user.is_active:
            raise serializers.ValidationError("This account is inactive.")
        attrs["user"] = user
        return attrs


class ProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True, default=None)
    designation = serializers.CharField(source="designation.name", read_only=True)
    designation_abbreviation = serializers.CharField(
        source="designation.abbreviation", read_only=True
    )
    unit_name = serializers.CharField(source="unit.name", read_only=True)
    unit_code = serializers.CharField(source="unit.code", read_only=True)
    role_label = serializers.SerializerMethodField()

    class Meta:
        model = EmployeeProfile
        fields = [
            "id",
            "display_name",
            "employee_code",
            "username",
            "role",
            "role_label",
            "designation",
            "designation_abbreviation",
            "unit_name",
            "unit_code",
        ]

    def get_role_label(self, obj):
        from apps.accounts.roles import ROLE_LABELS

        return ROLE_LABELS.get(obj.role, obj.role)
