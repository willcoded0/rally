"""Small session tools, independent of scheduling and score data."""
import re
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from . import domain as d

STATUSES = ('going', 'not-going', 'unsure')

def timezone_name(value):
    value = str(value or '').strip()
    try: ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError): raise ValueError('Choose a valid venue timezone')
    return value

def players(l): return [m for m in l['members'] if m['role'] == 'player']

def entries(l, se):
    raw = se.get('rsvps', {})
    return [(m, raw.get(m['id'], {})) for m in players(l)]

def summary(l, se, member_id=None):
    rows = entries(l, se)
    counts = {s: sum(r.get('status') == s for _, r in rows) for s in (*STATUSES, 'waitlisted')}
    counts['unanswered'] = sum(not r.get('status') for _, r in rows)
    queue = sorted([(m, r) for m, r in rows if r.get('status') == 'waitlisted'], key=lambda x: (x[1].get('queuedAt', 0), x[0]['id']))
    mine = se.get('rsvps', {}).get(member_id, {})
    return {'counts': counts, 'mine': mine.get('status'), 'position': next((i+1 for i, (m, _) in enumerate(queue) if m['id'] == member_id), None), 'registered': len(rows)}

def public_session(l, se, admin, member_id=None):
    out = {k: v for k, v in se.items() if k not in ['rsvps', 'announcementHistory', 'announcement']}
    pin = se.get('announcement')
    if pin and (not pin.get('expiresAt') or pin['expiresAt'] > d.now()): out['announcement'] = pin
    if admin: out['announcementHistory'] = se.get('announcementHistory', [])
    out['attendance'] = summary(l, se, member_id)
    return out

def roster(l, se, admin=False):
    rows = entries(l, se)
    queue = sorted([(m, r) for m, r in rows if r.get('status') == 'waitlisted'], key=lambda x: (x[1].get('queuedAt', 0), x[0]['id']))
    positions = {m['id']: i+1 for i, (m, _) in enumerate(queue)}
    ents = {x['id']: x['name'] for x in l['teams']+l['players']}
    out = [{**{k: m.get(k) for k in ['id', 'name', 'photo', 'avatar']}, 'entityName': ents.get(m.get('entityId')), 'status': r.get('status'), 'position': positions.get(m['id']), **({'by': r.get('by'), 'at': r.get('at')} if admin else {})} for m, r in rows]
    return sorted(out, key=lambda x: (0 if x['status'] == 'waitlisted' else 1, x['position'] or 0, x['name'].casefold()))

def respond(l, se, member, status, by, promote=False):
    if status not in STATUSES: raise ValueError('Choose Going, Not going or Unsure')
    if member['role'] != 'player': raise ValueError('Only players can respond')
    current = se.get('rsvps', {}).get(member['id'], {})
    capacity = se.get('capacity', 0)
    used = sum(r.get('status') == 'going' and m['id'] != member['id'] for m, r in entries(l, se))
    queued = any(r.get('status') == 'waitlisted' and m['id'] != member['id'] for m, r in entries(l, se))
    if status == 'going' and not promote and (current.get('status') == 'waitlisted' or (capacity and queued and current.get('status') != 'going')):
        status = 'waitlisted'
    if status == 'going' and capacity and used >= capacity:
        if promote: raise ValueError('The session is full. Free a place before promoting a player.')
        status = 'waitlisted'
    at = d.now()
    record = {'status': status, 'at': at, 'by': by}
    if status == 'waitlisted':
        # Strictly increasing queue stamps keep simultaneous requests in arrival order.
        latest = max((r.get('queuedAt', 0) for _, r in entries(l, se)), default=0)
        record['queuedAt'] = current.get('queuedAt') if current.get('status') == 'waitlisted' else max(at, latest+1)
    se.setdefault('rsvps', {})[member['id']] = record
    return summary(l, se, member['id'])

def update_details(l, se, body, author):
    # Validate everything before changing this session.
    tz = timezone_name(body['timezone']) if 'timezone' in body else None
    capacity = se.get('capacity', 0)
    if 'capacity' in body:
        v = body['capacity']
        if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= 500: raise ValueError('Capacity must be a whole number from 0 to 500')
        capacity = v
        if capacity and summary(l, se)['counts']['going'] > capacity: raise ValueError('Capacity cannot be lower than the number already going')
    notes = str(body.get('notes', se.get('notes', ''))).strip()
    if len(notes) > 1500: raise ValueError('Keep arrival instructions under 1500 characters')
    text = str(body.get('announcement', (se.get('announcement') or {}).get('text', ''))).strip()
    if len(text) > 500: raise ValueError('Keep the pinned update under 500 characters')
    expiry = body.get('expiresAt', (se.get('announcement') or {}).get('expiresAt'))
    if expiry is not None and (isinstance(expiry, bool) or not isinstance(expiry, int) or expiry <= d.now()):
        # An existing expired pin can be cleared or left untouched.
        if 'expiresAt' in body and text: raise ValueError('Choose an expiry in the future')
    if tz: l['timezone'] = tz
    se.update(notes=notes, capacity=capacity)
    old_pin = se.get('announcement') or {}
    if ('announcement' in body or 'expiresAt' in body) and (text != old_pin.get('text', '') or expiry != old_pin.get('expiresAt')):
        pin = {'text': text, 'by': author, 'at': d.now(), 'expiresAt': expiry} if text else None
        se['announcement'] = pin
        se.setdefault('announcementHistory', []).append(pin or {'text': '', 'by': author, 'at': d.now(), 'expiresAt': None})
        se['announcementHistory'] = se['announcementHistory'][-20:]
    se['detailsUpdatedAt'] = d.now()
    se['calendarSequence'] = se.get('calendarSequence', 0)+1


def ics_escape(text):
    text = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]', '', str(text or ''))
    return text.replace('\\', '\\\\').replace('\r\n', '\n').replace('\r', '\n').replace('\n', '\\n').replace(';', '\\;').replace(',', '\\,')

def fold_line(line):
    # RFC 5545 folding counts UTF-8 octets, never split a code point.
    lines = []; part = ''
    for char in line:
        if len((part+char).encode('utf-8')) > 75:
            lines.append(part); part = ' '
        part += char
    lines.append(part)
    return '\r\n'.join(lines)

def calendar(l, sessions, location, app_url=None):
    tz = ZoneInfo(timezone_name(l.get('timezone')))
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rally//League Calendar//EN', 'CALSCALE:GREGORIAN']
    for se in sessions:
        if not se.get('date'): raise ValueError('Set a date for every selected session before exporting')
        start_time = se['matches'][0]['time'] if se['matches'] else l['startTime']
        local = datetime.fromisoformat(se['date']+'T'+start_time).replace(tzinfo=tz)
        start = local.astimezone(timezone.utc)
        if start.astimezone(tz).replace(tzinfo=None) != local.replace(tzinfo=None): raise ValueError('This start time does not exist because of daylight saving. Ask the organizer to correct it.')
        # Slots are ordered in the generated schedule; count midnight rollovers.
        h, m = map(int, start_time.split(':')); first = h*60+m; last = first; day = 0
        for mt in se['matches']:
            h, m = map(int, mt['time'].split(':')); value = h*60+m+day*1440
            if value < last: day += 1; value += 1440
            last = value
        end = start+timedelta(minutes=max(l['gameMinutes'], last-first+l['gameMinutes']))
        venue = ', '.join(filter(None, [(location or {}).get('name'), (location or {}).get('address')]))
        description = '\n'.join(filter(None, [f"{l['division'].title()} · {l['level'].title()}", se.get('notes'), app_url, 'Downloaded snapshot. Changes in Rally do not automatically update this calendar entry.']))
        lines += ['BEGIN:VEVENT', f"UID:{l['id']}-{se['id']}@rally.pickleball", f'DTSTAMP:{stamp}', f"SEQUENCE:{se.get('calendarSequence', 0)}", 'DTSTART:'+start.strftime('%Y%m%dT%H%M%SZ'), 'DTEND:'+end.strftime('%Y%m%dT%H%M%SZ'), 'SUMMARY:'+ics_escape(l['name']+' · '+se['label']), 'LOCATION:'+ics_escape(venue), 'DESCRIPTION:'+ics_escape(description), 'END:VEVENT']
    lines += ['END:VCALENDAR']
    return '\r\n'.join(fold_line(x) for x in lines)+'\r\n'
