from django.db import models

from apps.core.models import TimeStampedModel


class Contractor(TimeStampedModel):
    agency_name = models.CharField(max_length=200)
    agency_code = models.CharField(max_length=50, blank=True, default="")
    contact_person = models.CharField(max_length=150, blank=True, default="")
    contact_info = models.CharField(max_length=200, blank=True, default="")
    specialties = models.CharField(max_length=255, blank=True, default="")
    is_active = models.BooleanField(default=True)
    remarks = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["agency_name"]

    def __str__(self):
        return self.agency_name
