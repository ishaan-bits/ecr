"""Consistent API error responses."""
from django.core.exceptions import PermissionDenied, ValidationError
from django.http import Http404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler


def _flatten(detail):
    if isinstance(detail, (list, tuple)):
        return [_flatten(item) for item in detail]
    if isinstance(detail, dict):
        return {key: _flatten(value) for key, value in detail.items()}
    return str(detail)


def api_exception_handler(exc, context):
    if isinstance(exc, ValidationError):
        return Response(
            {"error": "validation_error", "detail": _flatten(exc.message_dict if hasattr(exc, "message_dict") else exc.messages)},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if isinstance(exc, PermissionDenied):
        return Response(
            {"error": "permission_denied", "detail": str(exc) or "Permission denied."},
            status=status.HTTP_403_FORBIDDEN,
        )
    if isinstance(exc, Http404):
        return Response(
            {"error": "not_found", "detail": "The requested record was not found."},
            status=status.HTTP_404_NOT_FOUND,
        )

    response = exception_handler(exc, context)
    if response is None:
        return None

    if isinstance(response.data, dict) and "detail" in response.data and len(response.data) == 1:
        payload = {"error": "error", "detail": _flatten(response.data["detail"])}
    else:
        payload = {"error": "error", "detail": _flatten(response.data)}
    response.data = payload
    return response
