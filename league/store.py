from .models import Organizer, AccessToken, Venue, League

def load():
    return {'admins': [{'id': x.id, 'username': x.username, 'role': x.role, 'password': x.password} for x in Organizer.objects.order_by('date_joined')],
            'sessions': {x.key: x.data for x in AccessToken.objects.all()},
            'locations': [x.data for x in Venue.objects.all()], 'leagues': [x.data for x in League.objects.all()]}

def persist(db):
    # Called within an IMMEDIATE SQLite transaction: serializes writers across WSGI workers.
    for model, values, key in [(League, db['leagues'], 'id'), (Venue, db['locations'], 'id')]:
        ids = [v[key] for v in values]
        model.objects.exclude(pk__in=ids).delete()
        existing = {x.pk: x.data for x in model.objects.filter(pk__in=ids)}
        for v in values:
            if existing.get(v[key]) != v: model.objects.update_or_create(pk=v[key], defaults={'data': v})
    Organizer.objects.exclude(pk__in=[x['id'] for x in db['admins']]).delete()
    for x in db['admins']:
        Organizer.objects.update_or_create(pk=x['id'], defaults={'username': x['username'], 'role': x['role'], 'password': x['password'], 'is_staff': True})
    AccessToken.objects.exclude(pk__in=db['sessions']).delete()
    existing = dict(AccessToken.objects.values_list('key', 'data'))
    for k, v in db['sessions'].items():
        if existing.get(k) != v: AccessToken.objects.update_or_create(pk=k, defaults={'data': v})
