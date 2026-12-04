import json
from django.test import TestCase
from .models import League


class ScheduleSettingsTests(TestCase):
    def call(self, path, body=None, method='get', token=None):
        return getattr(self.client, method)('/api/' + path, data=json.dumps(body or {}) if method != 'get' else None,
            content_type='application/json', HTTP_AUTHORIZATION='Bearer ' + (token or self.token))

    def setUp(self):
        self.token = ''
        self.token = self.call('setup', {'username': 'organizer', 'password': 'secret123'}, 'post').json()['token']
        self.id = self.call('leagues', {'teamNames': ['A', 'B', 'C', 'D'], 'courts': 2}, 'post').json()['id']
        self.path = 'leagues/' + self.id
        self.call(self.path + '/schedule', {}, 'post')

    def test_settings_only_preserve_schedule_and_pending_survives_reload(self):
        before = self.call(self.path).json()['sessions']
        result = self.call(self.path, {'gamesPerSession': '8'}, 'put').json()
        self.assertTrue(result['scheduleChanged'])
        self.assertTrue(result['scheduleNeedsRebuild'])
        self.assertEqual(self.call(self.path).json()['sessions'], before)
        self.assertTrue(self.call(self.path).json()['scheduleNeedsRebuild'])
        result = self.call(self.path, {'gamesPerSession': 8, 'name': 'Renamed'}, 'put').json()
        self.assertFalse(result['scheduleChanged'])
        self.assertTrue(result['scheduleNeedsRebuild'])

    def test_normalized_noop_and_unrelated_settings_do_not_require_rebuild(self):
        current = self.call(self.path).json()
        result = self.call(self.path, {'courts': str(current['courts']), 'name': 'Changed', 'lockHours': 168}, 'put').json()
        self.assertFalse(result['scheduleChanged'])
        self.assertFalse(result['scheduleNeedsRebuild'])

    def test_only_full_rebuild_clears_pending_and_applies_game_count(self):
        self.call(self.path, {'gamesPerSession': 8}, 'put')
        self.call(self.path + '/schedule', {'replace': False, 'count': 1}, 'post')
        self.assertTrue(self.call(self.path).json()['scheduleNeedsRebuild'])
        self.call(self.path + '/schedule', {}, 'post')
        current = self.call(self.path).json()
        self.assertFalse(current['scheduleNeedsRebuild'])
        self.assertEqual(len(current['sessions'][0]['matches']), 8)
        self.assertEqual(len({m['round'] for m in current['sessions'][0]['matches']}), 4)

    def test_failed_rebuild_preserves_pending_and_existing_results(self):
        self.call(self.path, {'gamesPerSession': 8}, 'put')
        league = League.objects.get(pk=self.id)
        league.data['teams'] = []
        league.save()
        before = self.call(self.path).json()['sessions']
        self.assertEqual(self.call(self.path + '/schedule', {}, 'post').status_code, 400)
        current = self.call(self.path).json()
        self.assertTrue(current['scheduleNeedsRebuild'])
        self.assertEqual(current['sessions'], before)
