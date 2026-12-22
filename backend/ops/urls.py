from django.urls import path

from . import views

urlpatterns = [
    path("overview/", views.overview),
    path("mediators/", views.mediators),
    path("mediators/<str:pk>/", views.mediator_action),
    path("cases/", views.cases),
    path("cases/<uuid:pk>/", views.case_detail),
    path("payouts/", views.payouts),
    path("payouts/<int:pk>/", views.payout_paid),
    path("users/", views.users),
    path("users/<int:pk>/", views.user_block),
]
