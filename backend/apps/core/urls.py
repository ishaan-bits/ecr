from django.urls import path

from .views import health, options

urlpatterns = [
    path("health/", health, name="api-health"),
    path("settings/options/", options, name="api-settings-options"),
]
