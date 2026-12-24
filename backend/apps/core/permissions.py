"""Role-aware permission classes.

Software roles are stored on the employee profile. When DEMO_MODE is enabled
anonymous users get read-only access so the prototype can be explored without
signing in; every write requires an authenticated session.
"""
from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.accounts.roles import ROLE_VIEWER, role_of


class DemoAwareDefaultPermission(BasePermission):
    message = "You do not have permission to perform this action."

    def has_permission(self, request, view):
        role = role_of(request)
        if role is None:
            # No authenticated profile and demo mode disabled.
            return False
        if request.method in SAFE_METHODS:
            return True
        # Writes always require a real authenticated identity.
        if not request.user or not request.user.is_authenticated:
            return False
        if role == ROLE_VIEWER:
            return False
        if request.user.is_staff and role == "system_admin":
            return True
        return True
