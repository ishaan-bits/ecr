"""Lightweight activity history helper."""
from apps.projects.models import AuditEntry


def actor_label(request):
    user = getattr(request, "user", None)
    if user is not None and user.is_authenticated:
        profile = getattr(user, "employee_profile", None)
        if profile is not None:
            return f'{user.username} [{profile.unit_id or "—"}] · {profile.display_name}'[:150]
        return user.get_full_name() or user.username
    return "Anonymous"


def log_audit(request, *, project=None, entity_type="", entity_id="", action="", summary=""):
    return AuditEntry.objects.create(
        project=project, entity_type=entity_type, entity_id=str(entity_id or ""),
        action=action, summary=' '.join(summary.split())[:500], actor=actor_label(request),
    )
