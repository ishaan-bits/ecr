from django.urls import path

from . import excel_views, views

urlpatterns = [
    path("reports/daily/", views.daily_report_list, name="daily-report-list"),
    path("reports/daily/prepare/", views.daily_report_prepare, name="daily-report-prepare"),
    path("reports/daily/<int:pk>/", views.daily_report_detail, name="daily-report-detail"),
    path("reports/daily/<int:pk>/submit/", views.daily_report_transition, {"target": "submit"}, name="daily-report-submit"),
    path("reports/daily/<int:pk>/review/", views.daily_report_transition, {"target": "review"}, name="daily-report-review"),
    path("reports/daily/<int:pk>/approve/", views.daily_report_transition, {"target": "approve"}, name="daily-report-approve"),
    path("reports/daily/<int:pk>/return/", views.daily_report_transition, {"target": "return"}, name="daily-report-return"),
    path("reports/daily/<int:pk>/reopen/", views.daily_report_transition, {"target": "reopen"}, name="daily-report-reopen"),
    path("reports/excel/", excel_views.excel_history, name="excel-import-history"),
    path("reports/excel/preview/", excel_views.excel_preview, name="excel-import-preview"),
    path("reports/excel/<int:batch_id>/", excel_views.excel_batch_detail, name="excel-import-detail"),
    path("reports/excel/<int:batch_id>/confirm/", excel_views.excel_confirm, name="excel-import-confirm"),
    path("reports/weekly/", views.weekly_report, name="weekly-report"),
    path("reports/weekly/export/", views.weekly_report_export, name="weekly-report-export"),
    path("reports/templates/", views.reporting_templates, name="reporting-templates"),
]
