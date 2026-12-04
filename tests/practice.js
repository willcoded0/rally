// Practice run of a realistic season, end to end through the API, reporting anything that looks off.
// Run: node tests/practice.js
process.env.DB_FILE = '/tmp/pb-practice.json'; require('fs').rmSync(process.env.DB_FILE, { force: true });
const { server, getDb } = require('./django-server');
const findings = []; let fails = 0;
const check = (ok, msg) => { if (!ok) { fails++; console.log('  ✗', msg); } };
const observe = msg => { findings.push(msg); console.log('  •', msg); };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];

server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}/api/`;
  const call = async (p, m = 'GET', b, t) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b != null && m !== 'GET' ? JSON.stringify(b) : undefined }); return { s: r.status, j: await r.json().catch(() => null) }; };
  const A = (await call('setup', 'POST', { username: 'sue', password: 'practice1' })).j.token;
  const get = (id, t = A) => call('leagues/' + id, 'GET', null, t).then(r => r.j);

  console.log('1. Sue sets up "Tuesday Night League" with three divisions');
  const venue = (await call('locations', 'POST', { name: 'Riverside Rec Center', address: '100 River Rd', defaults: { courts: 3, startTime: '18:00', gameMinutes: 20 } }, A)).j;
  const women = ['Dink Dynasty', 'Kitchen Queens', 'Net Ninjas', 'Third Shot Drop', 'Lob Squad', 'Paddle Battle'];
  const mixed = ['Smash Bros', 'Drop It Like Its Hot', 'Pickled', 'Big Dill', 'Volley Llamas'];
  const men = ['Al', 'Bob', 'Carlos', 'Dev', 'Eli', 'Frank', 'Gus', 'Hank', 'Ike', 'Jay', 'Ken', 'Lou', 'Moe'];
  const sea = await call('seasons', 'POST', { seasonName: 'Tuesday Night League', locationId: venue.id, startDate: '2027-01-05', startTime: '18:00', numSessions: 6, sessionIntervalDays: 7, divisions: [
    { name: "Women's Beginner", division: 'womens', level: 'beginner', format: 'teams', courts: 3, teamNames: women },
    { name: 'Mixed Intermediate', division: 'mixed', level: 'intermediate', format: 'teams', courts: 2, teamNames: mixed },
    { name: "Men's Advanced Scramble", division: 'mens', level: 'advanced', format: 'scramble', courts: 3, gamesPerSession: 6, playerNames: men },
  ] }, A);
  check(sea.s === 200 && sea.j.ids.length === 3, 'season with 3 divisions created');
  const [WID, XID, MID] = sea.j.ids;
  for (const id of sea.j.ids) check((await call(`leagues/${id}/schedule`, 'POST', {}, A)).s === 200, 'schedule generated');
  let W = await get(WID), X = await get(XID), M = await get(MID);
  console.log(`   Women ${W.sessions.length} weeks x ${W.sessions[0].matches.length} games, Mixed ${X.sessions.length} x ${X.sessions[0].matches.length}, Men scramble ${M.sessions.length} x ${M.sessions[0].matches.length}`);

  console.log('2. Schedule sanity');
  for (const L of [W, X, M]) {
    for (const s of L.sessions) {
      const byRound = {}; s.matches.forEach(m => (byRound[m.round] = byRound[m.round] || []).push(m));
      for (const [r, ms] of Object.entries(byRound)) {
        const ids = ms.flatMap(m => [...m.a, ...m.b]); check(new Set(ids).size === ids.length, `${L.name} ${s.label} round ${r}: nobody double-booked`);
        check(ms.length <= L.courts, `${L.name} round ${r} fits on ${L.courts} courts`);
        check(new Set(ms.map(m => m.court)).size === ms.length, `${L.name} round ${r} distinct courts`);
      }
      const per = {}; s.matches.forEach(m => [...m.a, ...m.b].forEach(e => (per[e] = (per[e] || 0) + 1)));
      const counts = (L.format === 'teams' ? L.teams : L.players).map(e => per[e.id] || 0);
      if (Math.max(...counts) - Math.min(...counts) > 1) observe(`${L.name} ${s.label}: uneven games per ${L.format === 'teams' ? 'team' : 'player'} (${Math.min(...counts)}–${Math.max(...counts)})`);
      if (s === L.sessions[0]) {
        const rounds = Math.max(...s.matches.map(m => m.round)); const end = s.matches.find(m => m.round === rounds).time;
        console.log(`   ${L.name}: ${s.matches.length} games, ${rounds} rounds, 6:00 PM → last game ${end}, games per ${L.format === 'teams' ? 'team' : 'player'} ${Math.min(...counts)}–${Math.max(...counts)}`);
        if (L.format === 'teams' && L.teams.length % 2) { const idle = rounds * L.courts - s.matches.length; if (idle) observe(`${L.name}: odd team count leaves ${idle} empty court-slot(s) a night (byes)`); }
      }
    }
    if (L.sessions.length > 1 && L.format === 'teams') {
      const ord = s => s.matches.map(m => [m.a[0], m.b[0]].sort().join()).join('|');
      check(new Set(L.sessions.map(ord)).size > 1, `${L.name}: weeks use a different order`);
    }
    check(L.sessions.every((s, i) => s.date === new Date(Date.UTC(2027, 0, 5 + 7 * i)).toISOString().slice(0, 10)), `${L.name}: Tuesdays 7 days apart`);
  }

  console.log('3. Players join by code (two per team, some spectators, typos in codes)');
  const tokens = {}; // entityId -> [token]
  const joinAll = async (L, people) => {
    for (const [name, role, ent] of people) {
      const code = rnd() < 0.3 ? L.joinCode.toLowerCase().replace('-', ' ') : L.joinCode;
      const r = await call('join/' + encodeURIComponent(code), 'POST', { name, role, entityId: ent });
      check(r.s === 200, `${name} joins ${L.name}`); if (ent) (tokens[ent] = tokens[ent] || []).push({ name, t: r.j.token, lid: L.id });
    }
  };
  const first = ['Amy', 'Beth', 'Cara', 'Dana', 'Erin', 'Fay', 'Gina', 'Hope', 'Ivy', 'Jill', 'Kim', 'Liz', 'Mia', 'Nora', 'Opal', 'Pam', 'Quin', 'Rose', 'Sara', 'Tess'];
  let k = 0;
  await joinAll(W, W.teams.flatMap(t => [[first[k++ % 20] + ' W', 'player', t.id], [first[k++ % 20] + ' W2', 'player', t.id]]).concat([['Grandma Jo', 'spectator']]));
  await joinAll(X, X.teams.flatMap(t => [[first[k++ % 20] + ' X', 'player', t.id], ['Partner of ' + t.name, 'player', t.id]]));
  await joinAll(M, M.players.slice(0, 11).map(p => [p.name, 'player', p.id]).concat([['Coach Ray', 'spectator']]));
  const ppl = (await call('members', 'GET', null, A)).j;
  console.log(`   ${ppl.length} people joined; Sue's People tab shows ${new Set(ppl.map(p => p.leagueId)).size} divisions`);
  check(ppl.length === 12 + 1 + 10 + 12, 'all joins visible to Sue');
  const noApp = M.players.slice(11).map(p => p.name); observe(`Scramble players ${noApp.join(', ')} never joined the app, so only Sue can post their games`);

  console.log('4. Six weeks of play');
  const realistic = () => { const win = pick([11, 11, 11, 11, 15]); let lose = Math.floor(rnd() * (win - 1)); if (win === 11 && rnd() < 0.2) return rnd() < 0.5 ? [12, 10] : [10, 12]; return rnd() < 0.5 ? [win, lose] : [lose, win]; };
  const stats = { flagged: 0, player: 0, sue: 0, rejected: 0, fixes: 0, lockedOut: 0, disputes: 0 };
  for (let w = 0; w < 6; w++) {
    for (const L0 of [W, X, M]) {
      const L = await get(L0.id); const s = L.sessions[w];
      for (const m of s.matches) {
        const reporters = [...m.a, ...m.b].flatMap(e => tokens[e] || []);
        const [a, b] = realistic();
        if (!reporters.length) { await call(`leagues/${L.id}/score`, 'POST', { matchId: m.id, scoreA: a, scoreB: b }, A); stats.sue++; continue; }
        const rep = pick(reporters);
        if (rnd() < 0.05) { const bad = await call(`leagues/${L.id}/score`, 'POST', { matchId: m.id, scoreA: 111, scoreB: b }, rep.t); check(bad.s === 400, 'fat-finger 111 rejected'); stats.rejected++; }
        if (rnd() < 0.03) { const tie = await call(`leagues/${L.id}/score`, 'POST', { matchId: m.id, scoreA: 9, scoreB: 9 }, rep.t); check(tie.s === 400, 'tie rejected'); stats.rejected++; }
        check((await call(`leagues/${L.id}/score`, 'POST', { matchId: m.id, scoreA: a, scoreB: b }, rep.t)).s === 200, 'player posts own game'); stats.player++;
        // opponent disagrees ~8% of the time and overwrites
        if (rnd() < 0.08) {
          const opp = reporters.find(x => !(m.a.includes(Object.keys(tokens).find(e => tokens[e].includes(rep))) ? m.a : m.b).some(e => (tokens[e] || []).includes(x)));
          if (opp) { await call(`leagues/${L.id}/score`, 'POST', { matchId: m.id, scoreA: b, scoreB: a }, opp.t); stats.disputes++; }
        }
        // someone tries to score a game they aren't in
        if (w === 0 && m === s.matches[0]) { const outsider = Object.entries(tokens).find(([e, v]) => v[0].lid === L.id && ![...m.a, ...m.b].includes(e)); if (outsider) check((await call(`leagues/${L.id}/score`, 'POST', { matchId: m.id, scoreA: 1, scoreB: 11 }, outsider[1][0].t)).s === 403, 'cannot score someone else\'s game'); }
      }
      // Sue reviews the log for flip-flopped scores and settles them, then locks the week
      const after = await get(L.id); const flipped = after.sessions[w].matches.filter(m => m.disputed); stats.flagged += flipped.length;
      const list = (await call('leagues', 'GET', null, A)).j.find(x => x.id === L.id); check(list.disputed === flipped.length, 'dashboard shows dispute count');
      for (const m of flipped) { const h = m.history.filter(x => x.scoreA != null)[0]; await call(`leagues/${L.id}/score`, 'POST', { matchId: m.id, scoreA: h.scoreA, scoreB: h.scoreB }, A); stats.fixes++; }
      check(!(await get(L.id)).sessions[w].matches.some(m => m.disputed), 'Sue settling clears the dispute');
      check((await call(`leagues/${L.id}/sessions/${s.id}/lock`, 'POST', { locked: true }, A)).s === 200, 'Sue locks the week');
      const late = Object.values(tokens).flat().find(x => x.lid === L.id);
      const theirs = after.sessions[w].matches.find(m => [...m.a, ...m.b].some(e => (tokens[e] || []).includes(late)));
      if (theirs) { const r = await call(`leagues/${L.id}/score`, 'POST', { matchId: theirs.id, scoreA: 0, scoreB: 11 }, late.t); check(r.s === 423, 'locked week rejects late edit'); stats.lockedOut++; }
    }
  }
  console.log(`   ${stats.player} posted by players, ${stats.sue} by Sue, ${stats.rejected} bad entries rejected, ${stats.disputes} disputes (${stats.fixes} settled by Sue), ${stats.lockedOut} late edits blocked`);
  check(stats.disputes === 0 || stats.flagged === stats.disputes, `every dispute flagged for Sue (${stats.flagged}/${stats.disputes})`);
  if (stats.sue > 20) observe(`Sue had to post ${stats.sue} scores herself because some players never joined`);

  { const Mx = await get(MID); const c = {}; Mx.sessions.flatMap(x => x.matches).forEach(m => [...m.a, ...m.b].forEach(e => (c[e] = (c[e] || 0) + 1)));
    const v = Mx.players.map(p => c[p.id] || 0); console.log(`   scramble season games per player: ${Math.min(...v)}–${Math.max(...v)}`); check(Math.max(...v) - Math.min(...v) <= 1, 'scramble playing time even across the season');
    const pc = {}; Mx.sessions.flatMap(x => x.matches).forEach(m => [m.a, m.b].forEach(t => { const kk = [...t].sort().join(); pc[kk] = (pc[kk] || 0) + 1; }));
    console.log(`   most times the same two players partnered: ${Math.max(...Object.values(pc))}`); }
  console.log('5. Standings and playoffs');
  for (const id of [WID, XID, MID]) {
    const L = await get(id); const st = L.standings;
    const games = st.reduce((n, r) => n + r.wins + r.losses, 0) / (L.format === 'teams' ? 2 : 4);
    check(games === L.sessions.flatMap(s => s.matches).length, `${L.name}: standings count every game`);
    const ties = st.filter((r, i) => i && r.wins === st[i - 1].wins && r.pf - r.pa === st[i - 1].pf - st[i - 1].pa);
    if (ties.length) observe(`${L.name}: ${ties.length} standings tie(s) on both wins and point differential, broken by ${ties[0].pf !== st[st.indexOf(ties[0]) - 1].pf ? 'points for' : 'list order'}`);
    console.log(`   ${L.name}: 1st ${L.nameOf[st[0].id]} ${st[0].wins}-${st[0].losses} (+${st[0].pf - st[0].pa}), last ${L.nameOf[st.at(-1).id]} ${st.at(-1).wins}-${st.at(-1).losses}`);
    const size = L.format === 'teams' ? (L.teams.length >= 6 ? 4 : L.teams.length) : 8;
    check((await call(`leagues/${id}/bracket`, 'POST', { size }, A)).s === 200, 'bracket created');
    let B = (await get(id)).bracket; check(B.rounds[0].flat().filter(m => m.a || m.b).length > 0, 'bracket has seeds');
    const top = B.rounds[0].flatMap(m => [m.a, m.b]).filter(Boolean).sort((a, b) => a.seed - b.seed)[0]; check(top.id === st[0].id || (top.players || []).includes(st[0].id), `${L.name}: #1 seed is the standings leader`);
    if (L.format === 'scramble') { const t = B.teams; check(t && t.length === 4 && t[0].players.includes(st[0].id) && t[0].players.includes(st[7].id), 'scramble playoffs pair #1 with #8 as a doubles team'); }
    for (let guard = 0; guard < 10; guard++) {
      B = (await get(id)).bracket; const open = B.rounds.flat().find(m => m.a && m.b && m.scoreA == null); if (!open) break;
      const p = [open.a.id, ...(open.a.players || [])].flatMap(e => tokens[e] || [])[0]; const [a, b] = realistic();
      check((await call(`leagues/${id}/score`, 'POST', { matchId: open.id, scoreA: a, scoreB: b }, p ? p.t : A)).s === 200, 'playoff score');
    }
    B = (await get(id)).bracket; const fin = B.rounds.at(-1)[0];
    check(!!fin.winner, `${L.name}: champion crowned`); console.log(`   ${L.name} champion: ${(await get(id)).nameOf[fin.winner.id]}`);
  }

  console.log('6. Privacy + housekeeping');
  const anyP = Object.values(tokens).flat()[0];
  const pv = await get(anyP.lid, anyP.t); check(!pv.joinCode && !pv.members, 'player cannot see codes or member list');
  check(!JSON.stringify(pv).includes('"token"'), 'no tokens leak to players');
  const size = require('fs').statSync(process.env.DB_FILE + '.sqlite3').size; console.log(`   data file after a full season: ${(size / 1024).toFixed(0)} KB`);
  const nextSeason = await call(`seasons/${sea.j.seasonId}/duplicate`, 'POST', { name: 'Spring League', startDate: '2027-03-02', keepRoster: true }, A);
  check(nextSeason.s === 200 && nextSeason.j.ids.length === 3, 'duplicate whole league for next season');
  const sp = await get(nextSeason.j.ids[0]); check(sp.members.length === 13, 'returning players carried into next season');
  const nx = (await call('me/next', 'GET', null, anyP.t)).j; check(nx.length === 1 && nx[0].name.startsWith('Spring League'), 'player phone discovers the new season');
  const nl = await get(nx[0].leagueId, nx[0].token); check(nl.me.role === 'player' && nl.me.entityId && nl.teams.some(t => t.id === nl.me.entityId), 'still on their team next season');

  console.log(`\n${fails ? fails + ' FAILED CHECKS' : 'ALL PRACTICE CHECKS PASSED'}\nFindings:\n${findings.map(f => ' - ' + f).join('\n')}`);
  server.close(); process.exit(fails ? 1 : 0);
});
