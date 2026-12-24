from django.contrib import admin

from .models import ApplicationRole, RolePermission


class PermissionInline(admin.TabularInline):
    model = RolePermission
    extra = 0


@admin.register(ApplicationRole)
class RoleAdmin(admin.ModelAdmin):
    list_display = ('name', 'code', 'is_active')
    readonly_fields = ('code',)
    inlines = [PermissionInline]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return request.user.is_superuser and (not obj or obj.code != 'system_admin')
