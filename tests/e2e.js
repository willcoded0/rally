// Phone-sized browser walkthrough of every role. Run: node tests/e2e.js  (needs Playwright's chromium in ~/.cache/ms-playwright)
const { chromium, webkit } = require('playwright-core');
const ENGINE = process.env.ENGINE || 'chromium'; // ENGINE=webkit runs Safari's engine (see npm run e2e:safari)
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const PORT = 3111, H = `http://localhost:${PORT}`, B = H + '/api/', DB = '/tmp/pb-e2e.json', SHOTS = '/tmp/pb-e2e';
const exe = () => { const root = path.join(process.env.HOME, '.cache/ms-playwright'); const d = fs.readdirSync(root).find(x => /^chromium-\d+$/.test(x)); return path.join(root, d, 'chrome-linux64/chrome'); };
const j = async (p, m = 'GET', b, t) => (await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b && m !== 'GET' ? JSON.stringify(b) : undefined })).json();
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const issues = []; const note = m => { issues.push(m); console.log('ISSUE', m); };

(async () => {
  fs.rmSync(DB, { force: true }); fs.mkdirSync(SHOTS, { recursive: true });
  process.env.DB_FILE = DB;
  const srv = require('./django-server').server;
  await new Promise(r => srv.listen(PORT, r));
  let br;
  try {
    const A = (await j('setup', 'POST', { username: 'sue', password: 'secret1' })).token;
    const mk = async body => { const { id } = await j('leagues', 'POST', body, A); await j(`leagues/${id}/schedule`, 'POST', {}, A); return j('leagues/' + id, 'GET', null, A); };
    const W = await mk({ name: "Women's Beginner Tuesday Night Super Long League Name Edition", division: 'womens', level: 'beginner', courts: 3, numSessions: 4, startDate: '2027-01-05', teamNames: ['The Absolutely Unstoppable Dink Queens of Riverside', 'B', '<img src=x onerror=window.XSS=1>', 'D', 'E'] });
    const M = await mk({ name: "Men's Intermediate", division: 'mens', level: 'intermediate', courts: 2, gamesPerSession: 16, teamNames: ['A', 'B', 'C', 'D'] });
    const X = await mk({ name: 'Mixed Scramble', division: 'mixed', level: 'advanced', format: 'scramble', courts: 3, gamesPerSession: 6, playerNames: Array.from({ length: 14 }, (_, i) => 'Player ' + i) });
    for (const m of W.sessions[0].matches.slice(0, 6)) await j(`leagues/${W.id}/score`, 'POST', { matchId: m.id, scoreA: 11, scoreB: 6 }, A);

    br = ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ executablePath: process.env.PLAYWRIGHT_BROWSERS_PATH ? undefined : exe() });
    console.log('engine:', ENGINE, br.version());
    const ctx = async (init, a) => { const c = await br.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block', userAgent: IPHONE }); await c.addInitScript(() => { if (!sessionStorage.hintTest) localStorage.iosHint = 1; }); if (init) await c.addInitScript(init, a); const p = await c.newPage(); p.on('pageerror', e => note('pageerror ' + e.message)); p.on('dialog', d => d.accept()); return p; };
    const overflow = async (pg, tag) => { const o = await pg.evaluate(() => [...document.querySelectorAll('.screen *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !e.closest('.weeks,.seg,.bracket,.divsw'); }).map(e => e.className || e.tagName).slice(0, 3)); if (o.length) note(tag + ' horizontal overflow: ' + o.join(',')); };
    const shot = async (pg, n) => { await pg.waitForTimeout(300); await pg.evaluate(() => Promise.all(document.getAnimations().map(x => x.finished.catch(() => {})))); await overflow(pg, n); await pg.screenshot({ path: `${SHOTS}/${n}.png` }); };
    const text = pg => pg.textContent('body');

    // Player types a lowercase code with a space
    const pl = await ctx();
    await pl.goto(H + '/#/join'); await pl.waitForSelector('#code');
    await pl.click('#b'); if(!(await pl.textContent('#peek')).includes('6 letters')) note('blank code has no actionable guidance');
    await pl.type('#code', W.joinCode.toLowerCase().replace('-', ' ')); await pl.waitForTimeout(700);
    if (await pl.inputValue('#code') !== W.joinCode) note('code not auto-formatted: ' + await pl.inputValue('#code'));
    if (!(await pl.textContent('#peek')).includes('✓')) note('code preview missing');
    await shot(pl, 'p-code');
    await pl.click('#b'); await pl.waitForSelector('#n');
    await pl.click('#b'); await pl.waitForTimeout(300);
    if (!/name/i.test(await pl.textContent('#e'))) note('no blank-name error');
    await pl.fill('#n', 'Jane Doe'); await pl.click('#b'); if(!(await pl.textContent('#e')).includes('Choose your team')) note('team silently selected during join');
    await pl.selectOption('#ent', W.teams[0].id); await shot(pl, 'p-join');
    await pl.click('#b'); await pl.waitForSelector('.sb'); await shot(pl, 'p-games');
    if (await pl.evaluate(() => window.XSS)) note('XSS executed');
    if (await pl.locator('.seg button', { hasText: 'Manage' }).count()) note('player sees Manage tab');
    if (!(await text(pl)).includes('Rank #')) note('player season card missing');
    const tap = pl.locator('.sb:not([disabled])').first();
    if (!await tap.count()) note('player has no scorable game');
    else { await tap.click(); await pl.waitForSelector('#scA'); await pl.click('text=Win to 11'); await pl.fill('#scB', '7'); await shot(pl, 'p-sheet'); await pl.click('text=Save score'); await pl.waitForTimeout(800); }
    const tap2 = pl.locator('.sb:not([disabled])').nth(1);
    if (await tap2.count()) { await tap2.click(); await pl.waitForSelector('#scA'); await pl.fill('#scA', '5'); await pl.fill('#scB', '5'); await pl.click('text=Save score'); await pl.waitForTimeout(300); if (!/tie/i.test(await pl.textContent('#se'))) note('tie not rejected'); await pl.click('.scrim', { position: { x: 20, y: 20 } }); }
    if (!await pl.locator('.sb[disabled]').count()) note('other teams\' games not locked for player');
    await pl.click('.seg button:has-text("People")'); await pl.waitForSelector('.team-group'); await shot(pl, 'p-participants');
    await pl.click('.profile-edit'); await pl.waitForSelector('#photo-save');
    const image = await pl.evaluate(() => { const c=document.createElement('canvas');c.width=c.height=100;const x=c.getContext('2d');x.fillStyle='#1255bb';x.fillRect(0,0,100,100);return c.toDataURL('image/png').split(',')[1] });
    await pl.setInputFiles('#photo-file', {name:'profile.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')}); await pl.waitForSelector('#photo-preview img');
    await pl.click('#photo-save'); await pl.waitForSelector('.profile-edit img');await shot(pl,'p-photo-roster');
    await pl.reload(); await pl.waitForSelector('.profile-edit img');
    await pl.click('.profile-edit'); await pl.waitForSelector('[data-color="teal"]');await pl.click('[data-color="teal"]');await pl.click('#photo-save');await pl.waitForSelector('.profile-edit .av-teal');
    if(await pl.locator('.profile-edit img').count())note('remove photo did not restore initials');
    await pl.click('.seg button:has-text("Standings")'); await shot(pl, 'p-standings');
    await pl.click('.seg button:has-text("Playoffs")'); await shot(pl, 'p-playoffs');
    await pl.click('.bar .icon-btn'); await pl.waitForTimeout(600); await shot(pl, 'p-home');
    if (!(await text(pl)).includes('My leagues')) note('player home missing My leagues');

    // Spectator via QR link
    const sp = await ctx();
    await sp.goto(H + '/#/join/' + X.joinCode); await sp.waitForSelector('#n');
    await sp.fill('#n', 'Grandma'); await sp.click('#r button:has-text("Spectator")'); await sp.click('#b'); await sp.waitForSelector('.sb'); await shot(sp, 's-games');
    if (await sp.locator('.sb:not([disabled])').count()) note('spectator can open score entry');
    if (!/spectator/i.test(await text(sp))) note('spectator not told view-only');
    await sp.goto(H + '/#/join/QQ-QQQQ'); await sp.waitForTimeout(600);
    if (!/not found/i.test(await text(sp))) note('bad code shows no message');
    await sp.click('button:has-text("Try another code")'); await sp.waitForSelector('#code');
    await sp.goto(H + '/#/login'); await sp.waitForSelector('#p'); await sp.fill('#p','example-password');
    await sp.click('button:has-text("Show password")'); if(await sp.getAttribute('#p','type')!=='text') note('cannot reveal password to check typing');
    await sp.click('button:has-text("Hide password")'); if(await sp.getAttribute('#p','type')!=='password') note('cannot hide password again');

    // Organizer
    const ad = await ctx(t => { if (!sessionStorage.k) { localStorage.adminToken = t; sessionStorage.k = 1; } }, A);
    await ad.goto(H + '/'); await ad.waitForSelector('.row'); await shot(ad, 'a-dashboard');
    if (!/joined/i.test(await text(ad))) note('dashboard hides joined counts');
    await ad.goto(H + '/#/people'); await ad.waitForSelector('#plist .row'); await shot(ad, 'a-people');
    if (!(await text(ad)).includes('Grandma')) note('People tab missing a joined spectator');
    await ad.fill('#pq', 'grandma'); await ad.waitForTimeout(200); if (await ad.locator('#plist .row').count() !== 1) note('people search broken');
    await ad.goto(H + '/#/l/' + X.id + '/manage'); await ad.waitForSelector('.avatar'); await shot(ad, 'a-manage-members');
    await ad.goto(H + '/#/l/' + M.id); await ad.waitForSelector('.sb'); await shot(ad, 'a-mens');
    if (await ad.locator('.sb').count() < 16) note('mens league shows fewer than 16 games');
    await ad.goto(H + '/#/l/' + X.id); await ad.waitForSelector('.sb'); await shot(ad, 'a-scramble');
    await ad.click('.seg button:has-text("Manage")'); await shot(ad, 'a-manage');
    await ad.locator('.body .row').filter({hasText:'Games, courts, dates'}).click(); await ad.waitForSelector('#s_division'); await shot(ad, 'a-settings');
    await ad.click('#s_division button:has-text("Women")'); await ad.click('button:has-text("Save")'); await ad.waitForTimeout(900);
    if ((await j('leagues/' + X.id, 'GET', null, A)).division !== 'womens') note('settings save failed');
    await ad.goto(H + '/#/l/' + W.id + '/bracket'); await ad.waitForSelector('text=Create bracket'); await ad.click('text=Create bracket'); await ad.waitForSelector('.bcol'); await shot(ad, 'a-bracket');
    await ad.goto(H + '/#/new'); await ad.waitForSelector('#format'); await ad.click('#format button:has-text("Scramble")'); await shot(ad, 'a-new');
    await ad.fill('#name', 'Quick test'); await ad.click('#create'); await ad.waitForTimeout(900); await shot(ad, 'a-created');
    // Session essentials: organizer details/pin, weekly RSVP, waitlist promotion and private calendar download.
    await ad.goto(H + '/#/l/' + W.id); await ad.waitForSelector('.session-panel');
    await ad.click('.session-panel summary'); await ad.click('[data-edit-session]'); await ad.waitForSelector('#save-session-details');
    await ad.fill('#session-notes', 'Use the north entrance. Bring water.'); await ad.selectOption('#session-timezone', 'America/New_York');
    await ad.fill('#session-capacity', '1'); await ad.fill('#session-pin', 'Courts open at 6. <img src=x onerror=window.XSS=1>');
    await ad.selectOption('#session-expiry','24'); await shot(ad,'a-session-details');
    await ad.click('#save-session-details'); await ad.waitForSelector('.session-pin');
    if(await ad.evaluate(()=>window.XSS))note('session announcement XSS executed');
    await pl.goto(H + '/#/l/' + W.id); await pl.waitForSelector('[data-rsvp="going"]'); await pl.click('[data-rsvp="going"]');
    await pl.waitForSelector('[data-rsvp="going"][aria-pressed="true"]'); await pl.locator('.session-panel').scrollIntoViewIfNeeded(); await shot(pl,'p-rsvp');
    const sessionContrast=await pl.evaluate(()=>{const rgb=s=>(s.match(/[\d.]+/g)||[]).slice(0,3).map(Number);const lum=c=>c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);return [...document.querySelectorAll('.session-actions button,.rsvp-options button')].map(b=>{const s=getComputedStyle(b),a=lum(rgb(s.color)),c=lum(rgb(s.backgroundColor));return (Math.max(a,c)+.05)/(Math.min(a,c)+.05)})});if(sessionContrast.some(r=>r<4.5))note('session controls below 4.5:1 contrast');
    const reserve=await ctx(); await reserve.goto(H + '/#/join/' + W.joinCode); await reserve.waitForSelector('#n');
    await reserve.fill('#n','Reserve Player'); await reserve.selectOption('#ent',W.teams[1].id); await reserve.click('#b'); await reserve.waitForSelector('[data-rsvp="going"]');
    await reserve.click('[data-rsvp="going"]'); await reserve.waitForSelector('text=Waitlisted #1'); await reserve.locator('.session-panel').scrollIntoViewIfNeeded(); await shot(reserve,'p-waitlist');
    await pl.click('[data-rsvp="not-going"]'); await pl.waitForSelector('[data-rsvp="not-going"][aria-pressed="true"]');
    await reserve.reload(); await reserve.waitForSelector('text=Waitlisted #1'); // a free seat must not silently promote
    await ad.reload(); await ad.waitForSelector('[data-attendance]'); await ad.click('[data-attendance]'); await ad.waitForSelector('[data-promote]'); await shot(ad,'a-attendance-waitlist');
    await ad.click('[data-promote]'); await ad.waitForSelector('[data-promote]',{state:'detached'}); await ad.waitForSelector('#attendance-list');
    if(await ad.locator('[data-promote]').count())note('waitlist promotion did not confirm player');
    await ad.click('button:has-text("Done")');
    await reserve.reload(); await reserve.waitForSelector('[data-rsvp="going"][aria-pressed="true"]');
    if((await reserve.locator('.session-panel').innerText()).includes('Waitlisted #1'))note('promoted player still shown waiting');
    await pl.click('.session-panel summary'); const pendingCalendar=pl.waitForEvent('download'); await pl.click('[data-calendar="session"]'); const download=await pendingCalendar;
    const calendar=fs.readFileSync(await download.path(),'utf8');if(!calendar.includes('BEGIN:VCALENDAR')||!calendar.includes('DTSTART:20270105T140000Z'))note('session calendar content incorrect');
    await shot(pl,'p-session-calendar');
    await pl.click('.wk:nth-child(2)'); await pl.waitForSelector(`.session-panel[data-session="${W.sessions[1].id}"]`); await pl.waitForSelector('[data-rsvp="going"][aria-pressed="false"]');
    if(!(await pl.locator('.session-panel').innerText()).includes('Are you playing this week?'))note('RSVP leaked into another week');
    // Venue finder: geolocation -> nearby list -> pick -> save; typo search shows correction
    { const vc = ad.context(); await vc.grantPermissions(['geolocation'], { origin: H }); await vc.setGeolocation({ latitude: 40.78, longitude: -73.96 });
      const near = { deep: true, results: [{ id: 'osm:way/1', name: 'Central Park Tennis Center', kind: 'tennis', address: '97th St, New York, NY', lat: 40.79, lon: -73.96, distance: 800, courts: 26 }, { id: 'osm:node/2', name: 'Pickleball courts', unnamed: true, kind: 'pickleball', address: 'Riverside Dr, New York, NY', lat: 40.8, lon: -73.97, distance: 2000, courts: null }, { id: 'osm:node/3', name: 'Crunch Fitness', kind: 'gym', address: '', lat: 40.77, lon: -73.95, distance: 1200 }] };
      await ad.route('**/api/places/nearby*', r => r.fulfill({ json: near }));
      await ad.goto(H + '/#/locations/new'); await ad.waitForSelector('#vnear .row:has-text("Central Park Tennis Center")'); await ad.waitForFunction(() => document.querySelectorAll('#vnear .row').length === 3); await shot(ad, 'a-venue-near');
      if (await ad.locator('#vnear .row').count() !== 3) note('nearby venues not listed');
      await ad.click('.vchips button:has-text("Tennis")'); if (await ad.locator('#vnear .row').count() !== 1) note('venue filter broken');
      await ad.click('.vchips button:has-text("All")');
      await ad.route('**/api/places/search*', async r => { await new Promise(x => setTimeout(x, 800)); r.fulfill({ json: { corrected: 'central park tennis', results: [{ name: 'Central Park Tennis Center', address: '97th St', full: 'x', lat: 40.79, lon: -73.96, kind: 'tennis', distance: 800 }, { name: 'Central Park West Tennis Club', address: '1 CPW', full: 'y', lat: 40.77, lon: -73.98, kind: 'tennis', distance: 2500 }] } }); });
      await ad.fill('#vq', 'cental prk tenis'); await ad.waitForTimeout(150);
      if (!(await ad.textContent('#vnear')).includes('Central Park Tennis Center')) note('near-you list not filtered instantly');
      if (await ad.locator('#vnear .row:has-text("Crunch")').count()) note('non-matching nearby venue still shown');
      await ad.waitForSelector('text=Central Park West Tennis Club'); await shot(ad, 'a-venue-search');
      if (await ad.locator('#vnear .row:has-text("Central Park Tennis Center")').count() !== 1) note('remote duplicate of nearby venue not removed');
      await ad.click('#vnear .row >> nth=0'); await ad.waitForSelector('#lsave');
      if ((await ad.inputValue('#ln')) !== 'Central Park Tennis Center' || (await ad.inputValue('#lc')) !== '26') note('picked venue did not prefill');
      await shot(ad, 'a-venue-form'); await ad.click('#lsave'); await ad.waitForTimeout(700);
      const locs = await j('locations', 'GET', null, A); const cp = locs.find(l => l.name === 'Central Park Tennis Center');
      if (!cp || cp.lat == null || cp.kind !== 'tennis') note('venue saved without coordinates/kind');
      await ad.unroute('**/api/places/nearby*'); await ad.unroute('**/api/places/search*'); }
    await ad.goto(H + '/#/admins'); await ad.waitForSelector('text=Add co-admin'); await ad.click('text=Add co-admin');
    await ad.fill('#u', 'coach'); await ad.fill('#p', 'secret2'); await ad.click('#aa'); await ad.waitForTimeout(700);
    if (!(await text(ad)).includes('coach')) note('co-admin add failed'); await shot(ad, 'a-team');
    await ad.goto(H + '/#/l/' + M.id + '/manage/settings'); await ad.waitForSelector('#s_name'); await ad.click('.bar .icon-btn'); await ad.waitForTimeout(600);
    if (ad.url().endsWith('/settings') || await ad.locator('#s_name').count()) note('back button did not leave settings');
    // Multi-division league created through the UI, player browses a sibling division
    await ad.goto(H + '/#/new'); await ad.waitForSelector('#divs');
    await ad.fill('#name', 'Fall League');
    for (const sel of ['[data-d="womens"][data-l="beginner"]', '[data-d="mens"][data-l="intermediate"]', '[data-d="mixed"][data-l="advanced"]']) { const b = ad.locator('#divs button' + sel); if (!(await b.getAttribute('class') || '').includes('on')) await b.click(); }
    const onCount = await ad.locator('#divs button.on').count(); await shot(ad, 'a-new-divisions');
    await ad.click('#create'); await ad.waitForTimeout(1000); await shot(ad, 'a-dashboard-season');
    const all = await j('leagues', 'GET', null, A); const fall = all.filter(l => l.seasonName === 'Fall League');
    if (fall.length !== onCount) note(`season created ${fall.length} divisions, expected ${onCount}`);
    if (new Set(fall.map(l => l.joinCode)).size !== fall.length) note('season codes not unique');
    if (fall.length >= 2) {
      for (const l of fall) await j(`leagues/${l.id}/schedule`, 'POST', {}, A);
      const home = await j('leagues/' + fall[0].id, 'GET', null, A);
      const fp = await ctx(); await fp.goto(H + '/#/join/' + home.joinCode); await fp.waitForSelector('#n');
      await fp.fill('#n', 'Sam'); if (home.format === 'teams') await fp.selectOption('#ent', home.teams[0].id); await fp.click('#b'); await fp.waitForSelector('.divsw');
      await shot(fp, 'p-division-switcher');
      await fp.click('.divsw button:not(.on)'); await fp.waitForTimeout(900); await shot(fp, 'p-sibling');
      if (!/another division/i.test(await text(fp))) note('sibling view missing visitor banner');
      if (await fp.locator('.sb:not([disabled])').count()) note('visitor can score in sibling division');
    }
    // Narrow phones must keep the labeled organizer action and recovery controls usable.
    await ad.setViewportSize({width:320,height:852}); await ad.goto(H + '/'); await ad.waitForSelector('.row'); await shot(ad,'a-dashboard-narrow');
    await ad.setViewportSize({width:393,height:852});
    // iPhone specifics: Add-to-Home-Screen hint, 16px inputs (no zoom on focus), edge swipe back, 44pt targets
    const ip = await ctx(); await ip.addInitScript(() => { sessionStorage.hintTest = 1; localStorage.removeItem('iosHint'); });
    await sp.goto(H + '/#/help'); await sp.waitForSelector('h2:has-text("Playing or watching")');
    await ip.goto(H + '/'); await ip.waitForTimeout(2000);
    if (!await ip.locator('.ios-hint').count()) note('iOS add-to-home-screen hint missing'); await shot(ip, 'ios-hint');
    await ip.click('.ios-hint button'); await ip.goto(H + '/#/join'); await ip.waitForSelector('#code');
    const small = await ip.evaluate(() => [...document.querySelectorAll('input,select,textarea')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length);
    if (small) note(small + ' inputs under 16px (iOS will zoom)');
    await ad.goto(H + '/#/l/' + M.id + '/manage/settings'); await ad.waitForSelector('#s_name');
    if (ENGINE === 'chromium') await ad.evaluate(() => { const mk = (type, x) => new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: document.body, clientX: x, clientY: 400 })], changedTouches: [new Touch({ identifier: 1, target: document.body, clientX: x, clientY: 400 })] }); dispatchEvent(mk('touchstart', 8)); dispatchEvent(mk('touchend', 200)); });
    await ad.waitForTimeout(700); if (ENGINE === 'chromium' && await ad.locator('#s_name').count()) note('edge swipe back did not work');
    const tiny = await ad.evaluate(() => [...document.querySelectorAll('.screen button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && r.height < 32; }).map(b => b.textContent.trim().slice(0, 20)));
    if (tiny.length) note('touch targets under 32px: ' + tiny.join('|'));
  } catch (e) { console.error(e.stack); if (br) { for (const c of br.contexts()) for (const p of c.pages()) console.error('Failed page:', p.url(), (await p.locator('body').innerText()).slice(-3000)); } note('CRASH ' + e.message.split('\n')[0]); }
  finally { if (br) await br.close(); srv.close(); }
  console.log(issues.length ? `\n${issues.length} ISSUES (screens in ${SHOTS})` : `\nE2E CLEAN (screens in ${SHOTS})`);
  process.exit(issues.length ? 1 : 0);
})();
