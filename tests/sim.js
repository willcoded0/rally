// Full league simulation + stress/edge tests. Run: node tests/sim.js
process.env.DB_FILE = '/tmp/pb-sim.json'; require('fs').rmSync(process.env.DB_FILE, { force: true });
const { server, getDb } = require('./django-server');
const db_age = require('./django-server').ageScore;
const results = []; let fails = 0;
const check = (cond, msg) => { if (!cond) { fails++; console.log('  ✗', msg); } };

server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}/api/`;
  const call = async (p, m = 'GET', b, t) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b != null && m !== 'GET' ? (typeof b === 'string' ? b : JSON.stringify(b)) : undefined }); return { s: r.status, j: await r.json().catch(() => null) }; };
  const A = (await call('setup', 'POST', { username: 'Sue', password: 'secret1' })).j.token;
  const get = id => call('leagues/' + id, 'GET', null, A).then(r => r.j);

  // ---------- matrix: every division x level x format ----------
  console.log('Matrix: division x level x format');
  for (const division of ['womens', 'mens', 'mixed']) for (const level of ['beginner', 'intermediate', 'advanced']) for (const format of ['teams', 'scramble']) {
    const n = format === 'teams' ? 3 + Math.floor(Math.random() * 8) : 4 + Math.floor(Math.random() * 14);
    const courts = 1 + Math.floor(Math.random() * 5);
    const body = { name: `${division} ${level} ${format}`, division, level, format, courts, numSessions: 1 + Math.floor(Math.random() * 4), startDate: '2027-01-05' };
    if (format === 'teams') body.teamNames = Array.from({ length: n }, (_, i) => 'T' + i); else body.playerNames = Array.from({ length: n }, (_, i) => 'P' + i);
    const r = await call('leagues', 'POST', body, A); check(r.s === 200, `create ${body.name}`);
    const s = await call(`leagues/${r.j.id}/schedule`, 'POST', {}, A); check(s.s === 200, `schedule ${body.name}: ${JSON.stringify(s.j)}`);
    const L = await get(r.j.id);
    check(L.division === division && L.level === level && L.format === format, 'settings stored');
    check(/^[A-Z]{2}-[ACDEFGHJKMNPQRTUVWXY34679]{4}$/.test(L.joinCode), 'code format ' + L.joinCode);
    check(!/[0O1IL5SZB8]/.test(L.joinCode.slice(3)), 'no ambiguous chars ' + L.joinCode);
    check(L.sessions.length === L.numSessions, 'session count');
    for (const sess of L.sessions) {
      const byRound = {};
      for (const m of sess.matches) {
        check(m.court >= 1 && m.court <= courts, `court ${m.court} within ${courts}`);
        const ents = [...m.a, ...m.b];
        check(new Set(ents).size === ents.length, 'no entity on both sides');
        if (format === 'scramble') check(ents.length === 4, 'scramble = 4 players');
        (byRound[m.round] = byRound[m.round] || []).push(...ents);
      }
      for (const [rd, e] of Object.entries(byRound)) check(new Set(e).size === e.length, `${body.name} round ${rd} double-booked`);
      if (format === 'teams') check(sess.matches.length === n * (n - 1) / 2, `full RR ${n} teams = ${sess.matches.length}`);
      if (format === 'scramble') {
        const cnt = {}; sess.matches.forEach(m => [...m.a, ...m.b].forEach(p => cnt[p] = (cnt[p] || 0) + 1));
        const v = L.players.map(p => cnt[p.id] || 0); check(Math.max(...v) - Math.min(...v) <= 1, `scramble fair play counts ${v}`);
      }
    }
    // score everything, verify standings math
    for (const sess of L.sessions) for (const m of sess.matches) await call(`leagues/${L.id}/score`, 'POST', { matchId: m.id, scoreA: 11, scoreB: Math.floor(Math.random() * 10) }, A);
    const L2 = await get(L.id);
    const totW = L2.standings.reduce((a, r) => a + r.wins, 0), totL = L2.standings.reduce((a, r) => a + r.losses, 0);
    const games = L2.sessions.reduce((a, s) => a + s.matches.length, 0), per = format === 'scramble' ? 2 : 1;
    check(totW === games * per && totL === games * per, `W/L totals ${totW}/${totL} vs ${games}`);
    check(L2.standings.reduce((a, r) => a + r.pf, 0) === L2.standings.reduce((a, r) => a + r.pa, 0), 'PF == PA overall');
    const b = await call(`leagues/${L.id}/bracket`, 'POST', { size: Math.min(n, 6) }, A); check(b.s === 200, 'bracket create');
  }

  // ---------- user's specific scenarios ----------
  console.log('Scenarios from requirements');
  let r = await call('leagues', 'POST', { division: 'mens', level: 'intermediate', courts: 2, gamesPerSession: 16, teamNames: ['A', 'B', 'C', 'D'] }, A);
  await call(`leagues/${r.j.id}/schedule`, 'POST', {}, A); let L = await get(r.j.id);
  check(L.sessions[0].matches.length === 16, '4 mens teams -> 16 games (got ' + L.sessions[0].matches.length + ')');
  const pc = {}; L.sessions[0].matches.forEach(m => [...m.a, ...m.b].forEach(t => pc[t] = (pc[t] || 0) + 1)); check(Object.values(pc).every(v => v === 8), '16 games: each team plays 8 ' + JSON.stringify(Object.values(pc)));

  r = await call('leagues', 'POST', { division: 'womens', level: 'beginner', courts: 3, meetings: 2, teamNames: [1, 2, 3, 4, 5, 6, 7, 8].map(x => 'W' + x) }, A);
  await call(`leagues/${r.j.id}/schedule`, 'POST', {}, A); L = await get(r.j.id);
  const pc2 = {}; L.sessions[0].matches.forEach(m => [...m.a, ...m.b].forEach(t => pc2[t] = (pc2[t] || 0) + 1));
  check(L.sessions[0].matches.length === 56 && Object.values(pc2).every(v => v === 14), '8 teams twice: each plays 14');
  check(Math.max(...L.sessions[0].matches.map(m => m.court)) === 3, 'uses 3 courts');
  const pairs = {}; L.sessions[0].matches.forEach(m => { const k = [m.a[0], m.b[0]].sort().join(); pairs[k] = (pairs[k] || 0) + 1; }); check(Object.values(pairs).every(v => v === 2), 'each pair meets exactly twice');

  // 4-week league: same opponents, different order
  r = await call('leagues', 'POST', { division: 'mixed', level: 'advanced', courts: 2, numSessions: 4, startDate: '2027-03-01', teamNames: ['A', 'B', 'C', 'D', 'E', 'F'] }, A);
  await call(`leagues/${r.j.id}/schedule`, 'POST', {}, A); L = await get(r.j.id);
  const pset = s => s.matches.map(m => [m.a[0], m.b[0]].sort().join()).sort().join('|');
  const ord = s => s.matches.map(m => [m.a[0], m.b[0]].sort().join()).join('|');
  check(L.sessions.every(s => pset(s) === pset(L.sessions[0])), '4 weeks same opponents');
  check(new Set(L.sessions.map(ord)).size > 1, '4 weeks different order');
  check(L.sessions.map(s => s.date).join() === '2027-03-01,2027-03-08,2027-03-15,2027-03-22', 'weekly dates ' + L.sessions.map(s => s.date));
  // add a week and duplicate session
  await call(`leagues/${L.id}/schedule`, 'POST', { replace: false, count: 1 }, A);
  await call(`leagues/${L.id}/sessions/${L.sessions[0].id}/duplicate`, 'POST', {}, A);
  L = await get(L.id); check(L.sessions.length === 6, 'add week + dup session = 6, got ' + L.sessions.length);
  check(new Set(L.sessions.map(s => s.label)).size === 6, 'unique week labels ' + L.sessions.map(s => s.label));
  // one-day event
  r = await call('leagues', 'POST', { division: 'mixed', level: 'beginner', courts: 4, numSessions: 1, format: 'scramble', gamesPerSession: 6, playerNames: Array.from({ length: 13 }, (_, i) => 'S' + i) }, A);
  await call(`leagues/${r.j.id}/schedule`, 'POST', {}, A); L = await get(r.j.id);
  check(L.sessions.length === 1 && L.sessions[0].label === 'Event', 'one-day event label ' + L.sessions[0].label);
  check(Math.max(...L.sessions[0].matches.map(m => m.round)) === 6, 'scramble 6 rounds');

  // ---------- codes ----------
  console.log('Join codes');
  const code = L.joinCode;
  for (const v of [code, code.toLowerCase(), code.replace('-', ''), ' ' + code.toLowerCase().split('').join(' ') + ' ']) check((await call('join/' + encodeURIComponent(v))).s === 200, 'code variant ' + JSON.stringify(v));
  check((await call('join/ZZ-ZZZZ')).s === 404, 'bad code 404');
  const codes = new Set(); for (let i = 0; i < 40; i++) { const x = await call('leagues', 'POST', { division: 'mens', level: 'beginner', teamNames: ['a', 'b'] }, A); codes.add((await get(x.j.id)).joinCode); }
  check(codes.size === 40, 'unique codes');

  // ---------- permissions ----------
  console.log('Permissions');
  r = await call('leagues', 'POST', { division: 'womens', level: 'intermediate', courts: 2, teamNames: ['A', 'B', 'C', 'D'] }, A);
  await call(`leagues/${r.j.id}/schedule`, 'POST', {}, A); L = await get(r.j.id);
  const P = (await call('join/' + L.joinCode, 'POST', { name: 'Pat', role: 'player', entityId: L.teams[0].id })).j.token;
  const S = (await call('join/' + L.joinCode, 'POST', { name: 'Spec', role: 'spectator' })).j.token;
  const mine = L.sessions[0].matches.find(m => [...m.a, ...m.b].includes(L.teams[0].id));
  // ---------- score attribution + locking ----------
  { const sid = L.sessions[0].id; const lm = L.sessions[0].matches.find(m => [...m.a, ...m.b].includes(L.teams[0].id));
    check((await call(`leagues/${L.id}/score`, 'POST', { matchId: lm.id, scoreA: 11, scoreB: 4 }, P)).s === 200, 'player posts score');
    check((await call(`leagues/${L.id}/score`, 'POST', { matchId: lm.id, scoreA: 11, scoreB: 6 }, P)).s === 200, 'player can fix within window');
    let g = await get(L.id); let gm = g.sessions[0].matches.find(x => x.id === lm.id);
    check(gm.enteredBy === 'Pat' && gm.history.length === 2 && gm.history[1].prevB === 4, 'admin sees who entered and edit history');
    const pv = (await call('leagues/' + L.id, 'GET', null, P)).j.sessions[0].matches.find(x => x.id === lm.id);
    check(pv.history === undefined && pv.edits === 2 && pv.enteredBy === 'Pat', 'players see attribution but not full history');
    await call(`leagues/${L.id}/sessions/${sid}/lock`, 'POST', { locked: true }, A);
    check((await call(`leagues/${L.id}/score`, 'POST', { matchId: lm.id, scoreA: 2, scoreB: 11 }, P)).s === 423, 'locked week rejects player edit');
    check((await call(`leagues/${L.id}/score`, 'POST', { matchId: lm.id, scoreA: 11, scoreB: 7 }, A)).s === 200, 'admin can still correct locked score');
    g = await get(L.id); gm = g.sessions[0].matches.find(x => x.id === lm.id); check(gm.locked && gm.history.at(-1).role === 'admin' && gm.enteredBy === 'sue', 'admin correction logged by username');
    await call(`leagues/${L.id}/sessions/${sid}/lock`, 'POST', { locked: false }, A);
    await call('leagues/' + L.id, 'PUT', { lockHours: 1 }, A); check((await get(L.id)).lockHours === 1, 'lock window setting saved');
    const lg = db_age(L.id, lm.id); check(lg, 'aged score');
    check((await call(`leagues/${L.id}/score`, 'POST', { matchId: lm.id, scoreA: 1, scoreB: 11 }, P)).s === 423, 'score auto-locks after window');
    await call('leagues/' + L.id, 'PUT', { lockHours: 0 }, A);
    check((await call(`leagues/${L.id}/score`, 'POST', { matchId: lm.id, scoreA: 11, scoreB: 8 }, P)).s === 200, 'lock window "never" lets players edit');
    await call('leagues/' + L.id, 'PUT', { lockHours: 24 }, A); }
  // ---------- member visibility ----------
  { const all = (await call('members', 'GET', null, A)).j; const here = all.filter(x => x.leagueId === L.id);
    check(here.length === 2 && here.some(x => x.name === 'Pat' && x.entityName === 'A') && here.some(x => x.name === 'Spec' && x.role === 'spectator'), 'admin roster lists joined members with team');
    check(!JSON.stringify(all).includes('"token"'), 'roster never leaks member tokens');
    check((await call('members', 'GET', null, P)).s === 401 || (await call('members', 'GET', null, P)).s === 403, 'player cannot read roster');
    const li = (await call('leagues', 'GET', null, A)).j.find(x => x.id === L.id); check(li.members === 2 && li.playersJoined === 1, 'dashboard joined counts'); }
  const other = L.sessions[0].matches.find(m => ![...m.a, ...m.b].includes(L.teams[0].id));
  check((await call(`leagues/${L.id}/score`, 'POST', { matchId: mine.id, scoreA: 11, scoreB: 4 }, P)).s === 200, 'player scores own');
  check((await call(`leagues/${L.id}/score`, 'POST', { matchId: other.id, scoreA: 11, scoreB: 4 }, P)).s === 403, 'player blocked other');
  check((await call(`leagues/${L.id}/score`, 'POST', { matchId: mine.id, scoreA: 0, scoreB: 11 }, S)).s === 403, 'spectator blocked');
  for (const [p, m] of [['schedule', 'POST'], ['', 'PUT'], ['', 'DELETE'], ['bracket', 'POST'], ['regen-code', 'POST'], ['duplicate', 'POST'], ['teams', 'POST']]) check((await call(`leagues/${L.id}${p ? '/' + p : ''}`, m, {}, P)).s === 401, `player blocked ${m} ${p}`);
  check((await call('admins', 'GET', null, P)).s === 401, 'player cannot list admins');
  check((await call('leagues', 'GET', null, S)).s === 401, 'spectator cannot list leagues');
  const other2 = await call('leagues', 'POST', { teamNames: ['x', 'y'] }, A);
  check((await call('leagues/' + other2.j.id, 'GET', null, P)).s === 401, 'member cannot see other league');
  const spView = (await call('leagues/' + L.id, 'GET', null, S)).j; check(spView.joinCode === undefined && spView.members === undefined, 'spectator sees no code/members');
  // spectator-joining with entityId should not get scoring rights
  const S2 = (await call('join/' + L.joinCode, 'POST', { name: 'Sneaky', role: 'spectator', entityId: L.teams[0].id })).j.token;
  check((await call(`leagues/${L.id}/score`, 'POST', { matchId: mine.id, scoreA: 1, scoreB: 11 }, S2)).s === 403, 'sneaky spectator blocked');

  // co-admin parity & removal
  await call('admins', 'POST', { username: 'Co', password: 'secret2' }, A);
  const C = (await call('login', 'POST', { username: 'CO', password: 'secret2' })).j.token; check(!!C, 'co-admin login case-insensitive');
  check((await call(`leagues/${L.id}/schedule`, 'POST', {}, C)).s === 200, 'co-admin can schedule');
  const coId = (await call('admins', 'GET', null, A)).j.find(a => a.username === 'co').id;
  await call('admins/' + coId, 'DELETE', null, A); check((await call('leagues', 'GET', null, C)).s === 401, 'removed co-admin locked out');
  check((await call('admins', 'POST', { username: 'sue', password: 'whatever1' }, A)).s === 400, 'dup admin name');
  const meId = (await call('admins', 'GET', null, A)).j[0].id; check((await call('admins/' + meId, 'DELETE', null, A)).s === 400, 'cannot delete last admin');
  check((await call('setup', 'POST', { username: 'evil', password: 'secret9' })).s === 400, 'setup locked after first');
  check((await call('login', 'POST', { username: 'sue', password: 'wrong' })).s === 401, 'bad pw');

  // ---------- bad input ----------
  console.log('Bad input');
  L = await get(L.id); const m0 = L.sessions[0].matches[0];
  for (const bad of [{ scoreA: -1, scoreB: 5 }, { scoreA: 'abc', scoreB: 5 }, { scoreA: 5, scoreB: '' }, { scoreA: 1e9, scoreB: 3 }, { scoreA: 11, scoreB: 11 }, { scoreA: 1.5, scoreB: 11 }])
    check((await call(`leagues/${L.id}/score`, 'POST', { matchId: m0.id, ...bad }, A)).s === 400, 'reject score ' + JSON.stringify(bad));
  check((await call(`leagues/${L.id}/score`, 'POST', { matchId: 'nope', scoreA: 1, scoreB: 2 }, A)).s === 404, 'bad match id');
  check((await call('leagues', 'POST', '{not json', A)).s === 400, 'malformed json -> 400');
  check((await call('join/' + L.joinCode, 'POST', { name: '   ', role: 'player' })).s === 400, 'blank name');
  check((await call('join/' + L.joinCode, 'POST', { name: 'X', role: 'player', entityId: 'bogus' })).s === 400, 'player w/o team');
  let w = await call('leagues', 'POST', { division: 'hackers', level: 'god', courts: -5, gamesPerSession: -3, numSessions: 99999, teamNames: ['a', 'b'] }, A);
  let wl = await get(w.j.id); check(wl.courts >= 1 && wl.numSessions <= 52 && DIVISIONS_OK(wl), 'sanitized settings ' + JSON.stringify({ c: wl.courts, n: wl.numSessions, d: wl.division }));
  check((await call(`leagues/${w.j.id}/schedule`, 'POST', {}, A)).s === 200, 'schedule after sanitize');
  // too few
  w = await call('leagues', 'POST', { teamNames: ['solo'] }, A); check((await call(`leagues/${w.j.id}/schedule`, 'POST', {}, A)).s === 400, '1 team -> 400');
  w = await call('leagues', 'POST', { format: 'scramble', playerNames: ['a', 'b', 'c'] }, A); check((await call(`leagues/${w.j.id}/schedule`, 'POST', {}, A)).s === 400, '3 players -> 400');
  // XSS names stored raw, served as JSON (frontend escapes)
  w = await call('leagues', 'POST', { name: '<img src=x onerror=alert(1)>', teamNames: ['<b>x</b>', 'y'] }, A); check(w.s === 200, 'xss name accepted as data');

  // ---------- mid-season changes ----------
  console.log('Mid-season changes');
  r = await call('leagues', 'POST', { courts: 2, numSessions: 2, teamNames: ['A', 'B', 'C', 'D'] }, A);
  await call(`leagues/${r.j.id}/schedule`, 'POST', {}, A); L = await get(r.j.id);
  for (const m of L.sessions[0].matches) await call(`leagues/${L.id}/score`, 'POST', { matchId: m.id, scoreA: 11, scoreB: 3 }, A);
  await call(`leagues/${L.id}/teams/${L.teams[0].id}`, 'DELETE', null, A);
  let rr = await call('leagues/' + L.id, 'GET', null, A); check(rr.s === 200, 'league loads after team delete');
  check(rr.j.standings.length === 3, 'standings drop deleted team');
  check((await call(`leagues/${L.id}/bracket`, 'POST', { size: 8 }, A)).s === 200, 'bracket after team delete');
  // bracket with byes & scoring advance
  r = await call('leagues', 'POST', { courts: 2, teamNames: ['A', 'B', 'C', 'D', 'E'] }, A);
  await call(`leagues/${r.j.id}/schedule`, 'POST', {}, A); await call(`leagues/${r.j.id}/bracket`, 'POST', { size: 5 }, A); L = await get(r.j.id);
  check(L.bracket.rounds.length === 3, 'bracket 5 -> 3 rounds');
  for (let k = 0; k < 4; k++) { L = await get(L.id); for (const m of L.bracket.rounds.flat()) if (m.a && m.b && m.scoreA == null) await call(`leagues/${L.id}/score`, 'POST', { matchId: m.id, scoreA: 11, scoreB: 7 }, A); }
  L = await get(L.id); check(!!L.bracket.rounds.at(-1)[0].winner, 'bracket produces champion');
  // player can score bracket match only if in it
  // regen code invalidates old
  const oldCode = L.joinCode; await call(`leagues/${L.id}/regen-code`, 'POST', {}, A);
  check((await call('join/' + oldCode)).s === 404, 'old code dead after regen');
  // duplicate league keeps settings, new code, no scores
  const d = await call(`leagues/${L.id}/duplicate`, 'POST', { name: 'Copy', keepRoster: true }, A); const D = await get(d.j.id);
  check(D.sessions.length === 0 && !D.bracket && D.joinCode !== L.joinCode && D.teams.length === L.teams.length, 'duplicate league clean');

  // ---------- concurrency ----------
  console.log('Concurrency');
  r = await call('leagues', 'POST', { format: 'scramble', courts: 6, gamesPerSession: 10, playerNames: Array.from({ length: 24 }, (_, i) => 'Q' + i) }, A);
  await call(`leagues/${r.j.id}/schedule`, 'POST', {}, A); L = await get(r.j.id);
  const joins = await Promise.all(Array.from({ length: 30 }, (_, i) => call('join/' + L.joinCode, 'POST', { name: 'J' + i, role: i % 3 ? 'player' : 'spectator' })));
  check(joins.every(x => x.s === 200), '30 concurrent joins');
  const t0 = Date.now();
  const posts = await Promise.all(L.sessions[0].matches.map(m => call(`leagues/${L.id}/score`, 'POST', { matchId: m.id, scoreA: 11, scoreB: 9 }, A)));
  check(posts.every(x => x.s === 200), 'concurrent scores');
  L = await get(L.id); check(L.sessions[0].matches.every(m => m.scoreA === 11), 'all concurrent scores persisted');
  console.log('  60 score posts in', Date.now() - t0, 'ms');
  await new Promise(r => setTimeout(r, 120));
  const raw = getDb(); check(raw.leagues.length > 40, 'persisted to disk');

  // suggest learns
  const sg = (await call('suggest', 'GET', null, A)).j; check(sg.basedOn > 0 && sg.suggestion.courts, 'suggest works');

  // ---------- one league, many divisions (all players in the same league) ----------
  console.log('Seasons');
  const combos = [['womens', 'beginner'], ['womens', 'intermediate'], ['mens', 'beginner'], ['mens', 'intermediate'], ['mixed', 'advanced'], ['mixed', 'beginner']];
  const sres = await call('seasons', 'POST', { seasonName: 'Spring League', courts: 3, numSessions: 4, startDate: '2027-04-01', divisions: combos.map(([division, level], i) => ({ division, level, format: i === 5 ? 'scramble' : 'teams', teamNames: ['A', 'B', 'C', 'D', 'E'], playerNames: Array.from({ length: 9 }, (_, k) => 'S' + k) })) }, A);
  check(sres.s === 200 && sres.j.ids.length === 6, 'season with 6 divisions');
  const kids = await Promise.all(sres.j.ids.map(get));
  check(new Set(kids.map(k => k.joinCode)).size === 6, 'unique code per division');
  check(kids.every(k => k.seasonName === 'Spring League' && k.siblings.length === 6), 'siblings linked');
  for (const k of kids) check((await call(`leagues/${k.id}/schedule`, 'POST', {}, A)).s === 200, 'schedule division ' + k.name);
  const sp1 = (await call('join/' + kids[0].joinCode, 'POST', { name: 'Ann', role: 'player', entityId: kids[0].teams[0].id })).j.token;
  const sibView = await call('leagues/' + kids[2].id, 'GET', null, sp1);
  check(sibView.s === 200 && sibView.j.me.role === 'spectator' && sibView.j.me.visiting, 'player can view sibling division read-only');
  const k2 = await get(kids[2].id);
  check((await call(`leagues/${k2.id}/score`, 'POST', { matchId: k2.sessions[0].matches[0].id, scoreA: 11, scoreB: 3 }, sp1)).s === 403, 'visitor cannot score sibling division');
  const outsider = await call('leagues', 'POST', { teamNames: ['x', 'y'] }, A);
  check((await call('leagues/' + outsider.j.id, 'GET', null, sp1)).s === 401, 'cannot view league outside season');
  const sd = await call(`seasons/${sres.j.seasonId}/duplicate`, 'POST', { name: 'Summer League', keepRoster: true }, A);
  check(sd.s === 200 && sd.j.ids.length === 6, 'duplicate whole league');
  const dk = await get(sd.j.ids[0]); check(dk.seasonName === 'Summer League' && dk.sessions.length === 0 && dk.joinCode !== kids[0].joinCode, 'duplicate season clean');
  check((await call('seasons', 'POST', { seasonName: 'x', divisions: [] }, A)).s === 400, 'empty season rejected');
  check((await call('seasons', 'POST', { seasonName: 'x', divisions: [{}] }, sp1)).s === 401, 'player cannot create season');

  // ---------- main admin protection ----------
  console.log('Main admin');
  await call('admins', 'POST', { username: 'co2', password: 'secret2' }, A);
  const C2 = (await call('login', 'POST', { username: 'co2', password: 'secret2' })).j.token;
  let admins = (await call('admins', 'GET', null, A)).j; const owner = admins.find(x => x.role === 'admin'), co2 = admins.find(x => x.username === 'co2');
  check((await call('admins/' + owner.id, 'DELETE', null, C2)).s === 403, 'co-admin cannot delete main admin');
  check((await call(`admins/${owner.id}/make-owner`, 'POST', {}, C2)).s === 403, 'co-admin cannot seize main admin');
  check((await call('admins/' + owner.id, 'DELETE', null, A)).s === 400, 'main admin cannot delete self without handover');
  check((await call(`admins/${co2.id}/make-owner`, 'POST', {}, A)).s === 200, 'handover works');
  admins = (await call('admins', 'GET', null, A)).j; check(admins.filter(x => x.role === 'admin').length === 1 && admins.find(x => x.role === 'admin').username === 'co2', 'exactly one main admin after handover');
  check((await call('admins/' + owner.id, 'DELETE', null, C2)).s === 200, 'new main admin can remove old one');

  console.log(fails ? `\n${fails} FAILURES` : '\nALL SIM CHECKS PASSED'); server.close(); process.exit(fails ? 1 : 0);
});
function DIVISIONS_OK(l) { return ['womens', 'mens', 'mixed'].includes(l.division) && ['beginner', 'intermediate', 'advanced'].includes(l.level); }
