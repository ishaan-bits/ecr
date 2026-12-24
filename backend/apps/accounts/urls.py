from django.urls import path

from . import views

urlpatterns = [
    path("csrf/", views.csrf, name="api-csrf"),
    path("login/", views.login_view, name="api-login"),
    path("logout/", views.logout_view, name="api-logout"),
    path("me/", views.me, name="api-me"),
    path("change-password/", views.change_password, name="api-change-password"),
    path("assignments/", views.assignments, name="api-assignments"),
    path("switch-assignment/", views.switch_assignment, name="api-switch-assignment"),
    path("permissions/", views.permissions, name="api-permissions"),
]
