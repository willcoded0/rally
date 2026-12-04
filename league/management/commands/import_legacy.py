import json
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from league.models import League, Organizer
from league.store import persist
class Command(BaseCommand):
    help = 'Import legacy JSON once, preserving IDs, tokens, join codes and password hashes.'
    def add_arguments(self, parser): parser.add_argument('file')
    @transaction.atomic
    def handle(self, *args, **opts):
        if League.objects.exists() or Organizer.objects.exists(): raise CommandError('Database is not empty. Refusing to overwrite data.')
        with open(opts['file']) as f: db = json.load(f)
        for a in db['admins']:
            a['password'] = f"node_scrypt${a['salt']}${a['hash']}"
        persist(db)
        self.stdout.write(self.style.SUCCESS(f"Imported {len(db['admins'])} organizers, {len(db['leagues'])} divisions, {len(db['sessions'])} tokens"))
