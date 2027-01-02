from django.urls import path
from rest_framework.routers import DefaultRouter

from apps.projects import dashboard
from apps.projects.analytics import views as analytics
from apps.accounts import administration
from apps.projects.views import ProjectActivityViewSet, ProjectViewSet, UnitOfMeasureViewSet

router = DefaultRouter()
router.register("projects", ProjectViewSet, basename="project")
router.register("activities", ProjectActivityViewSet, basename="activity")
router.register("units-of-measure", UnitOfMeasureViewSet, basename="unit-of-measure")

urlpatterns = [
    path("dashboard/headquarters/", dashboard.headquarters_dashboard, name="hq-dashboard"),
    path("dashboard/me/", dashboard.dashboard_me, name="dashboard-me"),
    path("dashboard/pending-actions/", dashboard.pending_actions, name="dashboard-pending-actions"),
    path("divisions/", dashboard.division_list, name="division-list"),
    path("divisions/<int:pk>/", dashboard.division_detail, name="division-detail"),
    path("divisions/<int:pk>/dashboard/", dashboard.division_dashboard, name="division-dashboard"),
    path("monitoring/deadlines/", dashboard.deadlines, name="monitoring-deadlines"),
    path("monitoring/manpower/", dashboard.manpower, name="monitoring-manpower"),
    path("monitoring/history/", dashboard.activity_history, name="monitoring-history"),
    path("analytics/overview/", analytics.overview, name="analytics-overview"),
    path("analytics/reporting/", analytics.reporting, name="analytics-reporting"),
    path("analytics/projects/", analytics.portfolio, name="analytics-projects"),
    path('users/', administration.users, name='user-directory'),
    path('users/choices/', administration.choices),
    path('users/<int:pk>/', administration.employee_detail),
    path('users/<int:pk>/<str:action>/', administration.employee_action),
    path('roles/', administration.roles),
] + router.urls
