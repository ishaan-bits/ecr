from django.urls import path
from rest_framework.routers import DefaultRouter

from apps.projects import dashboard
from apps.projects.views import ProjectActivityViewSet, ProjectViewSet, UnitOfMeasureViewSet

router = DefaultRouter()
router.register("projects", ProjectViewSet, basename="project")
router.register("activities", ProjectActivityViewSet, basename="activity")
router.register("units-of-measure", UnitOfMeasureViewSet, basename="unit-of-measure")

urlpatterns = [
    path("dashboard/headquarters/", dashboard.headquarters_dashboard, name="hq-dashboard"),
    path("divisions/", dashboard.division_list, name="division-list"),
    path("divisions/<int:pk>/", dashboard.division_detail, name="division-detail"),
    path("divisions/<int:pk>/dashboard/", dashboard.division_dashboard, name="division-dashboard"),
    path("monitoring/deadlines/", dashboard.deadlines, name="monitoring-deadlines"),
    path("monitoring/manpower/", dashboard.manpower, name="monitoring-manpower"),
    path("monitoring/history/", dashboard.activity_history, name="monitoring-history"),
    path("users/", dashboard.user_directory, name="user-directory"),
] + router.urls
