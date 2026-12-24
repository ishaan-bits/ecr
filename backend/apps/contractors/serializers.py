from rest_framework import serializers

from .models import Contractor


class ContractorSerializer(serializers.ModelSerializer):
    project_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Contractor
        fields = [
            "id",
            "agency_name",
            "agency_code",
            "contact_person",
            "contact_info",
            "specialties",
            "is_active",
            "remarks",
            "project_count",
        ]
