import secrets
from django.db import models
from django.contrib.auth.models import AbstractUser

def new_id(): return secrets.token_hex(6)
class Organizer(AbstractUser):
    id = models.CharField(primary_key=True, max_length=24, default=new_id, editable=False)
    role = models.CharField(max_length=12, default='co-admin')
class AccessToken(models.Model):
    key = models.CharField(primary_key=True, max_length=64)
    data = models.JSONField(default=dict)
class Venue(models.Model):
    id = models.CharField(primary_key=True, max_length=24, default=new_id)
    data = models.JSONField(default=dict)
class League(models.Model):
    id = models.CharField(primary_key=True, max_length=24, default=new_id)
    # The aggregate retains the established match/season schema losslessly. One ORM row per division.
    data = models.JSONField(default=dict)
