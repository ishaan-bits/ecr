from django.contrib import admin

from .models import AuditEntry, Project, ProjectActivity, UnitOfMeasure


class ActivityInline(admin.TabularInline):
    model = ProjectActivity
    extra = 0
    fields = [
        "activity_code",
        "activity_name",
        "unit",
        "total_quantity",
        "opening_completed",
        "opening_reference_date",
        "target_date",
        "status",
        "display_order",
        "is_active",
    ]


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = [
        "project_code",
        "project_name",
        "division",
        "category",
        "status",
        "priority",
        "target_date",
        "is_demo_data",
    ]
    list_filter = ["division", "category", "status", "priority", "is_demo_data"]
    search_fields = ["project_code", "project_name"]
    inlines = [ActivityInline]


@admin.register(ProjectActivity)
class ProjectActivityAdmin(admin.ModelAdmin):
    list_display = [
        "activity_code",
        "activity_name",
        "project",
        "unit",
        "total_quantity",
        "opening_completed",
        "target_date",
        "status",
        "is_active",
    ]
    list_filter = ["status", "is_active", "unit"]
    search_fields = ["activity_code", "activity_name", "project__project_code"]


@admin.register(UnitOfMeasure)
class UnitOfMeasureAdmin(admin.ModelAdmin):
    list_display = ["code", "name", "symbol", "is_active", "order"]


@admin.register(AuditEntry)
class AuditEntryAdmin(admin.ModelAdmin):
    list_display = ["created_at", "entity_type", "action", "summary", "actor", "project"]
    list_filter = ["entity_type", "action"]
    search_fields = ["summary", "actor"]
