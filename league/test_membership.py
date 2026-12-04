import copy
import json
from unittest.mock import patch
from django.test import TestCase
from .models import AccessToken, League


class MembershipCorrectionTests(TestCase):
    def request(self, path, body=None, token=None, method='get'):
        return getattr(self.client, method)('/api/' + path, data=json.dumps(body or {}) if method != 'get' else None,
                                          content_type='application/json', **({'HTTP_AUTHORIZATION': 'Bearer ' + token} if token else {}))

    def setUp(self):
        self.admin = self.request('setup', {'username': 'organizer', 'password': 'secret123'}, method='post').json()['token']
        self.lid = self.request('leagues', {'teamNames': ['A', 'B', 'C', 'D'], 'numSessions': 2}, self.admin, 'post').json()['id']
        self.request('leagues/' + self.lid + '/schedule', {}, self.admin, 'post')
        self.league = self.request('leagues/' + self.lid, token=self.admin).json()
        joined = self.request('join/' + self.league['joinCode'], {'name': 'Amy', 'role': 'player', 'entityId': self.league['teams'][0]['id']}, method='post').json()
        self.token = joined['token']
        self.mid = self.request('leagues/' + self.lid, token=self.token).json()['me']['id']
        self.path = 'leagues/' + self.lid + '/membership'

    def data(self):
        return League.objects.get(pk=self.lid).data

    def put(self, body, token=None):
        return self.request(self.path, body, token or self.token, 'put')

    def test_switch_team_keeps_membership_token_scores_and_schedule(self):
        before = self.data()
        old, target = before['teams'][:2]
        match = next(m for m in before['sessions'][0]['matches'] if old['id'] in m['a'] + m['b'])
        self.request('leagues/' + self.lid + '/score', {'matchId': match['id'], 'scoreA': 11, 'scoreB': 7}, self.token, 'post')
        before = self.data()
        tokens = AccessToken.objects.count()
        response = self.put({'role': 'player', 'entityId': target['id']})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['id'], self.mid)
        after = self.data()
        self.assertEqual(after['sessions'], before['sessions'])
        self.assertEqual(after['bracket'], before['bracket'])
        self.assertEqual(AccessToken.objects.count(), tokens)
        self.assertEqual(len(after['members']), 1)
        self.assertEqual(after['members'][0]['token'], self.token)
        self.assertNotIn('Amy', after['teams'][0]['players'])
        self.assertIn('Amy', after['teams'][1]['players'])
        self.assertEqual(after['members'][0]['membershipHistory'][-1]['from']['entityId'], old['id'])
        self.assertNotIn('token', response.content.decode())

    def test_corrected_scoring_permissions_apply_immediately(self):
        before = self.data()
        old = before['teams'][0]['id']
        target = before['teams'][2]['id']
        old_only = next(m for m in before['sessions'][0]['matches'] if old in m['a'] + m['b'] and target not in m['a'] + m['b'])
        own = next(m for m in before['sessions'][0]['matches'] if target in m['a'] + m['b'])
        self.assertEqual(self.put({'role': 'player', 'entityId': target}).status_code, 200)
        for game, expected in [(old_only, 403), (own, 200)]:
            self.assertEqual(self.request('leagues/' + self.lid + '/score', {'matchId': game['id'], 'scoreA': 11, 'scoreB': 4}, self.token, 'post').status_code, expected)

    def test_spectator_clears_responses_and_returning_player_does_not_reclaim_seat(self):
        se = self.data()['sessions'][0]
        rsvp = 'leagues/' + self.lid + '/sessions/' + se['id'] + '/rsvp'
        self.assertEqual(self.request(rsvp, {'status': 'going'}, self.token, 'put').status_code, 200)
        self.assertEqual(self.put({'role': 'spectator'}).status_code, 200)
        self.assertIsNone(self.data()['members'][0]['entityId'])
        self.assertNotIn(self.mid, self.data()['sessions'][0].get('rsvps', {}))
        self.assertEqual(self.request(rsvp, {'status': 'going'}, self.token, 'put').status_code, 403)
        self.assertEqual(self.put({'role': 'player', 'entityId': self.league['teams'][0]['id']}).status_code, 200)
        self.assertIsNone(self.request('leagues/' + self.lid, token=self.token).json()['sessions'][0]['attendance']['mine'])

    def test_switch_team_keeps_persons_attendance(self):
        se = self.data()['sessions'][0]
        self.request('leagues/' + self.lid + '/sessions/' + se['id'] + '/rsvp', {'status': 'going'}, self.token, 'put')
        before = copy.deepcopy(self.data()['sessions'])
        self.put({'role': 'player', 'entityId': self.league['teams'][1]['id']})
        self.assertEqual(self.data()['sessions'], before)

    def test_rejects_invalid_role_or_entity_without_partial_mutation(self):
        lid = self.request('leagues', {'teamNames': ['Elsewhere', 'Other']}, self.admin, 'post').json()['id']
        elsewhere = self.request('leagues/' + lid, token=self.admin).json()['teams'][0]['id']
        before = self.data()
        for body in [{'role': 'admin'}, {'role': 'player', 'entityId': elsewhere}, {'role': 'player', 'entityId': ''}, {'role': 'player', 'entityId': {'id': 'bad'}}]:
            self.assertEqual(self.put(body).status_code, 400)
            self.assertEqual(self.data(), before)
        self.assertEqual(self.put({'role': 'spectator', 'memberId': 'someone-else'}).status_code, 403)
        self.assertEqual(self.data(), before)

    def test_requires_own_membership_not_admin_or_anonymous_or_sibling(self):
        self.assertEqual(self.request(self.path, {'role': 'spectator'}, method='put').status_code, 403)
        self.assertEqual(self.put({'role': 'spectator'}, self.admin).status_code, 403)
        other = self.request('leagues', {'teamNames': ['Other', 'Else']}, self.admin, 'post').json()['id']
        league = self.request('leagues/' + other, token=self.admin).json()
        other_token = self.request('join/' + league['joinCode'], {'name': 'Bob', 'role': 'spectator'}, method='post').json()['token']
        self.assertEqual(self.put({'role': 'spectator'}, other_token).status_code, 403)
        self.assertEqual(self.request('leagues/' + self.lid + '/members/' + self.mid, {'role': 'spectator'}, self.token, 'put').status_code, 401)

    def test_idempotent_repeated_correction_has_no_duplicate_member_or_history(self):
        body = {'role': 'player', 'entityId': self.league['teams'][1]['id']}
        self.assertEqual(self.put(body).status_code, 200)
        before = self.data()
        self.assertEqual(self.put(body).status_code, 200)
        self.assertEqual(self.data(), before)

    def test_organizer_role_change_also_clears_stale_responses(self):
        se = self.data()['sessions'][0]
        self.request('leagues/' + self.lid + '/sessions/' + se['id'] + '/rsvp', {'status': 'going'}, self.token, 'put')
        self.assertEqual(self.request('leagues/' + self.lid + '/members/' + self.mid, {'role': 'spectator'}, self.admin, 'put').status_code, 200)
        self.assertNotIn(self.mid, self.data()['sessions'][0].get('rsvps', {}))

    def test_removing_member_revokes_access_clears_rsvp_preserves_games(self):
        se = self.data()['sessions'][0]
        self.request('leagues/' + self.lid + '/sessions/' + se['id'] + '/rsvp', {'status': 'going'}, self.token, 'put')
        games = copy.deepcopy(se['matches'])
        self.assertEqual(self.request('leagues/' + self.lid + '/members/' + self.mid, token=self.admin, method='delete').status_code, 200)
        self.assertFalse(AccessToken.objects.filter(pk=self.token).exists())
        self.assertNotIn(self.mid, self.data()['sessions'][0].get('rsvps', {}))
        self.assertEqual(self.data()['sessions'][0]['matches'], games)
        self.assertEqual(self.request('leagues/' + self.lid, token=self.token).status_code, 401)

    def test_scramble_correction_only_reassigns_membership_not_roster_or_games(self):
        lid = self.request('leagues', {'format': 'scramble', 'playerNames': ['Amy', 'Beth', 'Cara', 'Dana']}, self.admin, 'post').json()['id']
        self.request('leagues/' + lid + '/schedule', {}, self.admin, 'post')
        league = self.request('leagues/' + lid, token=self.admin).json()
        token = self.request('join/' + league['joinCode'], {'name': 'Amy', 'role': 'spectator'}, method='post').json()['token']
        before = League.objects.get(pk=lid).data
        response = self.request('leagues/' + lid + '/membership', {'role': 'player', 'entityId': league['players'][0]['id']}, token, 'put')
        self.assertEqual(response.status_code, 200)
        after = League.objects.get(pk=lid).data
        self.assertEqual(before['players'], after['players'])
        self.assertEqual(before['sessions'], after['sessions'])

    def test_status_fast_path_avoids_full_store_and_preserves_auth(self):
        with patch('league.views.store.load', side_effect=AssertionError('status loaded entire database')):
            self.assertEqual(self.request('status', token=self.admin).json()['admin'], 'organizer')
            self.assertIsNone(self.request('status', token=self.token).json()['admin'])
            self.assertIsNone(self.request('status', token='invalid').json()['admin'])
            self.assertFalse(self.request('status').json()['needsSetup'])
