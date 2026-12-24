from django.contrib import admin

from .models import DailyProgressEntry, DailyProgressReport, ReportField, ReportTemplate


class EntryInline(admin.TabularInline):
    model = DailyProgressEntry
    extra = 0
    fields = ["activity", "quantity_completed", "manpower", "remarks"]


@admin.register(DailyProgressReport)
class DailyProgressReportAdmin(admin.ModelAdmin):
    list_display = [
        "project",
        "reporting_date",
        "status",
        "railway_site_supervisor",
        "submitted_by",
        "updated_at",
    ]
    list_filter = ["status", "project__division", "reporting_date"]
    search_fields = ["project__project_code", "project__project_name"]
    inlines = [EntryInline]


@admin.register(ReportTemplate)
class ReportTemplateAdmin(admin.ModelAdmin):
    list_display = ["code", "name", "version", "reporting_frequency", "is_active"]
    list_filter = ["reporting_frequency", "is_active"]


@admin.register(ReportField)
class ReportFieldAdmin(admin.ModelAdmin):
    list_display = ["template", "field_key", "label", "data_type", "required", "display_order"]
