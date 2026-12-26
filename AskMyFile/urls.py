from django.contrib import admin
from django.urls import include, path
from django.conf import settings
from django.conf.urls.static import static

urlpatterns = [
    path("admin/",        admin.site.urls),
    path("",              include("core.urls")),
    path("accounts/",     include("accounts.urls")),
    path("shares/",       include("shares.urls")),
    path("billing/",      include("billing.urls")),
    path("admin-panel/",  include("admin_panel.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

# Custom interactive soft-void error pages (Video 3)
handler400 = "core.views.error_400"
handler403 = "core.views.error_403"
handler404 = "core.views.error_404"
handler500 = "core.views.error_500"
