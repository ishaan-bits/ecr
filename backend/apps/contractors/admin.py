from django.contrib import admin

from .models import Contractor


@admin.register(Contractor)
class ContractorAdmin(admin.ModelAdmin):
    list_display = ["agency_name", "agency_code", "contact_person", "is_active"]
    list_filter = ["is_active"]
    search_fields = ["agency_name", "agency_code"]
