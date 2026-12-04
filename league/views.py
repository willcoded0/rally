import io, json, logging, re
from django.conf import settings
from django.contrib.auth.hashers import make_password, check_password
from django.db import transaction
from django.http import JsonResponse, HttpResponse, FileResponse
from django.views.decorators.csrf import csrf_exempt
import qrcode, qrcode.image.svg
from . import domain as d, store, session_tools as st

class APIError(Exception):
    def __init__(self, status, message): self.status, self.message = status, message

def require(ok, message='Admin login required', status=401):
    if not ok: raise APIError(status, message)
def find(items, id, message='Not found'):
    obj = next((x for x in items if x['id'] == id), None)
    if obj is None: raise APIError(404, message)
    return obj
def matches(l): return [m for s in l['sessions'] for m in s['matches']] + [m for rd in (l.get('bracket') or {}).get('rounds', []) for m in rd]
def siblings(db, l): return [{k: x.get(k) for k in ['id', 'name', 'division', 'level', 'format']} for x in db['leagues'] if l.get('seasonId') and x.get('seasonId') == l['seasonId']]

def update_membership(l, member, body, author, allow_unassigned=False):
    """Change one membership, not a scheduled entity or any historical result."""
    role = body.get('role', member['role'])
    require(role in ['player', 'spectator'], 'Choose Player or Spectator', 400)
    entity_id = body.get('entityId', member.get('entityId')) if role == 'player' else None
    entities = l['players'] if l['format'] == 'scramble' else l['teams']
    entity = next((x for x in entities if x['id'] == entity_id), None)
    require(role != 'player' or entity or (allow_unassigned and not entity_id), 'Choose a player or team from this division. Ask your organizer if yours is missing.', 400)
    previous = {'role': member['role'], 'entityId': member.get('entityId')}
    if previous == {'role': role, 'entityId': entity_id}: return previous
    # Team name lists mirror joined players, but schedule IDs and results remain fixed.
    if l['format'] == 'teams':
        old = next((x for x in l['teams'] if x['id'] == member.get('entityId')), None)
        shared_name = any(m['id'] != member['id'] and m['role'] == 'player' and m.get('entityId') == member.get('entityId') and m['name'] == member['name'] for m in l['members'])
        if old and not shared_name: old['players'] = [name for name in old.get('players', []) if name != member['name']]
        if entity and member['name'] not in entity.setdefault('players', []): entity['players'].append(member['name'])
    member.update(role=role, entityId=entity_id)
    if role == 'spectator':
        for session in l['sessions']: session.get('rsvps', {}).pop(member['id'], None)
    member.setdefault('membershipHistory', []).append({'from': previous, 'to': {'role': role, 'entityId': entity_id}, 'by': author, 'at': d.now()})
    member['membershipHistory'] = member['membershipHistory'][-30:]
    return {'role': role, 'entityId': entity_id}

def dispatch(req, db, p, b):
    method = req.method; path = p+['']*6; root, lid, sub, eid, action = path[:5]
    tok = req.headers.get('Authorization', '').removeprefix('Bearer ')
    a = db['sessions'].get(tok) or {}
    admin = next((x for x in db['admins'] if a.get('type') == 'admin' and x['id'] == a.get('adminId')), None)
    def need(): require(admin)
    if root == 'status': return {'needsSetup': not db['admins'], 'admin': admin['username'] if admin else None}
    if root in ['setup', 'login'] and method == 'POST':
        name = str(b.get('username') or '').strip().lower(); pw = str(b.get('password') or '')
        if root == 'setup':
            require(not db['admins'], 'Already set up', 400)
            require(name and len(pw) >= 6, 'Username and 6+ char password required', 400)
            ad = {'id': d.uid(), 'username': name, 'role': 'admin', 'password': make_password(pw)}; db['admins'].append(ad)
        else:
            ad = next((x for x in db['admins'] if x['username'] == name), None)
            require(ad and check_password(pw, ad['password']), 'Invalid login', 401)
            if ad['password'].startswith('node_scrypt$'): ad['password'] = make_password(pw)
        t = d.token(); db['sessions'][t] = {'type': 'admin', 'adminId': ad['id']}; return {'token': t}
    if root == 'logout': db['sessions'].pop(tok, None); return {}
    if root == 'admins':
        need()
        if method == 'GET': return [{k: x[k] for k in ['id', 'username', 'role']} for x in db['admins']]
        if method == 'POST' and not lid:
            name = str(b.get('username') or '').strip().lower(); pw = str(b.get('password') or '')
            require(name and len(pw) >= 6, 'Username and 6+ char password required', 400)
            require(not any(x['username'] == name for x in db['admins']), 'Username taken', 400)
            db['admins'].append({'id': d.uid(), 'username': name, 'role': 'co-admin', 'password': make_password(pw)}); return {}
        if method == 'DELETE':
            target = find(db['admins'], lid)
            if target['role'] == 'admin':
                require(admin['role'] == 'admin', 'Only the main admin can remove the main admin', 403)
                raise APIError(400, 'Hand main admin to someone else before removing yourself')
            db['admins'].remove(target)
            db['sessions'] = {t: x for t, x in db['sessions'].items() if x.get('adminId') != lid}; return {}
        if method == 'POST' and sub == 'make-owner':
            require(admin['role'] == 'admin', 'Only the main admin can hand over main admin', 403)
            target = find(db['admins'], lid); admin['role'] = 'co-admin'; target['role'] = 'admin'; return {}
        if method == 'PUT' and lid == 'password':
            require(len(str(b.get('password') or '')) >= 6, '6+ char password required', 400)
            admin['password'] = make_password(b['password']); return {}
    if root == 'locations':
        if method == 'GET': return db['locations']
        need()
        if method == 'POST':
            def coord(k):
                try: return float(b[k]) if b.get(k) not in [None, ''] else None
                except (ValueError, TypeError): return None
            loc = {'id': d.uid(), 'name': str(b.get('name') or '').strip()[:100] or 'Location', 'address': str(b.get('address') or '')[:200], 'lat': coord('lat'), 'lon': coord('lon'), 'kind': b.get('kind'), 'osmId': b.get('osmId'), 'defaults': b.get('defaults') or {}}
            db['locations'].append(loc); return loc
        loc = find(db['locations'], lid)
        if method == 'PUT':
            for k in ['name', 'address', 'defaults']:
                if k in b: loc[k] = b[k]
            return loc
        if method == 'DELETE': db['locations'].remove(loc); return {}
    if root == 'suggest': need(); return d.suggest(db, req.GET.get('locationId'))
    if root == 'join':
        l = next((x for x in db['leagues'] if d.norm_code(x['joinCode']) == d.norm_code(lid)), None)
        require(l, 'Invalid code', 404)
        if method == 'GET': return {**{k: l[k] for k in ['id', 'name', 'division', 'level', 'format']}, 'teams': [{'id': x['id'], 'name': x['name']} for x in l['teams']], 'players': [{'id': x['id'], 'name': x['name']} for x in l['players']]}
        if method == 'POST':
            name = str(b.get('name') or '').strip()[:60]; require(name, 'Name required', 400)
            role = 'player' if b.get('role') == 'player' else 'spectator'
            mem = {'id': d.uid(), 'name': name, 'role': role, 'entityId': None, 'token': d.token(), 'joinedAt': d.now()}
            if role == 'player':
                if l['format'] == 'scramble':
                    ent = next((x for x in l['players'] if x['id'] == b.get('entityId') or x['name'].lower() == name.lower()), None)
                    if not ent: ent = {'id': d.uid(), 'name': name}; l['players'].append(ent)
                else:
                    ent = next((x for x in l['teams'] if x['id'] == b.get('entityId')), None)
                    if not ent and b.get('newTeam'): ent = {'id': d.uid(), 'name': str(b['newTeam'])[:60], 'players': []}; l['teams'].append(ent)
                    require(ent, 'Pick your team', 400)
                    if name not in ent['players']: ent['players'].append(name)
                mem['entityId'] = ent['id']
            l['members'].append(mem); db['sessions'][mem['token']] = {'type': 'member', 'leagueId': l['id'], 'memberId': mem['id']}
            return {'token': mem['token'], 'leagueId': l['id'], 'role': role, 'entityId': mem['entityId']}
    if root == 'me' and lid == 'next':
        require(a.get('type') == 'member', 'Join with a code first')
        out = []; seen = set()
        def walk(lid, mid):
            l = next((x for x in db['leagues'] if x['id'] == lid), None)
            mem = next((x for x in l['members'] if x['id'] == mid), None) if l else None
            if not mem: return
            for n in mem.get('next', []):
                if n['leagueId'] in seen: continue
                seen.add(n['leagueId']); nl = next((x for x in db['leagues'] if x['id'] == n['leagueId']), None)
                nm = next((x for x in nl['members'] if x['token'] == n['token']), None) if nl else None
                if nm:
                    out.append({'leagueId': nl['id'], 'token': n['token'], 'name': (nl.get('seasonName')+' · ' if nl.get('seasonName') else '')+nl['name'], 'role': nm['role']}); walk(nl['id'], nm['id'])
        walk(a.get('leagueId'), a.get('memberId')); return out
    if root == 'qr':
        l = find(db['leagues'], lid)
        host = req.get_host(); proto = 'https' if req.is_secure() else 'http'
        image = qrcode.make(f"{proto}://{host}/#/join/{l['joinCode']}", image_factory=qrcode.image.svg.SvgPathImage, border=1)
        buff = io.BytesIO(); image.save(buff); return HttpResponse(buff.getvalue(), content_type='image/svg+xml')
    if root == 'members':
        need(); out = []
        for l in db['leagues']:
            ents = {x['id']: x['name'] for x in l['teams']+l['players']}
            for mem in l['members']:
                out.append({**{k: mem.get(k) for k in ['id', 'name', 'role', 'joinedAt', 'entityId']}, 'photo': mem.get('photo'), 'entityName': ents.get(mem.get('entityId')), 'leagueId': l['id'], 'leagueName': l['name'], **{k: l.get(k) for k in ['division', 'level', 'format', 'seasonId', 'seasonName']}})
        return sorted(out, key=lambda x: -x['joinedAt'])
    if root == 'seasons':
        need()
        if not lid and method == 'POST':
            divs = b.get('divisions', [])[:12]; require(divs, 'Pick at least one division', 400)
            sid = d.uid(); sname = str(b.get('seasonName') or 'League')[:100]; made = []
            for div in divs:
                opts = {**b, **div}; opts.pop('seasonName', None); opts['name'] = div.get('name')
                l = d.new_league(db, opts); l.update(seasonId=sid, seasonName=sname); made.append(l['id'])
            return {'seasonId': sid, 'ids': made}
        kids = [x for x in db['leagues'] if x.get('seasonId') == lid]; require(kids, 'League not found', 404)
        if sub == 'duplicate' and method == 'POST':
            sid = d.uid(); name = str(b.get('name') or kids[0]['seasonName']+' (copy)')[:100]
            return {'seasonId': sid, 'ids': [d.dup_league(db, k, b, sid, name)['id'] for k in kids]}
        if method == 'PUT':
            for k in kids: k['seasonName'] = str(b.get('seasonName') or k['seasonName'])[:100]
            return {}
    if root == 'leagues':
        if not lid:
            need()
            if method == 'POST': return {'id': d.new_league(db, b)['id']}
            if method == 'GET':
                return sorted([{**{k: l.get(k) for k in ['id', 'name', 'division', 'level', 'format', 'joinCode', 'seasonId', 'seasonName', 'startDate', 'createdAt']}, 'teams': len(l['teams']), 'players': len(l['players']), 'members': len(l['members']), 'playersJoined': sum(m['role'] == 'player' for m in l['members']), 'sessions': len(l['sessions']), 'disputed': sum(bool(m.get('disputed')) for m in matches(l)), 'location': next((v['name'] for v in db['locations'] if v['id'] == l.get('locationId')), None)} for l in db['leagues']], key=lambda x: -x['createdAt'])
        l = find(db['leagues'], lid, 'League not found')
        member = next((x for x in l['members'] if a.get('type') == 'member' and a.get('leagueId') == lid and x['id'] == a.get('memberId')), None)
        home = next((x for x in db['leagues'] if not member and a.get('type') == 'member' and l.get('seasonId') and x['id'] == a.get('leagueId') and x.get('seasonId') == l['seasonId']), None)
        visitor = next((x for x in home['members'] if x['id'] == a.get('memberId')), None) if home else None
        if not sub and method == 'GET':
            require(admin or member or visitor, 'Join with a code first')
            me = {'role': 'admin'} if admin else ({'role': member['role'], 'name': member['name'], 'entityId': member['entityId'], 'id': member['id'], 'photo': member.get('photo'), 'avatar': member.get('avatar', 'blue')} if member else {'role': 'spectator', 'name': visitor['name'], 'entityId': None, 'visiting': True, 'homeId': home['id']})
            return {**d.public_league(db, l, bool(admin), member['id'] if member else None), 'siblings': siblings(db, l), 'me': me}
        if sub == 'calendar' and method == 'GET':
            require(admin or member or visitor, 'Join with a code first')
            selected = req.GET.get('session')
            sessions = [find(l['sessions'], selected, 'Session not found')] if selected else l['sessions']
            require(sessions, 'Generate the schedule before exporting', 400)
            venue = next((x for x in db['locations'] if x['id'] == l.get('locationId')), None)
            response = HttpResponse(st.calendar(l, sessions, venue, req.build_absolute_uri('/')+'#/l/'+l['id']), content_type='text/calendar; charset=utf-8')
            response['Content-Disposition'] = 'attachment; filename="rally-calendar.ics"'
            return response
        if sub == 'sessions' and action in ['attendance', 'rsvp', 'details', 'promote']:
            se = find(l['sessions'], eid, 'Session not found')
            if action == 'attendance' and method == 'GET':
                require(admin or member or visitor, 'Join with a code first')
                return {'people': st.roster(l, se, bool(admin)), **st.summary(l, se, member['id'] if member else None)}
            if action in ['rsvp', 'promote'] and method == 'PUT':
                require(admin or (member and member['role'] == 'player'), 'Only players in this division can respond', 403)
                target_id = b.get('memberId') if admin else member['id']
                if not admin: require(not b.get('memberId') or b['memberId'] == member['id'], 'You can only change your own response', 403)
                target = find(l['members'], target_id, 'Player not found')
                require(target['role'] == 'player', 'Spectators do not take player places', 403)
                if action == 'promote':
                    need()
                    require(se.get('rsvps', {}).get(target_id, {}).get('status') == 'waitlisted', 'This player is not waitlisted', 400)
                return st.respond(l, se, target, 'going' if action == 'promote' else b.get('status'), admin['username'] if admin else member['name'], promote=bool(admin))
            if action == 'details' and method == 'PUT':
                need(); st.update_details(l, se, b, admin['username']); return {}
            raise APIError(405, 'Method not allowed')
        if sub == 'score' and method == 'POST':
            mt = next((x for se in l['sessions'] for x in se['matches'] if x['id'] == b.get('matchId')), None)
            bm = next((x for rd in (l.get('bracket') or {}).get('rounds', []) for x in rd if x['id'] == b.get('matchId')), None) if mt is None else None
            require(mt is not None or bm is not None, 'Match not found', 404); tgt = mt if mt is not None else bm
            if not admin:
                require(member and member['role'] == 'player', 'Spectators cannot enter scores', 403)
                sides = mt['a']+mt['b'] if mt else [e for x in [bm['a'], bm['b']] if x for e in [x['id']]+x.get('players', [])]
                require(member['entityId'] in sides, 'You can only enter scores for your own games', 403)
            clear = b.get('scoreA') in ['', None]
            def valid(v): return bool(re.fullmatch(r'\d{1,3}', str(v).strip())) and int(str(v).strip()) <= 99
            require(clear or (valid(b.get('scoreA')) and valid(b.get('scoreB'))), 'Scores must be whole numbers from 0 to 99', 400)
            sa, sb = (None, None) if clear else (int(str(b['scoreA']).strip()), int(str(b['scoreB']).strip()))
            require(clear or sa != sb, 'Games cannot end in a tie', 400)
            box = next((se for se in l['sessions'] if mt in se['matches']), None) if mt else l['bracket']
            require(admin or not d.score_locked(l, tgt, box), 'This score is locked. Ask an organizer to change it.', 423)
            who = admin['username'] if admin else member['name']; at = d.now()
            prev = next((h for h in reversed(tgt.get('history', [])) if h['role'] == 'player'), None) if tgt.get('enteredRole') == 'player' and tgt.get('scoreA') is not None else None
            def side(e):
                if mt: return 'a' if e in mt['a'] else 'b' if e in mt['b'] else None
                return next((i for i, x in enumerate([bm['a'], bm['b']]) if x and (x['id'] == e or e in x.get('players', []))), None)
            if admin: tgt['disputed'] = False
            elif prev and prev.get('entityId') and side(prev['entityId']) != side(member['entityId']) and (tgt.get('scoreA'), tgt.get('scoreB')) != (sa, sb): tgt['disputed'] = True
            tgt.setdefault('history', []).append({'by': who, 'role': 'admin' if admin else 'player', 'memberId': None if admin else member['id'], 'entityId': None if admin else member['entityId'], 'scoreA': sa, 'scoreB': sb, 'prevA': tgt.get('scoreA'), 'prevB': tgt.get('scoreB'), 'at': at})
            tgt['history'] = tgt['history'][-50:]; tgt.update(scoreA=sa, scoreB=sb, enteredBy=who, enteredRole='admin' if admin else 'player', enteredAt=at)
            if clear: tgt['firstEnteredAt'] = None
            elif not tgt.get('firstEnteredAt'): tgt['firstEnteredAt'] = at
            if bm: d.advance_bracket(l)
            return {}
        if sub == 'participants' and method == 'GET':
            require(admin or member or visitor, 'Join with a code first')
            return [{'id': m['id'], 'name': m['name'], 'role': m['role'], 'entityId': m.get('entityId'), 'photo': m.get('photo'), 'avatar': m.get('avatar', 'blue')} for m in l['members']]
        if sub == 'profile' and method == 'PUT':
            require(member, 'Join this division to update your profile', 403)
            from .photos import normalize_photo
            if 'photo' in b: member['photo'] = normalize_photo(b['photo'])
            if b.get('avatar') in ['blue', 'teal', 'purple', 'orange']: member['avatar'] = b['avatar']
            return {'photo': member.get('photo'), 'avatar': member.get('avatar', 'blue')}
        if sub == 'membership' and method == 'PUT':
            require(member, 'Join this division to change your team or role', 403)
            require(not b.get('memberId') or b['memberId'] == member['id'], 'You can only change your own membership', 403)
            result = update_membership(l, member, b, member['name'])
            return {**result, 'id': member['id'], 'name': member['name']}
        need()
        if not sub and method == 'PUT':
            schedule_keys = ['courts', 'gameMinutes', 'startTime', 'meetings', 'gamesPerSession', 'numSessions', 'sessionIntervalDays', 'startDate', 'format']
            previous_schedule = [l.get(k) for k in schedule_keys]
            old = (l['division'], l['level']); d.apply_settings(l, b)
            if old != (l['division'], l['level']): l['joinCode'] = d.make_code(db, l['division'], l['level'])
            changed = previous_schedule != [l.get(k) for k in schedule_keys]
            if changed and l['sessions']: l['scheduleNeedsRebuild'] = True
            return {'scheduleChanged': changed, 'scheduleNeedsRebuild': bool(l.get('scheduleNeedsRebuild'))}
        if not sub and method == 'DELETE':
            db['leagues'].remove(l); db['sessions'] = {k: v for k, v in db['sessions'].items() if v.get('leagueId') != lid}; return {}
        if sub == 'regen-code' and method == 'POST': l['joinCode'] = d.make_code(db, l['division'], l['level']); return {}
        if sub in ['teams', 'players']:
            sc = sub == 'players'
            if method == 'POST':
                ent = {'id': d.uid(), 'name': str(b.get('name') or f"{'Player' if sc else 'Team'} {len(l[sub])+1}")[:60]}
                if not sc: ent['players'] = [x for x in b.get('players', []) if x]
                l[sub].append(ent); return {}
            ent = find(l[sub], eid, 'Player not found' if sc else 'Team not found')
            if method == 'PUT':
                if 'name' in b: ent['name'] = str(b['name'])[:60]
                if not sc and 'players' in b: ent['players'] = b['players']
                return {}
            if method == 'DELETE': l[sub].remove(ent); return {}
        if sub == 'members':
            mem = find(l['members'], eid)
            if method == 'PUT':
                update_membership(l, mem, b, admin['username'], allow_unassigned=True)
                return {}
            if method == 'DELETE':
                db['sessions'].pop(mem['token'], None); l['members'].remove(mem)
                for session in l['sessions']: session.get('rsvps', {}).pop(mem['id'], None)
                return {}
        if sub == 'schedule' and method == 'POST':
            if b.get('replace') is not False: l['sessions'] = []
            n = max(1, min(52, int(b.get('count') or (1 if l['sessions'] else l['numSessions']))))
            for _ in range(n):
                i = len(l['sessions']); l['sessions'].append(d.build_session(l, f'Week {i+1}' if l['numSessions'] > 1 or i else 'Event', d.session_date(l, i)))
            if b.get('replace') is not False: l['scheduleNeedsRebuild'] = False
            return {}
        if sub == 'sessions':
            se = find(l['sessions'], eid)
            if method == 'POST' and action == 'duplicate':
                i = len(l['sessions']); l['sessions'].append(d.build_session(l, f'Week {i+1}', d.session_date(l, i))); return {}
            if method == 'POST' and action == 'reshuffle': se['matches'] = d.build_session(l, se['label'], se['date'], se)['matches']; return {}
            if method == 'POST' and action == 'lock': se['locked'] = bool(b.get('locked')); return {}
            if method == 'PUT':
                for k in ['label', 'date']:
                    if k in b:
                        if k == 'date' and b[k]:
                            from datetime import date
                            date.fromisoformat(b[k])
                        se[k] = b[k]
                se['calendarSequence'] = se.get('calendarSequence', 0)+1
                return {}
            if method == 'DELETE': l['sessions'].remove(se); return {}
        if sub == 'bracket':
            if method == 'POST' and eid == 'lock': require(l.get('bracket'), 'No bracket', 404); l['bracket']['locked'] = bool(b.get('locked')); return {}
            if method == 'POST': d.create_bracket(l, max(2, int(b.get('size') or len(d.entities(l))))); return {}
            if method == 'DELETE': l['bracket'] = None; return {}
        if sub == 'duplicate' and method == 'POST': return {'id': d.dup_league(db, l, b)['id']}
    raise APIError(404, 'Not found')

@csrf_exempt
def api(req, route=''):
    # Explicit bearer-token API, not cookie authentication. CSRF exemption is intentional.
    p = route.strip('/').split('/')
    try:
        try: b = json.loads(req.body) if req.body else {}
        except (ValueError, UnicodeError): raise APIError(400, 'Invalid request body')
        if not isinstance(b, dict): b = {}
        # Status must not deserialize every league or take the writers' transaction lock.
        if p[0] == 'status' and req.method == 'GET':
            from .models import AccessToken, Organizer
            token = req.headers.get('Authorization', '').removeprefix('Bearer ')
            access = AccessToken.objects.filter(pk=token).first() if token else None
            data = access.data if access else {}
            admin = Organizer.objects.filter(pk=data.get('adminId')).first() if data.get('type') == 'admin' else None
            result = {'needsSetup': not Organizer.objects.exists(), 'admin': admin.username if admin else None}
        # External map calls do not hold SQLite's write lock.
        elif p[0] == 'places':
            from . import places
            from .models import AccessToken, Organizer
            t = req.headers.get('Authorization', '').removeprefix('Bearer ')
            a = AccessToken.objects.filter(pk=t).first(); data = a.data if a else {}
            require(data.get('type') == 'admin' and Organizer.objects.filter(pk=data.get('adminId')).exists())
            q = req.GET
            try:
                if p[1] == 'nearby': result = places.nearby(q.get('lat'), q.get('lon'), q.get('r'), q.get('deep') == '1')
                elif p[1] == 'search': result = places.search(q.get('q', ''), q.get('lat'), q.get('lon'))
                elif p[1] == 'reverse': result = places.reverse(q.get('lat'), q.get('lon'))
                else: raise APIError(404, 'Not found')
            except APIError: raise
            except Exception: raise APIError(502, 'Map search is unavailable right now. Type the address instead.')
        else:
            with transaction.atomic():
                db = store.load()
                if db['admins'] and not any(x['role'] == 'admin' for x in db['admins']): db['admins'][0]['role'] = 'admin'
                result = dispatch(req, db, p, b)
                if req.method != 'GET': store.persist(db)
        response = result if isinstance(result, HttpResponse) else JsonResponse(result, safe=isinstance(result, dict))
    except APIError as e: response = JsonResponse({'error': e.message}, status=e.status)
    except (ValueError, TypeError, OverflowError) as e: response = JsonResponse({'error': str(e)}, status=400)
    except Exception:
        logging.exception('Rally API failed'); response = JsonResponse({'error': 'Something went wrong. Please try again.'}, status=500)
    response['Cache-Control'] = 'no-store'; return response

def index(req): return FileResponse(open(settings.BASE_DIR / 'public/index.html', 'rb'), content_type='text/html')
def health(req):
    from .models import League
    League.objects.exists()
    return JsonResponse({'ok': True, 'backend': 'django'})
