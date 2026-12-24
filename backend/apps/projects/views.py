from datetime import date, timedelta

from django.db import transaction
from django.db.models import Count, Q, Prefetch
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.accounts.roles import ROLE_VIEWER, WRITE_ROLES, role_of, scope_of
from apps.core.progress import activity_stats, project_indicative_progress
from apps.organisation.models import OrganisationUnit
from apps.projects.audit import log_audit
from apps.projects.models import Project, ProjectActivity, UnitOfMeasure
from apps.projects.serializers import (
    ProjectActivitySerializer,
    ProjectSerializer,
    UnitOfMeasureSerializer,
)
from apps.projects import services


def require_write(request):
    role = role_of(request)
    if role is None or role == ROLE_VIEWER:
        raise PermissionDenied(
            "Read-only demonstration access. Sign in with a demonstration account to modify records."
        )
    if not (request.user and request.user.is_authenticated):
        raise PermissionDenied("Authentication required to modify records.")
    return role


def apply_project_context(queryset, request):
    """Attach batch-computed derived values used by the project serializer."""
    projects = list(queryset)
    bundle = services.build_project_bundle(projects)
    request._project_bundle = bundle  # used to build serializer context
    return projects, bundle


class ProjectViewSet(viewsets.ModelViewSet):
    serializer_class = ProjectSerializer
    pagination_class = None

    def get_queryset(self):
        qs = Project.objects.select_related(
            "division", "contractor", "responsible_officer", "responsible_unit"
        ).order_by("project_code")

        params = self.request.query_params
        division = params.get("division")
        if division:
            if division.lower() in ("hq", "headquarters"):
                qs = qs.filter(division__unit_type="headquarters")
            else:
                qs = qs.filter(division_id=division)
        category = params.get("category")
        if category:
            qs = qs.filter(category=category)
        project_status = params.get("status")
        if project_status:
            qs = qs.filter(status=project_status)
        priority = params.get("priority")
        if priority:
            qs = qs.filter(priority=priority)
        search = params.get("search")
        if search:
            qs = qs.filter(Q(project_code__icontains=search) | Q(project_name__icontains=search))
        overdue = params.get("overdue")
        if overdue is not None and overdue.lower() in ("1", "true", "yes"):
            today = timezone.localdate()
            qs = qs.filter(target_date__lt=today).exclude(status__in=("completed", "cancelled"))
        ordering = params.get("ordering") or "project_code"
        allowed = {
            "project_code",
            "-project_code",
            "project_name",
            "-project_name",
            "target_date",
            "-target_date",
            "start_date",
            "-start_date",
            "status",
            "-status",
        }
        if ordering in allowed:
            qs = qs.order_by(ordering)

        scope = scope_of(self.request)
        if scope is not None:
            qs = qs.filter(division_id=scope)
        return qs

    def get_serializer_context(self):
        context = super().get_serializer_context()
        bundle = getattr(self.request, "_project_bundle", None)
        if bundle is None:
            projects = list(self.get_queryset()) if self.action in ("list", "retrieve") else []
            if projects:
                bundle = services.build_project_bundle(projects)
        if bundle:
            context.update(
                {
                    "project_progress_map": bundle["progress_map"],
                    "project_overdue_map": bundle["overdue_map"],
                    "activity_count_map": bundle["activity_count_map"],
                    "total_activity_count_map": bundle["total_activity_count_map"],
                    "latest_report_map": bundle["latest_report_map"],
                }
            )
        return context

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        projects, bundle = apply_project_context(queryset, request)
        context = self.get_serializer_context()
        serializer = self.get_serializer(projects, many=True, context=context)
        return Response(serializer.data)

    def create(self, request, *args, **kwargs):
        require_write(request)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            project = serializer.save()
            log_audit(
                request,
                project=project,
                entity_type="project",
                entity_id=project.id,
                action="created",
                summary=f"Project {project.project_code} created",
            )
        headers = self.get_success_headers(serializer.data)
        out = self.get_serializer(project, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_201_CREATED, headers=headers)

    def update(self, request, *args, **kwargs):
        require_write(request)
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            project = serializer.save()
            log_audit(
                request,
                project=project,
                entity_type="project",
                entity_id=project.id,
                action="updated",
                summary=f"Project {project.project_code} details updated",
            )
        out = self.get_serializer(project, context=self.get_serializer_context())
        return Response(out.data)

    @action(detail=True, methods=["get", "post"])
    def activities(self, request, pk=None):
        project = self.get_object()
        if request.method == "POST":
            require_write(request)
            data = request.data.copy()
            data["project"] = project.id
            serializer = ProjectActivitySerializer(data=data)
            serializer.is_valid(raise_exception=True)
            with transaction.atomic():
                activity = serializer.save()
                log_audit(
                    request,
                    project=project,
                    entity_type="activity",
                    entity_id=activity.id,
                    action="created",
                    summary=f"Activity {activity.activity_code} added to {project.project_code}",
                )
            from apps.core.progress import activity_stats

            out = ProjectActivitySerializer(
                activity,
                context={
                    "activity_stats_map": {activity.id: activity_stats(activity)},
                    "request": request,
                },
            )
            return Response(out.data, status=status.HTTP_201_CREATED)

        activities = project.activities.select_related("unit", "project").all()
        from apps.core.progress import activity_stats_batch

        bundle_stats = activity_stats_batch(activities)
        serializer = ProjectActivitySerializer(
            activities, many=True, context={"activity_stats_map": bundle_stats, "request": request}
        )
        return Response(serializer.data)

    @action(detail=True, methods=["get"])
    def dashboard(self, request, pk=None):
        project = self.get_object()
        from apps.projects.dashboard import project_dashboard

        return Response(project_dashboard(project, request))


class ProjectActivityViewSet(viewsets.ModelViewSet):
    serializer_class = ProjectActivitySerializer
    pagination_class = None

    def get_queryset(self):
        qs = ProjectActivity.objects.select_related("unit", "project", "project__division").order_by(
            "display_order", "activity_code"
        )
        project_id = self.request.query_params.get("project")
        if project_id:
            qs = qs.filter(project_id=project_id)
        active = self.request.query_params.get("is_active")
        if active is not None:
            qs = qs.filter(is_active=active.lower() in ("1", "true", "yes"))
        scope = scope_of(self.request)
        if scope is not None:
            qs = qs.filter(project__division_id=scope)
        return qs

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.action in ("list", "retrieve"):
            from apps.core.progress import activity_stats_batch

            activities = list(self.get_queryset())
            context["activity_stats_map"] = activity_stats_batch(activities)
        return context

    def create(self, request, *args, **kwargs):
        require_write(request)
        project_id = kwargs.get("project_pk") or request.data.get("project")
        if not project_id:
            raise ValidationError({"project": "A project is required."})
        try:
            project = Project.objects.get(pk=project_id)
        except Project.DoesNotExist:
            raise ValidationError({"project": "Project not found."})
        data = request.data.copy()
        data["project"] = project.id
        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            activity = serializer.save()
            log_audit(
                request,
                project=project,
                entity_type="activity",
                entity_id=activity.id,
                action="created",
                summary=f"Activity {activity.activity_code} added to {project.project_code}",
            )
        context = self.get_serializer_context()
        context["activity_stats_map"] = {activity.id: activity_stats(activity)}
        out = self.get_serializer(activity, context=context)
        return Response(out.data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        require_write(request)
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            activity = serializer.save()
            log_audit(
                request,
                project=activity.project,
                entity_type="activity",
                entity_id=activity.id,
                action="updated",
                summary=f"Activity {activity.activity_code} updated in {activity.project.project_code}",
            )
        context = self.get_serializer_context()
        context["activity_stats_map"] = {activity.id: activity_stats(activity)}
        out = self.get_serializer(activity, context=context)
        return Response(out.data)


class UnitOfMeasureViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = UnitOfMeasureSerializer
    queryset = UnitOfMeasure.objects.filter(is_active=True).order_by("order", "code")
    pagination_class = None
