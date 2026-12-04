"""OpenStreetMap venue search, entirely Python. Configurable providers and bounded caches."""
import difflib, json, math, os, re, threading, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.request import Request, urlopen
from urllib.parse import urlencode
UA = 'RallyPickleball/2.0 (https://pickleball.batmap.win)'
PHOTON = os.environ.get('PHOTON_URL', 'https://photon.komoot.io').rstrip('/')
cache = {}; lock = threading.Lock(); photon_down = 0
LABEL = {'pickleball': 'Pickleball courts', 'tennis': 'Tennis courts', 'gym': 'Gym', 'rec': 'Sports center', 'other': 'Venue'}
VOCAB = 'pickleball tennis court courts center centre park recreation community club country athletic sports fitness gym school high middle elementary church racquet street avenue road drive boulevard lane parkway highway north south east west central memorial municipal county city township village lake river riverside heights hills valley field fields complex facility indoor outdoor family senior university college academy lifetime planet anytime crunch'.split()
ALIASES = {'st': 'street', 'ave': 'avenue', 'rd': 'road', 'dr': 'drive', 'blvd': 'boulevard', 'ln': 'lane', 'pkwy': 'parkway', 'ctr': 'center', 'prk': 'park', 'rec': 'recreation', 'pb': 'pickleball', 'n': 'north', 's': 'south', 'e': 'east', 'w': 'west', 'pickelball': 'pickleball', 'picklball': 'pickleball', 'tenis': 'tennis', 'cental': 'central'}
def cached(key, ttl, fn):
    with lock:
        hit = cache.get(key)
        if hit and time.time()-hit[0] < ttl: return hit[1]
    value = fn()
    with lock:
        if len(cache) >= 500: cache.pop(next(iter(cache)))
        cache[key] = (time.time(), value)
    return value

def get_json(url, data=None, timeout=10):
    req = Request(url, data=data, headers={'User-Agent': UA, **({'Content-Type': 'application/x-www-form-urlencoded'} if data else {})})
    with urlopen(req, timeout=timeout) as r: return json.load(r)
def photon(path, params):
    global photon_down
    if time.time() < photon_down: raise OSError('Photon cooling down')
    try: return get_json(PHOTON+path+'?'+urlencode(params), timeout=6)
    except Exception:
        photon_down = time.time()+600
        raise

def dist(a, b, c, d):
    t = math.radians
    h = math.sin(t(c-a)/2)**2+math.cos(t(a))*math.cos(t(c))*math.sin(t(d-b)/2)**2
    return round(12742000*math.asin(min(1, math.sqrt(h))))
def coords(lat, lon):
    lat, lon = float(lat), float(lon)
    if not math.isfinite(lat) or not math.isfinite(lon) or abs(lat)>90 or abs(lon)>180: raise ValueError('Bad location')
    return lat, lon

def kind(name='', value=''):
    s = (name+' '+value).lower()
    if 'pickle' in s: return 'pickleball'
    if 'table tennis' in s: return 'other'
    if 'tennis' in s or 'padel' in s: return 'tennis'
    if any(w in s for w in ['fitness', 'gym']): return 'gym'
    if any(w in s for w in ['sports_centre', 'sports_hall', 'recreation', 'sports center']): return 'rec'
    return 'other'
def addr(a):
    return ', '.join(filter(None, [' '.join(filter(None, [a.get('house_number') or a.get('housenumber'), a.get('road') or a.get('street')])), a.get('city') or a.get('town') or a.get('village') or a.get('locality'), a.get('state'), a.get('postcode')]))
def from_ph(f):
    p = f.get('properties', {}); lon, lat = f['geometry']['coordinates']
    name = p.get('name', '') if p.get('osm_key') not in ['place', 'highway', 'boundary'] else ''
    return {'id': f"osm:{dict(N='node', W='way', R='relation').get(p.get('osm_type'), 'node')}/{p.get('osm_id')}", 'name': name, 'address': addr(p), 'lat': lat, 'lon': lon, 'kind': kind(p.get('name', ''), p.get('osm_value', '')), 'courts': None}
def search_raw(q, lat=None, lon=None, bounded=False, radius=.6):
    params = {'q': q, 'limit': 10, 'lang': 'en'}
    box = None
    if lat is not None:
        params.update(lat=lat, lon=lon)
        box = [lon-radius*1.4, lat-radius, lon+radius*1.4, lat+radius]
        if bounded: params['bbox'] = ','.join(map(str, box))
    return [from_ph(x) for x in photon('/api/', params).get('features', [])]
def correct(q):
    def fix(w):
        lw = w.lower().rstrip('.,')
        if lw in ALIASES: return ALIASES[lw]
        if len(lw)<4 or re.search(r'\d', lw) or lw in VOCAB: return w
        best = difflib.get_close_matches(lw, VOCAB, n=1, cutoff=.82)
        return best[0] if best else w
    return ' '.join(fix(w) for w in q.split())
def search(q, lat=None, lon=None):
    q = str(q).strip()[:120]
    if len(q)<3: return {'corrected': None, 'results': []}
    if lat is not None and lon is not None: lat, lon = coords(lat, lon)
    else: lat = lon = None
    fixed = correct(q)
    def run():
        out = search_raw(fixed, lat, lon, lat is not None)
        if not out: out = search_raw(q, lat, lon, False)
        if not out and lat is not None:
            words = fixed.split(); unknown = [w for w in words if w.lower() not in VOCAB and not re.search(r'\d', w)]
            for w in unknown[:2]:
                qq = ' '.join(x for x in words if x != w)
                if len(qq) >= 3: out = search_raw(qq, lat, lon, True)
                if out: break
        seen = set(); res = []
        for x in out:
            x['full'] = ', '.join(filter(None, [x['name'], x['address']]))
            if not x['full'] or x['full'] in seen: continue
            seen.add(x['full']); x['distance'] = dist(lat, lon, x['lat'], x['lon']) if lat is not None else None
            res.append(x)
        if lat is not None: res.sort(key=lambda x: x['distance'])
        return {'corrected': fixed if fixed.lower()!=q.lower() else None, 'results': res[:8]}
    return cached(('s', q.lower(), lat, lon), 86400, run)
def reverse(lat, lon):
    lat, lon = coords(lat, lon)
    def run():
        f = photon('/reverse', {'lat': lat, 'lon': lon, 'limit': 1})['features'][0]
        return {'address': from_ph(f)['address']}
    return cached(('r', round(lat, 4), round(lon, 4)), 604800, run)
def nearby(lat, lon, radius=None, deep=False):
    lat, lon = coords(lat, lon); radius = min(25000, max(1000, float(radius or 8000)))
    def run():
        out = []; success = False; provider_ok = False
        if deep:
            query = f'[out:json][timeout:20];(nwr[sport~"pickleball|tennis|padel"](around:{int(radius)},{lat},{lon});nwr[leisure~"^(sports_centre|fitness_centre|sports_hall)$"](around:{int(radius)},{lat},{lon}););out center tags 300;'
            endpoints = os.environ.get('OVERPASS_URLS', 'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter').split(',')
            with ThreadPoolExecutor(max_workers=2) as pool:
                futures = [pool.submit(get_json, u, urlencode({'data': query}).encode(), 24) for u in endpoints]
                for fut in as_completed(futures):
                    try:
                        els = fut.result()['elements']; success = True
                        for e in els:
                            t = e.get('tags', {}); c = e.get('center', e); k = kind(t.get('name', ''), t.get('sport', '')+' '+t.get('leisure', ''))
                            if k == 'other' or ('parking' in t.get('name', '').lower()): continue
                            name = t.get('name', '')
                            if not name and k not in ['tennis', 'pickleball']: continue
                            a = {key.removeprefix('addr:'): v for key, v in t.items() if key.startswith('addr:')}
                            out.append({'id': f"osm:{e['type']}/{e['id']}", 'name': name, 'kind': k, 'address': addr(a), 'lat': c['lat'], 'lon': c['lon'], 'courts': int(t['courts']) if str(t.get('courts', '')).isdigit() else None})
                        break
                    except Exception: continue
        if not out:
            for q in ['pickleball', 'tennis', 'gym', 'recreation center']:
                try:
                    out.extend(search_raw(q, lat, lon, True, radius/111000))
                    provider_ok = True
                except Exception: continue
        if not success and not provider_ok: raise OSError('Map search is temporarily unavailable')
        seen = set(); res = []
        for x in out:
            if x['id'] in seen or x['kind'] == 'other' or re.search(r'parking|table tennis', x['name'], re.I): continue
            seen.add(x['id']); x['distance'] = dist(lat, lon, x['lat'], x['lon'])
            if x['distance'] > radius: continue
            cluster = next((v for v in res if v['kind']==x['kind'] and (not v['name'] or not x['name'] or v['name']==x['name']) and dist(v['lat'], v['lon'], x['lat'], x['lon'])<150), None)
            if cluster: cluster['courts'] = (cluster.get('courts') or 1)+1; cluster['name'] = cluster['name'] or x['name']; continue
            res.append(x)
        for x in res:
            x['unnamed'] = not x['name']; x['name'] = x['name'] or LABEL[x['kind']]; x['label'] = LABEL[x['kind']]
        rank = {'pickleball': 0, 'tennis': 1, 'rec': 2, 'gym': 3}
        res.sort(key=lambda x: rank.get(x['kind'], 4)+x['distance']/3000)
        return {'results': res[:40], 'deep': success}
    return cached(('n', round(lat, 2), round(lon, 2), radius, deep), 3600, run)
