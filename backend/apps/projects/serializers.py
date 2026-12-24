from rest_framework import serializers

from apps.core.progress import activity_stats, project_is_overdue
from apps.projects.models import (
    Project,
    ProjectActivity,
    UnitOfMeasure,
)


class UnitOfMeasureSerializer(serializers.ModelSerializer):
    class Meta:
        model = UnitOfMeasure
        fields = ["id", "code", "name", "symbol", "is_active", "order"]


class ProjectActivitySerializer(serializers.ModelSerializer):
    unit_symbol = serializers.CharField(source="unit.symbol", read_only=True)
    unit_code = serializers.CharField(source="unit.code", read_only=True)
    unit_name = serializers.CharField(source="unit.name", read_only=True)
    project_code = serializers.CharField(source="project.project_code", read_only=True)
    project_name = serializers.CharField(source="project.project_name", read_only=True)
    division_name = serializers.CharField(source="project.division.name", read_only=True)

    opening_completed_display = serializers.SerializerMethodField()
    planned_quantity_display = serializers.SerializerMethodField()
    cumulative_completed = serializers.SerializerMethodField()
    remaining_quantity = serializers.SerializerMethodField()
    completion_percent = serializers.SerializerMethodField()
    over_completed = serializers.SerializerMethodField()
    overdue = serializers.SerializerMethodField()
    last_report_date = serializers.SerializerMethodField()

    class Meta:
        model = ProjectActivity
        fields = [
            "id",
            "project",
            "project_code",
            "project_name",
            "division_name",
            "activity_code",
            "activity_name",
            "activity_category",
            "description",
            "unit",
            "unit_symbol",
            "unit_code",
            "unit_name",
            "total_quantity",
            "opening_completed",
            "opening_completed_display",
            "planned_quantity_display",
            "cumulative_completed",
            "remaining_quantity",
            "completion_percent",
            "over_completed",
            "opening_reference_date",
            "target_date",
            "actual_completion_date",
            "status",
            "display_order",
            "remarks",
            "is_active",
            "overdue",
            "last_report_date",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]

    def _stats(self, obj):
        cached = self.context.get("activity_stats_map")
        if cached is not None and obj.id in cached:
            return cached[obj.id]
        return activity_stats(obj)

    def get_opening_completed_display(self, obj):
        return float(self._stats(obj)["opening_completed"])

    def get_planned_quantity_display(self, obj):
        return float(self._stats(obj)["planned_quantity"])

    def get_cumulative_completed(self, obj):
        return float(self._stats(obj)["cumulative_completed"])

    def get_remaining_quantity(self, obj):
        return float(self._stats(obj)["remaining_quantity"])

    def get_completion_percent(self, obj):
        percent = self._stats(obj)["completion_percent"]
        return float(percent) if percent is not None else None

    def get_over_completed(self, obj):
        return self._stats(obj)["over_completed"]

    def get_overdue(self, obj):
        return self._stats(obj)["overdue"]

    def get_last_report_date(self, obj):
        value = self._stats(obj)["last_report_date"]
        return value.isoformat() if value else None


class ProjectSerializer(serializers.ModelSerializer):
    division_name = serializers.CharField(source="division.name", read_only=True)
    division_code = serializers.CharField(source="division.code", read_only=True)
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    priority_label = serializers.CharField(source="get_priority_display", read_only=True)
    responsible_unit_name = serializers.CharField(
        source="responsible_unit.name", read_only=True, default=None
    )
    responsible_officer_name = serializers.CharField(
        source="responsible_officer.display_name", read_only=True, default=None
    )
    contractor_name = serializers.CharField(source="contractor.agency_name", read_only=True, default=None)

    indicative_progress = serializers.SerializerMethodField()
    is_overdue = serializers.SerializerMethodField()
    active_activity_count = serializers.SerializerMethodField()
    total_activity_count = serializers.SerializerMethodField()
    latest_report_date = serializers.SerializerMethodField()

    class Meta:
        model = Project
        fields = [
            "id",
            "project_code",
            "project_name",
            "category",
            "category_label",
            "description",
            "division",
            "division_name",
            "division_code",
            "responsible_unit",
            "responsible_unit_name",
            "section_name",
            "contractor",
            "contractor_name",
            "railway_site_supervisor",
            "agency_site_supervisor",
            "responsible_officer",
            "responsible_officer_name",
            "start_date",
            "target_date",
            "actual_completion_date",
            "status",
            "status_label",
            "priority",
            "priority_label",
            "remarks",
            "indicative_progress",
            "is_overdue",
            "active_activity_count",
            "total_activity_count",
            "latest_report_date",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]

    def get_indicative_progress(self, obj):
        progress_map = self.context.get("project_progress_map")
        if progress_map is not None and obj.id in progress_map:
            value = progress_map[obj.id]
            return float(value) if value is not None else None
        from apps.core.progress import project_indicative_progress

        value = project_indicative_progress(obj)
        return float(value) if value is not None else None

    def get_is_overdue(self, obj):
        overdue_map = self.context.get("project_overdue_map")
        if overdue_map is not None and obj.id in overdue_map:
            return overdue_map[obj.id]
        return project_is_overdue(obj)

    def get_active_activity_count(self, obj):
        counts = self.context.get("activity_count_map")
        if counts is not None and obj.id in counts:
            return counts[obj.id]
        return obj.activities.filter(is_active=True).count()

    def get_total_activity_count(self, obj):
        counts = self.context.get("total_activity_count_map")
        if counts is not None and obj.id in counts:
            return counts[obj.id]
        return obj.activities.count()

    def get_latest_report_date(self, obj):
        from apps.core.progress import CONTRIBUTING_STATUSES

        dates = self.context.get("latest_report_map")
        if dates is not None and obj.id in dates:
            value = dates[obj.id]
            return value.isoformat() if value else None
        value = (
            obj.daily_reports.filter(status__in=CONTRIBUTING_STATUSES)
            .order_by("-reporting_date")
            .values_list("reporting_date", flat=True)
            .first()
        )
        return value.isoformat() if value else None
