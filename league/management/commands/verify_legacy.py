import json
from django.core.management.base import BaseCommand, CommandError
from league.store import load
class Command(BaseCommand):
    help = 'Verify imported data exactly matches the JSON snapshot, including existing tokens and hashes.'
    def add_arguments(self, p): p.add_argument('file')
    def handle(self, *args, **opts):
        with open(opts['file']) as f: old = json.load(f)
        new = load()
        for key in ['leagues', 'locations']:
            if sorted(old[key], key=lambda x:x['id']) != sorted(new[key], key=lambda x:x['id']): raise CommandError(key+' differs')
        if old['sessions'] != new['sessions']: raise CommandError('Login tokens differ')
        for a in old['admins']:
            n = next((x for x in new['admins'] if x['id']==a['id']), None)
            if not n or n['username'] != a['username'] or n['role'] != a['role'] or n['password'] != f"node_scrypt${a['salt']}${a['hash']}": raise CommandError('Organizer differs')
        if len(new['admins']) != len(old['admins']): raise CommandError('Organizer count differs')
        self.stdout.write(self.style.SUCCESS('Exact migration verified: divisions, venues, tokens, IDs and organizer password hashes'))
