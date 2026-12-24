"""Default DRF permission: authenticated employees with an active profile.

Deny by default. Views may declare ``required_permission`` (a code or an
action->code mapping) which is checked against the caller's active role
assignments via :mod:`apps.accounts.access`.
"""
from rest_framework.exceptions import NotAuthenticated, PermissionDenied
from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.accounts import access


def private_api_responses(get_response):
    def middleware(request):
        response = get_response(request)
        if request.path.startswith('/api/'):
            response['Cache-Control'] = 'private, no-store'
        return response
    return middleware


def view_permission_code(view, request):
    """Resolve the permission code a view requires for this request, if any."""
    mapping = getattr(view, "required_permission", None)
    if mapping is None:
        return None
    if isinstance(mapping, dict):
        action = getattr(view, "action", None) or request.method.lower()
        return mapping.get(action, mapping.get("default"))
    return mapping


class SessionRequiredPermission(BasePermission):
    message = "Authentication required."

    def has_permission(self, request, view):
        user = request.user
        if user is None or not user.is_authenticated:
            raise NotAuthenticated("Authentication required.")
        profile = access.profile_of(user)
        if profile is None or not profile.is_active:
            raise PermissionDenied(
                "This account has no active employee profile. Contact your system administrator."
            )
        if profile.must_change_password:
            raise PermissionDenied('Change your temporary password before continuing.')
        from apps.accounts.views import resolve_active_assignment

        assignment = resolve_active_assignment(request, profile)
        if assignment is None:
            raise PermissionDenied('No active assignment. Contact your administrator.')
        profile._request_grants = [assignment]
        code = view_permission_code(view, request)
        if code and not access.can_any(profile, code):
            raise PermissionDenied("You do not have permission to perform this action.")
        return True


# Backwards-compatible alias (older settings/imports referenced this name).
DemoAwareDefaultPermission = SessionRequiredPermission


class IsAuthenticatedReadOnly(BasePermission):
    """Authenticated read; writes require an explicit permission code."""

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            raise NotAuthenticated("Authentication required.")
        if request.method in SAFE_METHODS:
            return True
        code = view_permission_code(view, request)
        profile = access.profile_of(request.user)
        if code:
            return access.can_any(profile, code)
        return False
