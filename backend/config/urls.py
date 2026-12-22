import os

from django.conf import settings
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path, re_path
from django.views.generic import RedirectView


def health(request):
    return JsonResponse({"ok": True, "ai": bool(settings.GEMINI_API_KEYS)})


admin.site.site_header = "Murosa boshqaruvi"
admin.site.site_title = "Murosa"
admin.site.index_title = "Platformani boshqarish"

urlpatterns = [
    re_path(r"^api/health/?$", health),
    path("api/auth/", include("accounts.urls")),
    path("api/", include("cases.urls")),
    path("api/", include("mediators.urls")),
    path("api/stats/", include("stats.urls")),
    path("api/ai/", include("ai.urls")),
    path("api/rooms/", include("rooms.urls")),
    path("api/demo/", include("demo.urls")),
    path("api/admin/", include("ops.urls")),
]
# Django's own admin is a technical tool with a public login page: off unless DJANGO_ADMIN=1 (operators use /boshqaruv).
if os.environ.get("DJANGO_ADMIN") == "1":
    urlpatterns.append(path("admin/", admin.site.urls))
else:
    urlpatterns.append(re_path(r"^admin(/.*)?$", RedirectView.as_view(url="/boshqaruv")))
