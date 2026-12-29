"""Excel import endpoints: upload → preview → correct → confirm.

Thin HTTP layer over :mod:`apps.reporting.imports.services`. All permission,
jurisdiction, parsing and validation decisions happen in the service layer so
the same rules apply no matter which entry point (wizard or API) is used.

Routes (mounted under ``/api/v1/reports/excel/``):

- ``POST   /preview/``      upload an .xlsx workbook, create a preview batch
- ``GET    /``              import history for the caller
- ``GET    /<id>/``         re-open a batch (live preview or read-only result)
- ``PATCH  /<id>/``         apply corrections / resolutions, re-validate
- ``POST   /<id>/confirm/`` commit the import (idempotent)
- ``DELETE /<id>/``         cancel a batch that was never imported
"""
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.reporting.imports import services
from apps.reporting.imports.services import ImportRejected


def _rejected(exc: ImportRejected) -> Response:
    """Map service rejections to stable HTTP responses."""
    code = (
        status.HTTP_404_NOT_FOUND
        if exc.code in ("not_found", "project_not_found")
        else status.HTTP_400_BAD_REQUEST
    )
    payload = {"error": exc.code, "detail": exc.message}
    if exc.fields:
        payload["fields"] = exc.fields
    return Response(payload, status=code)


@api_view(["POST"])
def excel_preview(request):
    """Upload an .xlsx workbook and return the full preview payload."""
    file = request.FILES.get("file")
    if file is None:
        return Response(
            {
                "error": "missing_file",
                "detail": "Attach an .xlsx Excel workbook to upload.",
            },
            status=status.HTTP_400_BAD_REQUEST,
        )
    project_id = request.data.get("project_id") or None
    if project_id not in (None, ""):
        try:
            project_id = int(project_id)
        except (TypeError, ValueError):
            return Response(
                {"error": "validation_error", "detail": "project_id must be an integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )
    else:
        project_id = None

    try:
        result = services.create_preview(
            user=request.user, file=file, project_id=project_id
        )
    except ImportRejected as exc:
        return _rejected(exc)
    return Response(result, status=status.HTTP_201_CREATED)


@api_view(["GET"])
def excel_history(request):
    """Import batches the caller may see (own uploads, or scoped history)."""
    try:
        limit = int(request.query_params.get("limit") or 50)
    except (TypeError, ValueError):
        limit = 50
    try:
        rows = services.import_history(user=request.user, limit=limit)
    except ImportRejected as exc:
        return _rejected(exc)
    return Response({"results": rows})


@api_view(["GET", "PATCH", "DELETE"])
def excel_batch_detail(request, batch_id):
    if request.method == "GET":
        try:
            return Response(services.get_import(user=request.user, batch_id=batch_id))
        except ImportRejected as exc:
            return _rejected(exc)

    if request.method == "DELETE":
        try:
            return Response(services.cancel_import(user=request.user, batch_id=batch_id))
        except ImportRejected as exc:
            return _rejected(exc)

    # PATCH: apply corrections/resolutions and return the rebuilt preview.
    corrections = request.data if isinstance(request.data, dict) else None
    if corrections is None:
        return Response(
            {"error": "validation_error", "detail": "Corrections payload expected."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    try:
        result = services.update_preview(
            user=request.user, batch_id=batch_id, corrections_in=corrections
        )
    except ImportRejected as exc:
        return _rejected(exc)
    return Response(result)


@api_view(["POST"])
def excel_confirm(request, batch_id):
    """Commit the import; repeated calls return the stored outcome."""
    options = request.data if isinstance(request.data, dict) else {}
    try:
        result = services.confirm_import(
            user=request.user, batch_id=batch_id, options=options
        )
    except ImportRejected as exc:
        return _rejected(exc)
    return Response(result, status=status.HTTP_200_OK)
