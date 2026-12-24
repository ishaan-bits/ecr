"""Session authentication endpoints.

Uses Django's built-in session authentication with HttpOnly cookies.
No tokens are stored in browser storage. Login is throttled with a simple
cache-based attempt counter and protected against login CSRF.
"""
import hashlib

from django.conf import settings
from django.db import transaction
from django.contrib.auth import login as django_login
from django.contrib.auth import logout as django_logout
from django.contrib.auth import update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.cache import cache
from django.core.exceptions import ValidationError as DjangoValidationError
from django.middleware.csrf import CsrfViewMiddleware, get_token
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, Throttled
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from apps.accounts import access
from apps.accounts.models import ProjectAssignment
from apps.accounts.permissions import PERMISSION_LABELS
from apps.accounts.roles import ROLE_LABELS
from apps.projects.audit import log_audit

from .serializers import LoginSerializer, ProfileSerializer

# ---------------------------------------------------------------------------
# Login attempt throttling (cache based; suitable for a single-process demo).
# ---------------------------------------------------------------------------
LOGIN_THROTTLE_WINDOW = 300  # seconds
LOGIN_THROTTLE_LIMIT = 10


def _throttle_key(ip: str, username: str) -> str:
    safe_ip = (ip or "unknown")[:40]
    safe_user = hashlib.sha256(username.strip().casefold().encode()).hexdigest()
    return f"ecr-login-throttle:{safe_ip}:{safe_user}"


def _check_login_throttle(ip, username):
    attempts = cache.get(_throttle_key(ip, username), 0)
    if attempts >= LOGIN_THROTTLE_LIMIT:
        raise Throttled(
            detail="Too many sign-in attempts. Wait a few minutes and try again."
        )


def _record_login_failure(ip, username):
    key = _throttle_key(ip, username)
    cache.set(key, cache.get(key, 0) + 1, LOGIN_THROTTLE_WINDOW)


def _clear_login_throttle(ip, username):
    cache.delete(_throttle_key(ip, username))


def _client_ip(request):
    return request.META.get("REMOTE_ADDR", "")


# ---------------------------------------------------------------------------
# Login CSRF protection for the (csrf-exempt) DRF login endpoint.
# ---------------------------------------------------------------------------
class _LoginCsrfCheck(CsrfViewMiddleware):
    def _reject(self, request, reason):
        from django.http import HttpResponseForbidden

        return HttpResponseForbidden("CSRF verification failed.")


def _login_csrf_ok(request) -> bool:
    try:
        return _LoginCsrfCheck(lambda r: None).process_view(request, None, (), {}) is None
    except Exception:  # pragma: no cover - fail closed
        return False


# ---------------------------------------------------------------------------
# Session / workspace payload helpers
# ---------------------------------------------------------------------------
def _division_of(profile):
    """Best-effort division for a profile (its unit or its section's parent)."""
    unit = getattr(profile, "unit", None)
    if unit is not None and unit.unit_type == "division":
        return unit
    if unit is not None and unit.unit_type == "headquarters":
        node = unit
        # Headquarters staff with a section under a division.
        section = getattr(profile, "section", None)
        if section is not None:
            node = section
            while node is not None:
                if node.unit_type == "division":
                    return node
                node = node.parent
        return None
    section = getattr(profile, "section", None)
    node = section or unit
    while node is not None:
        if node.unit_type == "division":
            return node
        node = node.parent
    return unit if unit is not None and unit.unit_type == "division" else None


def _unit_payload(unit):
    if unit is None:
        return None
    return {"id": unit.id, "name": unit.name, "code": unit.code, "unit_type": unit.unit_type}


def _assignment_payload(assignment):
    return {
        "id": assignment.id,
        "role": {"code": assignment.role.code, "name": assignment.role.name},
        "role_code": assignment.role.code,
        "role_label": ROLE_LABELS.get(assignment.role.code, assignment.role.name),
        "scope_type": assignment.scope_type,
        "scope_label": assignment.get_scope_type_display(),
        "unit": _unit_payload(assignment.unit),
        "project": (
            {
                "id": assignment.project_id,
                "project_code": assignment.project.project_code,
                "project_name": assignment.project.project_name,
            }
            if assignment.project_id and assignment.project is not None
            else None
        ),
        "start_date": assignment.start_date.isoformat() if assignment.start_date else None,
        "end_date": assignment.end_date.isoformat() if assignment.end_date else None,
        "is_primary": assignment.is_primary,
        "is_active": assignment.is_active,
        "is_current": assignment.is_current,
    }


def resolve_active_assignment(request, profile):
    """Active assignment for this session: explicit choice, else primary."""
    assignments = list(access.active_assignments(profile))
    if not assignments:
        return None
    session_id = None
    if request is not None:
        session_id = request.session.get("active_assignment_id")
    if session_id:
        for assignment in assignments:
            if assignment.id == session_id:
                return assignment
    for assignment in assignments:
        if assignment.is_primary:
            return assignment
    return assignments[0]


def _workspace_and_destination(profile, assignment):
    """Resolve the caller's workspace type and default route."""
    from apps.accounts.roles import ROLE_ADMIN, ROLE_HQ_EXECUTIVE, ROLE_HQ_OFFICER

    if assignment is None or not access.effective_codes(assignment):
        return ({'type': 'none', 'label': 'No active assignment'}, '/unauthorized')
    if assignment is not None:
        role_code = assignment.role.code
        scope = assignment.scope_type
        codes = access.effective_codes(assignment)
        if role_code == ROLE_ADMIN:
            # Pure administrative assignment: no operational dashboard scope.
            return (
                {"type": "administration", "label": "Administration"},
                "/portal/administration",
            )
        if "dashboard.view_zone" in codes and scope == "zone":
            if role_code in (ROLE_HQ_EXECUTIVE, ROLE_HQ_OFFICER) or access.can_any(
                profile, "projects.view"
            ):
                # Zone-scoped operational role -> headquarters overview.
                if role_code != ROLE_ADMIN:
                    return (
                        {"type": "headquarters", "label": "Headquarters Overview"},
                        "/portal/headquarters",
                    )
        # Division-scoped dashboard.
        if assignment.unit_id and scope in ("division", "section", "organisational_unit"):
            unit = assignment.unit
            division = None
            if unit is not None:
                if unit.unit_type == "division":
                    division = unit
                else:
                    node = unit
                    while node is not None:
                        if node.unit_type == "division":
                            division = node
                            break
                        node = node.parent
            if division is not None and "dashboard.view_division" in codes and scope != 'section':
                return (
                    {
                        "type": "division",
                        "label": f"{division.name}",
                        "division_id": division.id,
                        "division_name": division.name,
                        "division_code": division.code,
                    },
                    f"/portal/divisions/{division.id}",
                )
        if role_code == 'project_officer' and scope != 'project':
            label = 'Section Overview' if scope == 'section' else 'Project Supervision'
            return ({'type': 'supervision', 'label': label}, '/portal/my-workspace')
        if scope == "project" and assignment.project_id:
            project = assignment.project
            return (
                {
                    "type": "supervision" if role_code == 'project_officer' else "personal",
                    "label": "Project Supervision" if role_code == 'project_officer' else "My Workspace",
                    "project_id": project.id,
                    "project_code": project.project_code,
                    "project_name": project.project_name,
                    "division_id": project.division_id,
                    "division_name": project.division.name if project.division else None,
                    "division_code": project.division.code if project.division else None,
                },
                "/portal/my-workspace",
            )
        if scope in ("assigned_records", "own_records", "none", "zone"):
            return ({"type": "personal", "label": "My Workspace"}, "/portal/my-workspace")

    return ({"type": "personal", "label": "My Workspace"}, "/portal/my-workspace")


def _active_permissions(profile, assignment):
    return sorted(access.effective_codes(assignment))


def _user_payload(user, profile):
    data = ProfileSerializer(profile).data
    data["username"] = user.username
    data['project_assignments'] = list(access.current(ProjectAssignment.objects.filter(
        profile=profile)).values('project_id', 'project__project_code', 'responsibility'))
    data["is_staff"] = user.is_active and user.is_staff
    data["last_login"] = (
        user.last_login.isoformat() if user.last_login else None
    )
    return data


def me_payload(request, user):
    """Full structured representation of the authenticated employee."""
    profile = access.profile_of(user)
    if profile is None:
        return {
            "authenticated": True,
            "user": None,
            "role": None,
            "role_label": "",
            "assignments": [],
            "active_assignment_id": None,
            "permissions": [],
            "workspace": {"type": "none", "label": "No assignment"},
            "default_destination": "/unauthorized",
            "must_change_password": False,
            "session_expires_at": None,
        }

    assignments = list(access.active_assignments(profile))
    assignment = resolve_active_assignment(request, profile)
    workspace, destination = _workspace_and_destination(profile, assignment)
    role_code = assignment.role.code if assignment is not None else None
    expires = None
    try:
        expires = request.session.get_expiry_date().isoformat() if request else None
    except Exception:  # pragma: no cover
        expires = None

    return {
        "authenticated": True,
        "user": _user_payload(user, profile),
        "role": role_code,
        "role_label": ROLE_LABELS.get(role_code or "", role_code or ""),
        "assignments": [_assignment_payload(a) for a in assignments],
        "active_assignment_id": assignment.id if assignment is not None else None,
        "permissions": _active_permissions(profile, assignment),
        "permission_catalog": [
            {"code": code, "label": label}
            for code, label in sorted(PERMISSION_LABELS.items())
        ]
        if 'permissions.manage' in access.effective_codes(assignment)
        else None,
        "workspace": workspace,
        "default_destination": destination,
        "must_change_password": bool(profile.must_change_password),
        "session_expires_at": expires,
        "demo_mode": settings.DEMO_MODE,
    }


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@api_view(["GET"])
@permission_classes([AllowAny])
def csrf(request):
    """Issue/refresh the CSRF cookie and return its token (memory only)."""
    token = get_token(request)
    return Response({"csrfToken": token})


@api_view(["POST"])
@permission_classes([AllowAny])
def login_view(request):
    ip = _client_ip(request)
    username = str(request.data.get("username", "")).strip()

    if not _login_csrf_ok(request):
        return Response(
            {"error": "csrf_failed", "detail": "CSRF verification failed. Refresh and try again."},
            status=status.HTTP_403_FORBIDDEN,
        )

    _check_login_throttle(ip, username)

    serializer = LoginSerializer(data=request.data)
    if not serializer.is_valid():
        _record_login_failure(ip, username)
        log_audit(
            request,
            entity_type="auth",
            action="login_failed",
            summary=f"Sign-in failed (identifier {hashlib.sha256(username.encode()).hexdigest()[:12]})",
        )
        return Response(
            {"error": "invalid_credentials", "detail": "Invalid username or password."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    user = serializer.validated_data["user"]
    profile = getattr(user, "employee_profile", None)
    if profile is None or not profile.is_active:
        _record_login_failure(ip, username)
        log_audit(
            request,
            entity_type="auth",
            action="login_failed",
            summary='Sign-in denied (no active profile)',
        )
        return Response(
            {
                "error": "invalid_credentials",
                "detail": "Invalid username or password.",
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    django_login(request, user)
    _clear_login_throttle(ip, username)
    request.session.cycle_key()  # session fixation defence
    log_audit(
        request,
        entity_type="auth",
        action="login",
        summary=f"Signed in as {profile.display_name}",
    )
    return Response(me_payload(request, user))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):
    user = request.user
    profile = access.profile_of(user)
    actor = profile.display_name if profile is not None else getattr(user, "username", "")
    log_audit(request, entity_type='auth', entity_id=user.pk, action='logout', summary=f'Signed out ({actor})')
    django_logout(request)
    return Response({"detail": "Signed out."})


@api_view(["GET"])
@permission_classes([AllowAny])
def me(request):
    user = getattr(request, "user", None)
    if user and user.is_authenticated and not getattr(access.profile_of(user), 'is_active', False):
        django_logout(request)
        user = None
    if user is None or not user.is_authenticated:
        return Response(
            {
                "authenticated": False,
                "role": None,
                "role_label": "",
                "user": None,
                "assignments": [],
                "permissions": [],
                "workspace": None,
                "default_destination": None,
                "must_change_password": False,
                "demo_mode": settings.DEMO_MODE,
            }
        )
    return Response(me_payload(request, user))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def change_password(request):
    user = request.user
    if not getattr(access.profile_of(user), 'is_active', False):
        raise PermissionDenied()
    current = str(request.data.get("current_password", ""))
    new_password = str(request.data.get("new_password", ""))
    confirm = str(request.data.get("confirm_password", ""))

    if not user.check_password(current):
        return Response(
            {"error": "invalid_credentials", "detail": "Your current password is incorrect."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if current == new_password:
        return Response({'detail': 'Choose a different password.'}, status=400)
    if new_password != confirm:
        return Response(
            {"error": "validation_error", "detail": "New passwords do not match."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    try:
        validate_password(new_password, user=user)
    except DjangoValidationError as exc:
        return Response(
            {"error": "validation_error", "detail": list(exc.messages)},
            status=status.HTTP_400_BAD_REQUEST,
        )
    user.set_password(new_password)
    profile = access.profile_of(user)
    if profile is not None and profile.must_change_password:
        profile.must_change_password = False
        profile.save(update_fields=["must_change_password", "updated_at"])
    user.save(update_fields=["password"])
    update_session_auth_hash(request, user)
    log_audit(
        request,
        entity_type="auth",
        action="password_changed",
        summary=f"Password changed for {user.username}",
    )
    return Response({"detail": "Password updated."})


@api_view(["GET"])
def assignments(request):
    profile = access.profile_of(request.user)
    rows = [_assignment_payload(a) for a in access.active_assignments(profile)]
    return Response({"results": rows})


@api_view(["POST"])
def switch_assignment(request):
    """Switch the active workspace among the caller's OWN assignments."""
    profile = access.profile_of(request.user)
    assignment_id = request.data.get("assignment_id")
    valid = {a.id: a for a in access.active_assignments(profile)}
    if type(assignment_id) is not int or assignment_id not in valid:
        return Response(
            {"error": "not_found", "detail": "Assignment not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    request.session["active_assignment_id"] = assignment_id
    return Response(me_payload(request, request.user))


@api_view(["GET"])
def permissions(request):
    profile = access.profile_of(request.user)
    assignment = resolve_active_assignment(request, profile)
    codes = _active_permissions(profile, assignment)
    return Response(
        {
            "assignment_id": assignment.id if assignment else None,
            "codes": codes,
            "labels": {code: PERMISSION_LABELS.get(code, code) for code in codes},
        }
    )
