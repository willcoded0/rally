import getpass
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from league.models import Organizer, AccessToken
class Command(BaseCommand):
    help = 'Create/reset an organizer. Omit password to use a hidden prompt.'
    def add_arguments(self, p):
        p.add_argument('username'); p.add_argument('password', nargs='?')
    @transaction.atomic
    def handle(self, *args, **opts):
        pw = opts['password'] or getpass.getpass('New password: ')
        if len(pw)<6: raise CommandError('Password must have at least 6 characters')
        name = opts['username'].strip().lower()
        if not name: raise CommandError('Username required')
        user = Organizer.objects.filter(username=name).first()
        if not user: user = Organizer(username=name, role='co-admin' if Organizer.objects.exists() else 'admin', is_staff=True)
        user.set_password(pw); user.save()
        AccessToken.objects.filter(data__adminId=user.pk).delete()
        self.stdout.write(self.style.SUCCESS(f'Organizer {name} updated. Previous organizer sessions revoked.'))
