from django.db import models


class TimeStampedModel(models.Model):
    """Base model with creation / modification timestamps."""

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class DemoTaggedModel(models.Model):
    """Marks records created by the demonstration seed command."""

    is_demo_data = models.BooleanField(default=False, db_index=True)

    class Meta:
        abstract = True
