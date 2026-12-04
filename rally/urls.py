from django.urls import path, re_path
from league import views
urlpatterns = [path('healthz', views.health), re_path(r'^api/(?P<route>.*)$', views.api), path('', views.index)]
