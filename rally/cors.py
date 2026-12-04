"""Allow the GitHub Pages frontend to call this API with bearer tokens (no cookies)."""
import os
from django.http import HttpResponse

ALLOWED = {o.strip() for o in os.environ.get('RALLY_CORS_ORIGINS', 'https://willcoded0.github.io').split(',') if o.strip()}


class PagesCorsMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        origin = request.headers.get('Origin')
        is_api = request.path.startswith('/api/')
        if is_api and origin in ALLOWED and request.method == 'OPTIONS':
            response = HttpResponse(status=204)
        else:
            response = self.get_response(request)
        if is_api and origin in ALLOWED:
            response['Access-Control-Allow-Origin'] = origin
            response['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
            response['Access-Control-Allow-Headers'] = 'Authorization, Content-Type'
            response['Access-Control-Max-Age'] = '86400'
            response['Vary'] = 'Origin'
        return response
