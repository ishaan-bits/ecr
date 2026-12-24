from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    DesignationViewSet,
    EmployeeProfileViewSet,
    OrganisationUnitViewSet,
    hierarchy,
)

router = DefaultRouter()
router.register("units", OrganisationUnitViewSet, basename="organisation-unit")
router.register("designations", DesignationViewSet, basename="designation")
router.register("employees", EmployeeProfileViewSet, basename="employee")

urlpatterns = [
    path("hierarchy/", hierarchy, name="organisation-hierarchy"),
] + router.urls
