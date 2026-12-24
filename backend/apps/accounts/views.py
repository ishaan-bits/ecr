from django.conf import settings
from django.contrib.auth import login, logout
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from apps.accounts.roles import ROLE_LABELS, role_of

from .serializers import LoginSerializer, ProfileSerializer


def _payload_for(user, profile):
    token, _ = Token.objects.get_or_create(user=user)
    data = ProfileSerializer(profile).data if profile else None
    return {
        "token": token.key,
        "user": data,
        "roles": [{"value": value, "label": label} for value, label in ROLE_LABELS.items()],
    }


@api_view(["POST"])
@permission_classes([AllowAny])
def login_view(request):
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.validated_data["user"]
    profile = getattr(user, "employee_profile", None)
    if profile is None or not profile.is_active:
        return Response(
            {"error": "profile_missing", "detail": "No active employee profile is linked to this account."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    login(request, user)
    return Response(_payload_for(user, profile))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):
    Token.objects.filter(user=request.user).delete()
    logout(request)
    return Response({"detail": "Signed out."})


@api_view(["GET"])
@permission_classes([AllowAny])
def me(request):
    user = getattr(request, "user", None)
    profile = getattr(user, "employee_profile", None) if user and user.is_authenticated else None
    if profile is None:
        return Response(
            {
                "authenticated": False,
                "role": role_of(request),
                "role_label": ROLE_LABELS.get(role_of(request), ""),
                "user": None,
                "demo_mode": settings.DEMO_MODE,
                "demo_role_switching": settings.DEMO_ROLE_SWITCHING,
                "roles": [{"value": v, "label": l} for v, l in ROLE_LABELS.items()],
            }
        )
    return Response(
        {
            "authenticated": True,
            "role": profile.role,
            "role_label": ROLE_LABELS.get(profile.role, profile.role),
            "user": ProfileSerializer(profile).data,
            "demo_mode": settings.DEMO_MODE,
            "demo_role_switching": settings.DEMO_ROLE_SWITCHING,
            "roles": [{"value": v, "label": l} for v, l in ROLE_LABELS.items()],
        }
    )


@api_view(["POST"])
@permission_classes([AllowAny])
def switch_role(request):
    """DEVELOPMENT-ONLY demonstration role switcher.

    Signs the caller in as one of the seeded demonstration accounts so that
    officers can see how the interface behaves for different roles. This is
    not a production authentication mechanism.
    """
    if not settings.DEMO_ROLE_SWITCHING:
        return Response(
            {"error": "disabled", "detail": "Demo role switching is disabled."},
            status=status.HTTP_403_FORBIDDEN,
        )
    from django.contrib.auth import get_user_model

    username = str(request.data.get("username", "")).strip()
    if not username:
        return Response(
            {"error": "missing_username", "detail": "A demonstration username is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    User = get_user_model()
    try:
        user = User.objects.get(username=username, is_active=True)
    except User.DoesNotExist:
        return Response(
            {"error": "not_found", "detail": "Demonstration account not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    if not user.check_password(request.data.get("password", "demo123")):
        return Response(
            {"error": "invalid_credentials", "detail": "Invalid demonstration credentials."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    profile = getattr(user, "employee_profile", None)
    if profile is None:
        return Response(
            {"error": "profile_missing", "detail": "No employee profile for this account."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    login(request, user)
    return Response(_payload_for(user, profile))
