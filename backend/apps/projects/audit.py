"""Lightweight activity history helper."""
from apps.projects.models import AuditEntry


def actor_label(request):
    user = getattr(request, "user", None)
    if user is not None and user.is_authenticated:
        profile = getattr(user, "employee_profile", None)
        if profile is not None:
            return profile.display_name
        return user.get_full_name() or user.username
    return "Demonstration user (anonymous)"


def log_audit(request, *, project=None, entity_type="", entity_id="", action="", summary=""):
    try:
        AuditEntry.objects.create(
            project=project,
            entity_type=entity_type,
            entity_id=str(entity_id or ""),
            action=action,
            summary=summary[:500],
            actor=actor_label(request),
        )
    except Exception:  # pragma: no cover - history must never break a request
        return None
