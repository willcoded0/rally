import base64, copy, hashlib, io, json, tempfile
from django.test import TestCase, override_settings
from django.core.management import call_command
from django.contrib.auth.hashers import check_password
from .models import Organizer, League
from . import domain as d
from .photos import normalize_photo
from PIL import Image

class MigrationTests(TestCase):
    def test_legacy_password_and_tokens_survive(self):
        salt='abc123'; pw='original-secret'; h=hashlib.scrypt(pw.encode(),salt=salt.encode(),n=16384,r=8,p=1,dklen=64).hex()
        db={'admins':[{'id':'old-admin','username':'sue','role':'admin','salt':salt,'hash':h}], 'sessions':{'kept-token':{'type':'admin','adminId':'old-admin'}}, 'leagues':[], 'locations':[]}
        l=d.new_league(db,{'teamNames':['A','B']}); code=l['joinCode']
        with tempfile.NamedTemporaryFile(mode='w',suffix='.json') as f:
            json.dump(db,f);f.flush();call_command('import_legacy',f.name,stdout=io.StringIO());call_command('verify_legacy',f.name,stdout=io.StringIO())
        self.assertTrue(check_password(pw, Organizer.objects.get().password))
        r=self.client.get('/api/leagues',HTTP_AUTHORIZATION='Bearer kept-token');self.assertEqual(r.status_code,200);self.assertEqual(r.json()[0]['joinCode'],code)
        r=self.client.post('/api/login',data=json.dumps({'username':'sue','password':pw}),content_type='application/json');self.assertEqual(r.status_code,200)
        self.assertTrue(Organizer.objects.get().password.startswith('pbkdf2_sha256$'))

class ProfileTests(TestCase):
    def setUp(self):
        a=self.client.post('/api/setup',data=json.dumps({'username':'sue','password':'secret1'}),content_type='application/json').json()['token'];self.a=a
        self.lid=self.post('/api/leagues',{'teamNames':['A','B']},a).json()['id']
        self.l=self.client.get('/api/leagues/'+self.lid,HTTP_AUTHORIZATION='Bearer '+a).json()
        self.p=self.post('/api/join/'+self.l['joinCode'],{'name':'Amy','role':'player','entityId':self.l['teams'][0]['id']}).json()['token']
    def post(self,path,body,t=None,method='post'):
        return getattr(self.client,method)(path,data=json.dumps(body),content_type='application/json',**({'HTTP_AUTHORIZATION':'Bearer '+t} if t else {}))
    def test_upload_and_privacy(self):
        image=Image.new('RGB',(300,240),'blue');b=io.BytesIO();image.save(b,'PNG')
        photo='data:image/png;base64,'+base64.b64encode(b.getvalue()).decode()
        r=self.post('/api/leagues/'+self.lid+'/profile',{'photo':photo},self.p,'put');self.assertEqual(r.status_code,200);self.assertTrue(r.json()['photo'].startswith('data:image/jpeg'))
        r=self.client.get('/api/leagues/'+self.lid+'/participants',HTTP_AUTHORIZATION='Bearer '+self.p)
        self.assertIn('photo',r.json()[0]);self.assertNotIn('token',r.content.decode());self.assertNotIn('joinedAt',r.json()[0])
        self.assertEqual(self.client.get('/api/leagues/'+self.lid+'/participants').status_code,401)
        self.assertEqual(self.post('/api/leagues/'+self.lid+'/profile',{'photo':'data:image/svg+xml;base64,xxx'},self.p,'put').status_code,400)
        self.assertEqual(self.post('/api/leagues/'+self.lid+'/profile',{'photo':photo},self.a,'put').status_code,403)
        self.assertEqual(self.post('/api/leagues/'+self.lid+'/profile',{'photo':None,'avatar':'teal'},self.p,'put').status_code,200)
        self.assertIsNone(League.objects.get().data['members'][0]['photo'])
    def test_reject_invalid_scores_without_changes(self):
        self.post('/api/leagues/'+self.lid+'/schedule',{},self.a)
        mt=League.objects.get().data['sessions'][0]['matches'][0]
        for score in [True,-1,1.5,100,'x']:
            r=self.post('/api/leagues/'+self.lid+'/score',{'matchId':mt['id'],'scoreA':score,'scoreB':4},self.p);self.assertEqual(r.status_code,400)
        self.assertIsNone(League.objects.get().data['sessions'][0]['matches'][0]['scoreA'])
    def test_malformed_json(self):
        self.assertEqual(self.client.post('/api/login',data='{',content_type='application/json').status_code,400)

class RulesTests(TestCase):
    def test_all_round_robin_pairs_and_scramble_balance(self):
        for n in range(2,16):
            pairs=[tuple(sorted(p)) for r in d.round_robin([str(i) for i in range(n)]) for p in r]
            self.assertEqual(len(pairs),n*(n-1)//2);self.assertEqual(len(set(pairs)),len(pairs))
        db={'leagues':[]};l=d.new_league(db,{'format':'scramble','courts':3,'gamesPerSession':6,'playerNames':[str(i) for i in range(13)]})
        for w in range(6): l['sessions'].append(d.build_session(l,f'Week {w+1}',''))
        counts={p['id']:0 for p in l['players']}
        for se in l['sessions']:
            local=dict.fromkeys(counts,0)
            for m in se['matches']:
                for e in m['a']+m['b']:local[e]+=1;counts[e]+=1
            self.assertLessEqual(max(local.values())-min(local.values()),1)
        self.assertLessEqual(max(counts.values())-min(counts.values()),1)

class PlacesTests(TestCase):
    def test_autocomplete_failure_does_not_use_public_nominatim(self):
        from unittest.mock import patch
        from . import places
        with patch.object(places, 'photon', side_effect=OSError('Unavailable')), patch.object(places, 'get_json') as request:
            with self.assertRaises(OSError): places.search_raw('tennis')
            request.assert_not_called()
    def test_nearby_outage_is_not_cached_as_empty_success(self):
        from unittest.mock import patch
        from . import places
        places.cache.clear()
        with patch.object(places, 'search_raw', side_effect=OSError('Unavailable')):
            with self.assertRaises(OSError): places.nearby(40.7, -73.9)
        self.assertFalse(places.cache)

class SessionToolsTests(TestCase):
    def request(self, path, body=None, token=None, method='get'):
        return getattr(self.client, method)('/api/'+path, data=json.dumps(body or {}) if method != 'get' else None, content_type='application/json', **({'HTTP_AUTHORIZATION':'Bearer '+token} if token else {}))
    def setUp(self):
        self.admin=self.request('setup',{'username':'sue','password':'secret1'},method='post').json()['token']
        self.lid=self.request('leagues',{'teamNames':['A','B'],'startDate':'2027-01-05','startTime':'18:00','numSessions':2},self.admin,'post').json()['id']
        self.request(f'leagues/{self.lid}/schedule',{},self.admin,'post')
        league=self.request(f'leagues/{self.lid}',token=self.admin).json();self.sid=league['sessions'][0]['id'];self.sid2=league['sessions'][1]['id']
        self.people=[]
        for i,name in enumerate(['Amy','Bo','Cy','Dee']):
            result=self.request('join/'+league['joinCode'],{'name':name,'role':'player','entityId':league['teams'][i//2]['id']},method='post').json()
            token=result['token'];mid=self.request(f'leagues/{self.lid}',token=token).json()['me']['id'];self.people.append((mid,token))
        self.spectator=self.request('join/'+league['joinCode'],{'name':'Watcher','role':'spectator'},method='post').json()['token']
        self.base=f'leagues/{self.lid}/sessions/{self.sid}'
    def update(self, body): return self.request(self.base+'/details',body,self.admin,'put')
    def rsvp(self, index, status='going', sid=None): return self.request(f'leagues/{self.lid}/sessions/{sid or self.sid}/rsvp',{'status':status},self.people[index][1],'put')
    def test_rsvp_is_per_week_and_cannot_change_matches(self):
        before=copy.deepcopy(League.objects.get().data['sessions'][0]['matches'])
        self.assertEqual(self.rsvp(0).json()['mine'],'going')
        self.assertEqual(self.rsvp(1,'unsure').json()['mine'],'unsure')
        self.assertEqual(self.rsvp(2,'not-going').json()['mine'],'not-going')
        league=self.request(f'leagues/{self.lid}',token=self.people[0][1]).json()
        self.assertEqual(league['sessions'][0]['attendance']['counts']['unanswered'],1)
        self.assertIsNone(league['sessions'][1]['attendance']['mine'])
        self.assertNotIn('rsvps',league['sessions'][0]);self.assertNotIn('announcementHistory',league['sessions'][0])
        self.assertEqual(League.objects.get().data['sessions'][0]['matches'],before)
        self.assertEqual(self.request(self.base+'/rsvp',{'status':'going'},self.spectator,'put').status_code,403)
        self.assertEqual(self.request(self.base+'/rsvp',{'status':'going','memberId':self.people[1][0]},self.people[0][1],'put').status_code,403)
        self.assertEqual(self.request(self.base+'/attendance').status_code,401)
        roster=self.request(self.base+'/attendance',token=self.spectator).json()['people'];self.assertEqual(len(roster),4)
        self.assertNotIn('token',json.dumps(roster));self.assertNotIn('by',roster[0])
    def test_capacity_queue_and_organizer_control(self):
        self.assertEqual(self.update({'capacity':1}).status_code,200)
        self.assertEqual(self.rsvp(0).json()['mine'],'going')
        self.assertEqual(self.rsvp(1).json()['position'],1)
        self.assertEqual(self.rsvp(2).json()['position'],2)
        self.assertEqual(self.rsvp(1).json()['position'],1)
        self.assertEqual(self.request(self.base+'/promote',{'memberId':self.people[1][0]},self.admin,'put').status_code,400)
        self.assertEqual(self.request(self.base+'/promote',{'memberId':self.people[1][0]},self.people[1][1],'put').status_code,401)
        self.rsvp(0,'not-going')
        self.assertEqual(self.rsvp(1).json()['mine'],'waitlisted') # no self-promotion
        self.assertEqual(self.rsvp(3).json()['position'],3) # no queue-jumping into freed seat
        self.assertEqual(self.request(self.base+'/promote',{'memberId':self.people[1][0]},self.admin,'put').json()['mine'],'going')
        self.assertEqual(self.rsvp(2).json()['position'],1)
        self.assertEqual(self.rsvp(2,'unsure').json()['mine'],'unsure')
        self.assertEqual(self.update({'capacity':0}).status_code,200)
        self.assertEqual(self.rsvp(0).json()['mine'],'going')
        self.assertEqual(self.update({'capacity':1}).status_code,400)
        self.assertEqual(self.update({'capacity':1.5}).status_code,400)
        self.assertEqual(self.update({'capacity':True}).status_code,400)
    def test_details_pin_expiry_permissions_and_history(self):
        self.assertEqual(self.request(self.base+'/details',{'notes':'Bad'},self.people[0][1],'put').status_code,401)
        self.assertEqual(self.update({'timezone':'Invalid/Somewhere'}).status_code,400)
        self.assertEqual(self.update({'notes':'Use north entrance','timezone':'America/New_York','announcement':'Rain delay','expiresAt':d.now()+3600000}).status_code,200)
        data=self.request(f'leagues/{self.lid}',token=self.people[0][1]).json()
        self.assertEqual(data['timezone'],'America/New_York');self.assertEqual(data['sessions'][0]['notes'],'Use north entrance')
        self.assertEqual(data['sessions'][0]['announcement']['by'],'sue');self.assertNotIn('announcementHistory',data['sessions'][0])
        self.assertEqual(self.update({'notes':'Bring water','announcement':'Rain delay'}).status_code,200)
        self.assertEqual(len(League.objects.get().data['sessions'][0]['announcementHistory']),1)
        l=League.objects.get();l.data['sessions'][0]['announcement']['expiresAt']=1;l.save()
        data=self.request(f'leagues/{self.lid}',token=self.people[0][1]).json();self.assertNotIn('announcement',data['sessions'][0])
        self.assertEqual(self.update({'announcement':'','expiresAt':None}).status_code,200)
        self.assertEqual(self.update({'announcement':'x'*501}).status_code,400)
        self.assertEqual(self.update({'notes':'y'*1501}).status_code,400)
    def test_calendar_private_stable_escaped_and_folded(self):
        path=f'leagues/{self.lid}/calendar'
        self.assertEqual(self.request(path).status_code,401)
        self.assertEqual(self.request(path,token=self.people[0][1]).status_code,400)
        self.update({'timezone':'America/New_York','notes':'Bring water, snacks; café 🏓 '*20+'\nBEGIN:VEVENT'})
        response=self.request(path,token=self.people[0][1]);self.assertEqual(response.status_code,200)
        content=response.content.decode();self.assertIn('text/calendar',response['Content-Type'])
        self.assertEqual(content.count('\r\nBEGIN:VEVENT\r\n'),2);self.assertIn('DTSTART:20270105T230000Z',content)
        self.assertIn('\\,',content);self.assertIn('\\;',content);self.assertIn('\\nBEGIN:VEVENT',content)
        for line in content.split('\r\n'): self.assertLessEqual(len(line.encode()),75)
        self.assertNotIn(self.people[0][1],content);self.assertNotIn(League.objects.get().data['joinCode'],content)
        one=self.client.get('/api/'+path+'?session='+self.sid,HTTP_AUTHORIZATION='Bearer '+self.spectator).content.decode()
        self.assertEqual(one.count('\r\nBEGIN:VEVENT\r\n'),1);self.assertIn(f'UID:{self.lid}-{self.sid}@rally.pickleball',one)
        again=self.request(path,token=self.people[0][1]).content.decode();self.assertEqual([x for x in content.splitlines() if x.startswith('UID:')],[x for x in again.splitlines() if x.startswith('UID:')])
    def test_calendar_dst_missing_dates_and_overnight(self):
        from . import session_tools as st
        l=League.objects.get().data;l['timezone']='America/New_York';se=copy.deepcopy(l['sessions'][0])
        se['date']='2027-03-14';se['matches'][0]['time']='02:30'
        with self.assertRaises(ValueError): st.calendar(l,[se],None)
        se['date']='2027-07-04';se['matches']=[{'time':'23:50'},{'time':'00:10'}];l['gameMinutes']=20
        text=st.calendar(l,[se],None);self.assertIn('DTSTART:20270705T035000Z',text);self.assertIn('DTEND:20270705T043000Z',text)
        se['date']=''
        with self.assertRaises(ValueError): st.calendar(l,[se],None)
    def test_sibling_visitor_can_read_but_not_respond(self):
        l=League.objects.get();l.data['seasonId']='same-season';l.save()
        sid=self.request('leagues',{'teamNames':['C','D'],'seasonId':'same-season'},self.admin,'post').json()['id']
        self.request(f'leagues/{sid}/schedule',{},self.admin,'post')
        session=League.objects.get(pk=sid).data['sessions'][0]['id'];base=f'leagues/{sid}/sessions/{session}'
        self.assertEqual(self.request(base+'/attendance',token=self.people[0][1]).status_code,200)
        self.assertEqual(self.request(base+'/rsvp',{'status':'going'},self.people[0][1],'put').status_code,403)
    def test_calendar_text_drops_invalid_controls(self):
        from .session_tools import ics_escape
        self.assertEqual(ics_escape('A\x00\x7f\ud800B\r\nC;D,E\\F'),'AB\\nC\\;D\\,E\\\\F')
    def test_removed_or_spectator_members_do_not_hold_capacity(self):
        self.update({'capacity':1});self.rsvp(0);self.rsvp(1)
        member=self.people[0][0]
        self.request(f'leagues/{self.lid}/members/{member}',{'role':'spectator'},self.admin,'put')
        status=self.request(self.base+'/attendance',token=self.admin).json()
        self.assertEqual(status['counts']['going'],0);self.assertEqual(status['registered'],3)
        self.assertEqual(self.request(self.base+'/promote',{'memberId':self.people[1][0]},self.admin,'put').status_code,200)
        self.rsvp(2);self.rsvp(3)
        self.request(f'leagues/{self.lid}/members/{self.people[2][0]}',{},self.admin,'delete')
        status=self.request(self.base+'/attendance',token=self.admin).json()
        self.assertEqual([p['position'] for p in status['people'] if p['status']=='waitlisted'],[1])
