from datetime import date, timedelta

from django.db import transaction
from django.db.models import Count, Q, Prefetch
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.accounts import access
from apps.accounts.permissions import (
    ACTIVITIES_CREATE,
    ACTIVITIES_EDIT,
    ACTIVITIES_VIEW,
    PROJECTS_ARCHIVE,
    PROJECTS_CREATE,
    PROJECTS_EDIT,
    PROJECTS_VIEW,
)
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


def require_write(request, code=PROJECTS_EDIT, **kwargs):
    """Raise PermissionDenied unless the caller holds ``code`` in scope.

    Kept as a compatibility helper; new code should call
    ``apps.accounts.access.require`` directly with explicit context.
    """
    access.require(request, code, **kwargs)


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

        # Jurisdiction: scope the queryset BEFORE any aggregation or output.
        profile = access.profile_of(self.request.user)
        ids = access.visible_project_ids(profile, PROJECTS_VIEW)
        if ids is None:
            return qs
        if not ids:
            return qs.none()
        return qs.filter(id__in=ids)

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
        division_id = request.data.get("division")
        access.require(
            request,
            PROJECTS_CREATE,
            division_id=int(division_id) if str(division_id or "").isdigit() else None,
        )
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.validate_references(request, serializer.validated_data)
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

    def validate_references(self, request, data, instance=None):
        division = data.get('division') or instance.division
        if instance and division != instance.division:
            raise PermissionDenied('A project cannot be moved between divisions here.')
        if not instance:
            access.require(request, PROJECTS_CREATE, division_id=division.pk)
        if instance and data.get('target_date', instance.target_date) != instance.target_date:
            access.require(request, 'projects.update_deadline', project=instance)
        officer, unit, contractor = (data.get(k) for k in ('responsible_officer','responsible_unit','contractor'))
        if officer and officer.unit_id != division.pk and (not instance or officer != instance.responsible_officer):
            raise ValidationError('Choose an officer in this division.')
        if unit and unit.pk not in access.unit_ids(division):
            raise ValidationError('Choose a unit in this division.')
        if contractor and not contractor.projects.filter(division=division).exists():
            raise ValidationError('Choose a contractor assigned to this division.')

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        access.require(request, PROJECTS_EDIT, project=instance)
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.validate_references(request, serializer.validated_data, instance)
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

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        access.require(request, PROJECTS_ARCHIVE, project=instance)
        log_audit(
            request,
            project=instance,
            entity_type="project",
            entity_id=instance.id,
            action="archived",
            summary=f"Project {instance.project_code} archived",
        )
        instance.status = 'cancelled'
        instance.save(update_fields=['status', 'updated_at'])
        return Response(status=204)

    @action(detail=True, methods=["get", "post"])
    def activities(self, request, pk=None):
        project = self.get_object()
        if request.method == "POST":
            access.require(request, ACTIVITIES_CREATE, project=project)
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

        access.require(request, ACTIVITIES_VIEW, project=project)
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
    http_method_names = ['get', 'head', 'options', 'post', 'patch', 'put']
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
        profile = access.profile_of(self.request.user)
        ids = access.visible_project_ids(profile, ACTIVITIES_VIEW)
        if ids is None:
            return qs
        if not ids:
            return qs.none()
        return qs.filter(project_id__in=ids)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.action in ("list", "retrieve"):
            from apps.core.progress import activity_stats_batch

            activities = list(self.get_queryset())
            context["activity_stats_map"] = activity_stats_batch(activities)
        return context

    def create(self, request, *args, **kwargs):
        project_id = kwargs.get("project_pk") or request.data.get("project")
        if not project_id:
            raise ValidationError({"project": "A project is required."})
        try:
            project = Project.objects.get(pk=project_id)
        except (Project.DoesNotExist, TypeError, ValueError):
            raise NotFound('Project not found.')
        if not access.can_view_project(access.profile_of(request.user), project):
            # Out of jurisdiction: indistinguishable from a missing project.
            raise NotFound("Project not found.")
        access.require(request, ACTIVITIES_CREATE, project=project)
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
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        access.require(request, ACTIVITIES_EDIT, project=instance.project)
        if str(request.data.get('project', instance.project_id)) != str(instance.project_id):
            raise PermissionDenied('An activity cannot be moved to a different project.')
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
