"""Read-only smoke test using imported tokens, without logging secrets."""
import json, sys, urllib.request
origin, snapshot = sys.argv[1:]
with open(snapshot) as f: old = json.load(f)
def get(path, token=None):
    req = urllib.request.Request(origin+path, headers={'User-Agent':'RallySmoke/1.0', **({'Authorization':'Bearer '+token} if token else {})})
    with urllib.request.urlopen(req, timeout=30) as r: return r.headers, r.read()
def api(path,t=None): return json.loads(get(path,t)[1])
assert api('/healthz')['backend']=='django'
a = next(t for t,s in old['sessions'].items() if s['type']=='admin')
assert api('/api/status', a)['admin']
ls = api('/api/leagues', a); assert {l['id'] for l in ls}=={l['id'] for l in old['leagues']}
for l in old['leagues']:
    n = api('/api/leagues/'+l['id'], a)
    for k in ['id','name','division','level','format','joinCode','teams','players']:
        assert n[k] == l[k], k+' changed'
    assert len(n['sessions'])==len(l['sessions'])
    for session in n['sessions']:
        attendance=session['attendance']; assert sum(attendance['counts'].values())==attendance['registered']
        assert 'rsvps' not in session
        roster=api('/api/leagues/'+l['id']+'/sessions/'+session['id']+'/attendance',a)
        assert len(roster['people'])==attendance['registered']
        assert all('token' not in m for m in roster['people'])
        if session.get('capacity'): assert attendance['counts']['going']<=session['capacity']
    for s,ns in zip(l['sessions'],n['sessions']):
        assert s['id']==ns['id']
        assert [(m['id'],m['scoreA'],m['scoreB']) for m in s['matches']]==[(m['id'],m['scoreA'],m['scoreB']) for m in ns['matches']]
    hdr,svg=get('/api/qr/'+l['id']);assert 'svg' in hdr['Content-Type'] and b'<svg' in svg
for t,s in old['sessions'].items():
    if s['type']=='member':
        n=api('/api/leagues/'+s['leagueId'],t);assert n['me']['role'] in ['player','spectator'];assert 'members' not in n and 'joinCode' not in n
        assert isinstance(api('/api/leagues/'+s['leagueId']+'/participants',t),list)
for asset in ['/','/manifest.webmanifest','/sw.js','/icon-192.png']:
    _,body=get(asset);assert body
print(f'Smoke passed: Django health, {len(ls)} divisions, preserved scores/codes, existing organizer/member tokens, QR/PWA assets and session attendance privacy/counts')
