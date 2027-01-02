"""Normalise demonstration ``submitted_at`` timestamps.

The demonstration seed originally stamped every submitted/reviewed report
with ``timezone.now()``, which made all queue ages read "seconds old" no
matter which day the report belongs to. This command rewrites those rows to
18:00 on the report's own reporting date (Asia/Kolkata) — the convention the
seed now applies to newly created rows.

Dry run by default; pass ``--apply`` to write. Only rows flagged
``is_demo_data`` are ever touched, and the operation is idempotent: once a
row's local date matches its reporting date it is no longer selected.

Run with:  python manage.py normalize_demo_timestamps
Apply with: python manage.py normalize_demo_timestamps --apply
"""
from __future__ import annotations

from datetime import datetime, time

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.reporting.models import DailyProgressReport


class Command(BaseCommand):
    help = (
        "Normalise demo report submitted_at timestamps to 18:00 on the "
        "reporting date (dry run by default; use --apply to write)."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--apply",
            action="store_true",
            help="Write the corrections (without this flag nothing is changed).",
        )

    def _mismatched(self):
        rows = DailyProgressReport.objects.filter(
            is_demo_data=True, submitted_at__isnull=False
        ).only("id", "reporting_date", "submitted_at")
        mismatched = []
        for report in rows:
            # localtime() converts to Asia/Kolkata before taking the date so
            # the comparison uses the same calendar day the seed writes.
            if timezone.localtime(report.submitted_at).date() != report.reporting_date:
                mismatched.append(report)
        return mismatched

    def handle(self, *args, **options):
        apply_changes = options["apply"]
        mismatched = self._mismatched()
        if not mismatched:
            self.stdout.write("No demo report timestamps need normalising.")
            return

        if not apply_changes:
            self.stdout.write(
                self.style.WARNING(
                    f"Dry run only - {len(mismatched)} demo report(s) would change. "
                    "Re-run with --apply to write."
                )
            )
            for report in mismatched[:10]:
                self.stdout.write(
                    f"  report #{report.id} ({report.reporting_date}): "
                    f"{timezone.localtime(report.submitted_at).isoformat()}"
                )
            if len(mismatched) > 10:
                self.stdout.write(f"  ... and {len(mismatched) - 10} more")
            return

        with transaction.atomic():
            for report in mismatched:
                normalised = timezone.make_aware(
                    datetime.combine(report.reporting_date, time(18, 0))
                )
                DailyProgressReport.objects.filter(pk=report.pk).update(
                    submitted_at=normalised
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Normalised {len(mismatched)} demo report timestamp(s)."
            )
        )
