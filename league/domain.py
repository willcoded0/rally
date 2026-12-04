"""League rules and scheduling, independent of HTTP and persistence."""
import copy, json, random, re, secrets, time
from collections import defaultdict
from datetime import date, timedelta
DIVISIONS = ['womens', 'mens', 'mixed']
LEVELS = ['beginner', 'intermediate', 'advanced']
CODE_ALPHA = 'ACDEFGHJKMNPQRTUVWXY34679'
def uid(): return secrets.token_hex(6)
def token(): return secrets.token_hex(24)
def now(): return int(time.time() * 1000)
def norm_code(c):
    s = re.sub('[^A-Z0-9]', '', str(c or '').upper())
    return s.replace('O', '0').replace('I', '1').replace('L', '1').replace('0', 'D').replace('1', '7')
def make_code(db, division, level):
    pre = {'womens': 'W', 'mens': 'M', 'mixed': 'X'}[division] + {'beginner': 'P', 'intermediate': 'N', 'advanced': 'A'}[level]
    while True:
        c = pre + '-' + ''.join(secrets.choice(CODE_ALPHA) for _ in range(4))
        if not any(norm_code(l.get('joinCode')) == norm_code(c) for l in db['leagues']): return c

def round_robin(ids):
    t = ids[:]
    if len(t) % 2: t.append(None)
    out = []
    for _ in range(len(t) - 1):
        out.append([[t[i], t[-1-i]] for i in range(len(t)//2) if t[i] and t[-1-i]])
        t.insert(1, t.pop())
    return out

def add_min(hhmm, mins):
    h, m = map(int, (hhmm or '09:00').split(':'))
    t = h * 60 + m + mins
    return f'{t//60%24:02}:{t%60:02}'

def slot_matches(matches, courts, start, minutes):
    pending = matches[:]; out = []; slot = 0
    while pending:
        busy = set(); used = 0
        for m in pending[:]:
            ents = m['a'] + m['b']
            if used >= courts: break
            if any(e in busy for e in ents): continue
            busy.update(ents); used += 1
            out.append({**m, 'round': slot + 1, 'court': used, 'time': add_min(start, slot * minutes)})
            pending.remove(m)
        if not used: raise ValueError('Cannot schedule these matches')
        slot += 1
    return out

def schedule_teams(l, seed=None):
    r = random.Random(seed); ids = [t['id'] for t in l['teams']]
    if len(ids) < 2: raise ValueError('Need at least 2 teams')
    total = l.get('gamesPerSession') or len(ids)*(len(ids)-1)//2*(l.get('meetings') or 1)
    matches = []; cycle = 0
    while len(matches) < total:
        order = r.sample(ids, len(ids)); rounds = round_robin(order); r.shuffle(rounds)
        for pairs in rounds:
            r.shuffle(pairs)
            for a, b in pairs:
                if len(matches) >= total: break
                if cycle % 2: a, b = b, a
                matches.append({'id': uid(), 'a': [a], 'b': [b], 'scoreA': None, 'scoreB': None})
        cycle += 1
    return slot_matches(matches, l['courts'], l['startTime'], l['gameMinutes'])

def schedule_scramble(l, seed=None, prior=None):
    r = random.Random(seed); ids = [p['id'] for p in l['players']]
    if len(ids) < 4: raise ValueError('Need at least 4 players')
    rounds = l.get('gamesPerSession') or 7; per_round = min(l['courts'], len(ids)//4)
    partner = defaultdict(int); opp = defaultdict(int); sat = dict.fromkeys(ids, 0); played = dict.fromkeys(ids, 0)
    key = lambda a, b: tuple(sorted((a, b)))
    for se in prior or []:
        for m in se['matches']:
            for x in m['a'] + m['b']:
                if x in played: played[x] += 1
            for side in [m['a'], m['b']]:
                if len(side) == 2: partner[key(*side)] += 1
            for x in m['a']:
                for y in m['b']: opp[key(x, y)] += 1
    most = max(played.values(), default=0); behind = {i: most-played[i] for i in ids}; out = []
    for rd in range(rounds):
        best = None; best_cost = float('inf')
        for _ in range(300):
            order = r.sample(ids, len(ids)); order.sort(key=lambda i: (-sat[i], -behind[i]))
            playing = order[:per_round*4]; cost = 0; games = []
            for g in range(per_round):
                p1, p2, p3, p4 = playing[g*4:g*4+4]
                cost += 10*(partner[key(p1, p2)] + partner[key(p3, p4)])
                cost += sum(opp[key(x, y)] for x in [p1, p2] for y in [p3, p4])
                games.append({'a': [p1, p2], 'b': [p3, p4]})
            if cost < best_cost:
                best_cost = cost; best = (games, playing)
                if not cost: break
        games, playing = best
        for i in ids:
            if i not in playing: sat[i] += 1
        for ci, g in enumerate(games):
            partner[key(*g['a'])] += 1; partner[key(*g['b'])] += 1
            for x in g['a']:
                for y in g['b']: opp[key(x, y)] += 1
            out.append({'id': uid(), **g, 'scoreA': None, 'scoreB': None, 'round': rd+1, 'court': ci+1, 'time': add_min(l['startTime'], rd*l['gameMinutes'])})
    return out

def build_session(l, label, day, replacing=None):
    prior = [s for s in l['sessions'] if s is not replacing]
    matches = schedule_scramble(l, prior=prior) if l['format'] == 'scramble' else schedule_teams(l)
    return {'id': uid(), 'label': label, 'date': day or '', 'matches': matches}
def entities(l): return l['players'] if l['format'] == 'scramble' else l['teams']
def standings(l, sid=None):
    rows = {e['id']: {'id': e['id'], 'name': e['name'], 'played': 0, 'wins': 0, 'losses': 0, 'pf': 0, 'pa': 0} for e in entities(l)}
    for s in l['sessions']:
        if sid and s['id'] != sid: continue
        for m in s['matches']:
            a, b = m.get('scoreA'), m.get('scoreB')
            if a is None or b is None: continue
            for side, pf, pa in [(m['a'], a, b), (m['b'], b, a)]:
                for e in side:
                    row = rows.get(e)
                    if not row: continue
                    row['played'] += 1; row['pf'] += pf; row['pa'] += pa
                    if pf > pa: row['wins'] += 1
                    elif pf < pa: row['losses'] += 1
    for row in rows.values():
        row['diff'] = row['pf']-row['pa']; row['winPct'] = row['wins']/row['played'] if row['played'] else 0
    return sorted(rows.values(), key=lambda x: (-x['wins'], -x['diff'], -x['pf'], x['name'].casefold()))

def create_bracket(l, size):
    seeds = standings(l)[:size]; teams = None
    if l['format'] == 'scramble':
        if len(seeds) < 4: raise ValueError('Need at least 4 players for doubles playoffs')
        pl = seeds[:len(seeds)-len(seeds)%2]; names = {p['id']: p['name'] for p in l['players']}; teams = []
        for i in range(len(pl)//2):
            ps = [pl[i]['id'], pl[-1-i]['id']]
            teams.append({'id': 'bt'+uid(), 'players': ps, 'name': ' / '.join(names[x] for x in ps)})
        seeds = teams
    if len(seeds) < 2: raise ValueError('Need at least 2 teams for playoffs')
    n = 1
    while n < len(seeds): n *= 2
    order = [1]
    while len(order) < n:
        m = len(order)*2+1; order = [v for s in order for v in [s, m-s]]
    slots = [{'id': seeds[s-1]['id'], 'seed': s, **({'players': seeds[s-1]['players']} if teams else {})} if s <= len(seeds) else None for s in order]
    blank = lambda a=None, b=None: {'id': uid(), 'a': a, 'b': b, 'scoreA': None, 'scoreB': None, 'winner': None}
    cur = [blank(slots[i], slots[i+1]) for i in range(0, n, 2)]; rounds = [cur]
    while len(cur) > 1:
        cur = [blank() for _ in range(len(cur)//2)]; rounds.append(cur)
    l['bracket'] = {'rounds': rounds, 'teams': teams, 'createdAt': now()}; advance_bracket(l)
def advance_bracket(l):
    rounds = l['bracket']['rounds']
    for ri, rd in enumerate(rounds):
        for i, m in enumerate(rd):
            if ri == 0 and bool(m['a']) != bool(m['b']): m['winner'] = m['a'] or m['b']
            elif m['a'] and m['b'] and m['scoreA'] is not None and m['scoreB'] is not None and m['scoreA'] != m['scoreB']: m['winner'] = m['a'] if m['scoreA'] > m['scoreB'] else m['b']
            else: m['winner'] = None
            if ri+1 < len(rounds):
                nx = rounds[ri+1][i//2]; side = 'b' if i%2 else 'a'
                if nx[side] != m['winner']:
                    nx[side] = copy.deepcopy(m['winner']); nx['scoreA'] = nx['scoreB'] = None
                    # invalidated downstream results must not retain another matchup's attribution/locks
                    for field in ['enteredBy', 'enteredAt', 'enteredRole', 'firstEnteredAt', 'history', 'disputed']: nx.pop(field, None)

def lock_hours(l): return l.get('lockHours', 24)
def score_locked(l, m, box):
    if box and box.get('locked'): return True
    h = lock_hours(l); first = m.get('firstEnteredAt') or m.get('enteredAt')
    return bool(h > 0 and first and now()-first > h*3600000)
def view_match(l, m, box, admin):
    out = {k: v for k, v in m.items() if k != 'history'}
    out.update(locked=score_locked(l, m, box), edits=len(m.get('history', [])))
    if admin: out['history'] = m.get('history', [])
    return out

def public_league(db, l, admin, member_id=None):
    from .session_tools import public_session
    out = {k: l.get(k) for k in ['id', 'name', 'division', 'level', 'format', 'courts', 'gameMinutes', 'startTime', 'meetings', 'gamesPerSession', 'numSessions', 'sessionIntervalDays', 'startDate', 'seasonId', 'seasonName', 'locationId', 'teams', 'players', 'timezone']}
    out.update(location=next((v for v in db['locations'] if v['id'] == l.get('locationId')), None), lockHours=lock_hours(l),
               nameOf={e['id']: e['name'] for e in l['teams']+l['players']+((l.get('bracket') or {}).get('teams') or [])},
               sessions=[{**public_session(l, se, admin, member_id), 'matches': [view_match(l, mt, se, admin) for mt in se['matches']]} for se in l['sessions']],
               bracket=({**l['bracket'], 'rounds': [[view_match(l, mt, l['bracket'], admin) for mt in rd] for rd in l['bracket']['rounds']]} if l.get('bracket') else None),
               standings=standings(l), sessionStandings={se['id']: standings(l, se['id']) for se in l['sessions']})
    if admin:
        out['scheduleNeedsRebuild'] = bool(l.get('scheduleNeedsRebuild'))
        out['joinCode'] = l['joinCode']; out['members'] = [{k: v for k, v in mem.items() if k not in ['token', 'next']} for mem in l['members']]
    return out

def num(v, default, cap):
    if v is None or v == '': return default
    try: return min(cap, max(0, int(float(v))))
    except (ValueError, TypeError, OverflowError): return 0

def apply_settings(l, b):
    if b.get('name') is not None: l['name'] = str(b['name'])[:100]
    for k, vals in [('division', DIVISIONS), ('level', LEVELS), ('format', ['teams', 'scramble'])]:
        if b.get(k) in vals: l[k] = b[k]
    for k, default, cap, floor in [('courts', 2, 50, 1), ('gameMinutes', 20, 240, 20), ('meetings', 1, 10, 1), ('numSessions', 1, 52, 1), ('sessionIntervalDays', 7, 90, 0)]:
        l[k] = num(b.get(k), l.get(k, default), cap) or floor
    l['gamesPerSession'] = (num(b['gamesPerSession'], None, 500) or None) if 'gamesPerSession' in b else l.get('gamesPerSession')
    l['startTime'] = b.get('startTime') or l.get('startTime') or '09:00'
    if not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', l['startTime']): raise ValueError('Use a valid start time')
    for k in ['startDate', 'locationId']:
        if k in b: l[k] = b[k] or None
    if l.get('startDate'): date.fromisoformat(l['startDate'])
    if b.get('lockHours') not in [None, '']: l['lockHours'] = num(b['lockHours'], 24, 2160)

def session_date(l, i): return (date.fromisoformat(l['startDate'])+timedelta(days=i*l['sessionIntervalDays'])).isoformat() if l.get('startDate') else ''
def new_league(db, b):
    l = {'id': uid(), 'createdAt': now(), 'division': 'mixed', 'level': 'intermediate', 'format': 'teams', 'teams': [], 'players': [], 'members': [], 'sessions': [], 'bracket': None, 'seasonId': None, 'seasonName': ''}
    apply_settings(l, b)
    existing = next((x for x in db['leagues'] if b.get('seasonId') and x.get('seasonId') == b['seasonId']), None)
    if existing: l['seasonId'] = b['seasonId']; l['seasonName'] = existing['seasonName']
    elif b.get('seasonName'): l['seasonId'] = uid(); l['seasonName'] = str(b['seasonName'])[:100]
    if not l.get('name'): l['name'] = {'womens': "Women's", 'mens': "Men's", 'mixed': 'Mixed'}[l['division']]+' '+l['level'].capitalize()
    l['joinCode'] = make_code(db, l['division'], l['level'])
    l['teams'] = [{'id': uid(), 'name': str(n)[:60], 'players': []} for n in b.get('teamNames', []) if n]
    l['players'] = [{'id': uid(), 'name': str(n)[:60]} for n in b.get('playerNames', []) if n]
    db['leagues'].append(l); return l

def dup_league(db, l, b, sid=None, sname=None):
    c = copy.deepcopy(l); c.update(id=uid(), createdAt=now(), members=[], sessions=[], bracket=None, name=l['name'] if sid else b.get('name') or l['name']+' (copy)')
    if sid is not None: c.update(seasonId=sid, seasonName=sname)
    if b.get('startDate'): c['startDate'] = b['startDate']
    if not b.get('keepRoster'):
        for t in c['teams']: t['players'] = []
    remap = {}
    for e in c['teams']+c['players']:
        remap[e['id']] = uid(); e['id'] = remap[e['id']]
    c['joinCode'] = make_code(db, c['division'], c['level'])
    if b.get('keepRoster') and b.get('keepMembers') is not False:
        for om in l['members']:
            mem = {'id': uid(), 'name': om['name'], 'role': om['role'], 'entityId': remap.get(om.get('entityId')), 'token': token(), 'joinedAt': now(), 'carriedFrom': om['id']}
            if mem['role'] == 'player' and not mem['entityId']: mem['role'] = 'spectator'
            mem['photo'] = om.get('photo'); mem['avatar'] = om.get('avatar', 'blue')
            c['members'].append(mem); db['sessions'][mem['token']] = {'type': 'member', 'leagueId': c['id'], 'memberId': mem['id']}
            om.setdefault('next', []).append({'leagueId': c['id'], 'token': mem['token']})
    db['leagues'].append(c); return c

LEARN_FIELDS = ['division', 'level', 'format', 'courts', 'gameMinutes', 'startTime', 'meetings', 'gamesPerSession', 'numSessions', 'sessionIntervalDays', 'teamCount']
def suggest(db, lid):
    loc = next((x for x in db['locations'] if x['id'] == lid), None)
    past = sorted([l for l in db['leagues'] if not lid or l.get('locationId') == lid], key=lambda x: x['createdAt'])
    out = dict(loc.get('defaults', {}) if loc else {})
    for f in LEARN_FIELDS:
        scores = defaultdict(float)
        for i, l in enumerate(past):
            v = len(l['teams']) if f == 'teamCount' else l.get(f)
            if v is None or v == '': continue
            scores[json.dumps(v)] += 1+i/len(past)
        if scores: out[f] = json.loads(max(scores, key=scores.get))
    if past: out['namePattern'] = past[-1]['name']
    return {'suggestion': out, 'basedOn': len(past)}
