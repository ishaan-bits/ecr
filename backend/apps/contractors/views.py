from django.db.models import Count
from rest_framework import viewsets

from apps.accounts import access
from apps.accounts.permissions import CONTRACTORS_CREATE, CONTRACTORS_EDIT, CONTRACTORS_VIEW

from .models import Contractor
from .serializers import ContractorSerializer


class ContractorViewSet(viewsets.ModelViewSet):
    serializer_class = ContractorSerializer
    queryset = Contractor.objects.all().order_by("agency_name")

    def get_queryset(self):
        access.require_any(self.request, CONTRACTORS_VIEW)
        ids = access.visible_project_ids(access.profile_of(self.request.user), CONTRACTORS_VIEW)
        qs = Contractor.objects.all()
        if ids is not None:
            qs = qs.filter(projects__pk__in=ids)
        qs = qs.annotate(project_count=Count('projects')).order_by('agency_name')
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(agency_name__icontains=search)
        active = self.request.query_params.get("is_active")
        if active is not None:
            qs = qs.filter(is_active=active.lower() in ("1", "true", "yes"))
        return qs

    def create(self, request, *args, **kwargs):
        access.require(request, CONTRACTORS_CREATE)
        return super().create(request, *args, **kwargs)

    def update(self, request, *args, **kwargs):
        access.require(request, CONTRACTORS_EDIT)
        return super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        access.require(request, CONTRACTORS_EDIT)
        return super().partial_update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        access.require(request, CONTRACTORS_EDIT)
        return super().destroy(request, *args, **kwargs)
