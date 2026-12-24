from django.contrib import admin

from .models import Designation, EmployeeProfile, OrganisationUnit


@admin.register(OrganisationUnit)
class OrganisationUnitAdmin(admin.ModelAdmin):
    list_display = ["name", "code", "unit_type", "parent", "is_active", "order"]
    list_filter = ["unit_type", "is_active"]
    search_fields = ["name", "code"]


@admin.register(Designation)
class DesignationAdmin(admin.ModelAdmin):
    list_display = ["name", "abbreviation", "level", "is_active", "order"]
    list_filter = ["level", "is_active"]


@admin.register(EmployeeProfile)
class EmployeeProfileAdmin(admin.ModelAdmin):
    list_display = [
        "display_name",
        "employee_code",
        "role",
        "designation",
        "unit",
        "is_active",
    ]
    list_filter = ["role", "is_active", "unit"]
    search_fields = ["display_name", "employee_code"]
