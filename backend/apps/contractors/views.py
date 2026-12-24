from django.db.models import Count
from rest_framework import viewsets

from .models import Contractor
from .serializers import ContractorSerializer


class ContractorViewSet(viewsets.ModelViewSet):
    serializer_class = ContractorSerializer
    queryset = Contractor.objects.all().order_by("agency_name")

    def get_queryset(self):
        qs = Contractor.objects.annotate(project_count=Count("projects")).order_by("agency_name")
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(agency_name__icontains=search)
        active = self.request.query_params.get("is_active")
        if active is not None:
            qs = qs.filter(is_active=active.lower() in ("1", "true", "yes"))
        return qs
