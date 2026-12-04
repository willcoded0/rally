// Task-level acceptance tests for low-tech navigation, safe editing and keyboard access.
// Uses a disposable database, never production. Run: npm run e2e:usability
const { chromium } = require('playwright-core');
const assert = require('assert/strict');
const fs = require('fs'), path = require('path'), os = require('os');
const DIR = path.join(process.env.JCODE_SCRATCH_DIR || os.tmpdir(), 'rally-usability-tests');
fs.mkdirSync(DIR, { recursive: true });
process.env.DB_FILE = path.join(DIR, 'database');
const { server } = require('./django-server');
const H = 'http://localhost:3131', screenshots = DIR;
const delay = ms => new Promise(r => setTimeout(r, ms));
const api = async (p, body, token, method = body ? 'POST' : 'GET') => {
  const r = await fetch(H + '/api/' + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const result = await r.json(); assert.equal(r.status, 200, JSON.stringify(result)); return result;
};
let browser;
(async () => {
  await new Promise(r => server.listen(3131, r));
  try {
    const token = (await api('setup', { username: 'sue', password: 'secret123' })).token;
    const id = (await api('leagues', { name: 'Tuesday Pickleball', division: 'mixed', level: 'beginner', teamNames: ['Dink Dynasty', 'Kitchen Crew', 'Net Ninjas', 'Paddle Pals'], numSessions: 2 }, token)).id;
    await api(`leagues/${id}/schedule`, {}, token);
    const league = await api(`leagues/${id}`, null, token);
    const player = await api('join/' + league.joinCode, { name: 'Amy', role: 'player', entityId: league.teams[0].id });
    const root = path.join(os.homedir(), '.cache/ms-playwright');
    const d = fs.readdirSync(root).find(x => /^chromium-\d+$/.test(x));
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_BROWSERS_PATH ? undefined : path.join(root, d, 'chrome-linux64/chrome') });
    const errors = [], dialogs = [];
    const makePage = async (admin = false, width = 393, guest = false) => {
      const ctx = await browser.newContext({ viewport: { width, height: 852 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      await ctx.addInitScript(({ token, player, id, admin, guest }) => { localStorage.iosHint = '1'; if (admin) localStorage.adminToken = token; else if(!guest) localStorage.memberTokens = JSON.stringify({ [id]: { token: player.token, name: 'Tuesday Pickleball', role: 'player' } }); }, { token, player, id, admin, guest });
      const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
      page.dialogDecision = 'accept';
      page.on('dialog', dialog => { dialogs.push(dialog.message()); return page.dialogDecision === 'dismiss' ? dialog.dismiss() : dialog.accept(); });
      return page;
    };
    const checkNavigation = async page => {
      await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
      const violations = await page.evaluate(() => [...document.querySelectorAll('.league-nav button')].filter(b => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.height < 44; }).map(b => b.textContent));
      assert.deepEqual(violations, [], 'tabs must be visible with 44px targets');
    };
    const admin = await makePage(true, 320);
    await admin.goto(H + `/#/l/${id}`); await admin.waitForSelector('.league-nav');
    for (const width of [320, 393, 560]) { await admin.setViewportSize({ width, height: 852 }); await checkNavigation(admin); }
    await admin.setViewportSize({ width: 393, height: 852 });
    await admin.screenshot({ path: path.join(screenshots, 'organizer-visible-navigation.png') });
    await admin.focus('#league-tab-games'); await admin.keyboard.press('End');
    assert.equal(await admin.evaluate(() => document.activeElement.id), 'league-tab-manage');
    await admin.keyboard.press('Enter'); await admin.waitForSelector('#league-tab-manage[aria-selected="true"]');
    assert.equal(await admin.evaluate(() => document.activeElement.id), 'league-tab-manage');
    console.log('PASS navigation: all organizer sections visible on 320/393/560px, End-key navigation and keyboard activation');

    let gets = [];
    await admin.route('**/api/**', async route => {
      if (route.request().method() === 'GET') { gets.push(new URL(route.request().url()).pathname); await delay(350); }
      await route.continue();
    });
    // A recent league view must not wait for status or league reads to switch tabs.
    const elapsed = await admin.evaluate(async () => {
      const start = performance.now();
      return new Promise(resolve => {
        const observer = new MutationObserver(() => { if (document.querySelector('#league-tab-standings[aria-selected="true"]')) { observer.disconnect(); resolve(performance.now() - start); } });
        observer.observe(document.getElementById('app'), { childList: true, subtree: true });
        document.querySelector('#league-tab-standings').click();
      });
    });
    assert(elapsed < 180, `cached tab took ${elapsed}ms`); assert.deepEqual(gets, []);
    // First People visit reads participants once; repeat visits need no network.
    await admin.click('#league-tab-people'); await admin.waitForSelector('.people-heading');
    assert.equal(gets.filter(p => p.endsWith('/participants')).length, 1); assert(!gets.includes('/api/status'));
    gets = []; await admin.click('#league-tab-games'); await admin.waitForSelector('.hero');
    await admin.click('#league-tab-people'); await admin.waitForSelector('.people-heading'); assert.deepEqual(gets, []);
    // Expiry causes one league read, not sequential status + league reads.
    await admin.evaluate(() => { for (const x of leagueReads.values()) x.at -= 21000; });
    gets = []; await admin.click('#league-tab-standings'); await admin.waitForSelector('.route-loading');
    await admin.waitForSelector('#league-tab-standings[aria-selected="true"]');
    assert.deepEqual(gets, [`/api/leagues/${id}`]);
    await admin.unroute('**/api/**');
    console.log(`PASS latency: cached tab ${elapsed.toFixed(1)}ms with 350ms artificial network latency, zero round trips; cold tab one request`);

    await admin.click('#league-tab-manage'); await admin.waitForSelector('button:has-text("Settings")'); await admin.click('button:has-text("Settings")');
    await admin.waitForSelector('#s_name'); await admin.fill('#s_name', 'Unsaved Tuesday');
    admin.dialogDecision = 'dismiss';
    await admin.click('.bar button[aria-label="Back"]');
    await admin.waitForFunction(() => location.hash.endsWith('/settings') && UX.hasChanges());
    assert(admin.url().endsWith('/settings')); assert.equal(await admin.inputValue('#s_name'), 'Unsaved Tuesday');
    assert(dialogs.at(-1).includes('unsaved changes'));
    assert.equal(await admin.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }), true);
    admin.dialogDecision = 'accept'; await admin.click('.bar button[aria-label="Back"]'); await admin.waitForSelector('#league-tab-manage');
    assert.equal((await api(`leagues/${id}`, null, token)).name, 'Tuesday Pickleball');
    console.log('PASS edit safety: cancelled navigation keeps draft and hash, browser unload guarded, explicit discard leaves server unchanged');

    const pl = await makePage(); await pl.goto(H + `/#/l/${id}`); await pl.waitForSelector('.sb:not([disabled])');
    await pl.locator('.sb:not([disabled])').first().focus();
    const triggerId = await pl.locator('.sb:not([disabled])').first().getAttribute('onclick');
    await pl.locator('.sb:not([disabled])').first().click(); await pl.waitForSelector('[role="dialog"]');
    assert.equal(await pl.evaluate(() => document.activeElement.getAttribute('role')), 'dialog');
    assert.equal(await pl.evaluate(() => document.getElementById('app').inert), true);
    assert.equal(await pl.getAttribute('[role="dialog"]', 'aria-labelledby'), 'sheet-title');
    await pl.keyboard.press('Tab'); assert.equal(await pl.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Close dialog');
    await pl.keyboard.press('Shift+Tab'); assert(await pl.evaluate(() => document.activeElement.closest('.sheet') !== null));
    for (let i = 0; i < 15; i++) { await pl.keyboard.press('Tab'); assert(await pl.evaluate(() => document.activeElement.closest('.sheet') !== null)); }
    await pl.keyboard.press('Escape'); await pl.waitForSelector('#sheetwrap', { state: 'detached' });
    assert.equal(await pl.evaluate(() => document.activeElement.getAttribute('onclick')), triggerId);
    assert.equal(await pl.evaluate(() => document.getElementById('app').inert), false);
    await pl.locator('.sb:not([disabled])').first().click(); await pl.fill('#scA', '11'); await pl.fill('#scB', '6');
    pl.dialogDecision = 'dismiss'; await pl.keyboard.press('Escape'); assert.equal(await pl.inputValue('#scB'), '6');
    await pl.click('.scrim', { position: { x: 8, y: 8 } }); assert.equal(await pl.inputValue('#scB'), '6');
    pl.dialogDecision = 'accept';
    console.log('PASS dialogs: named modal, inert background, focus trap, Escape/scrim draft protection and focus restoration');

    await pl.context().setOffline(true); await pl.waitForSelector('.sheet #connection-status');
    await pl.click('button:has-text("Save score")'); assert((await pl.textContent('#se')).includes('offline'));
    assert.equal(await pl.inputValue('#scA'), '11'); assert.equal(await pl.inputValue('#scB'), '6');
    await pl.screenshot({ path: path.join(screenshots, 'offline-score-preserved.png') });
    await pl.context().setOffline(false);
    let attempts = 0;
    await pl.route('**/api/leagues/*/score', async route => { attempts++; await route.abort('failed'); });
    await pl.click('button:has-text("Save score")'); await pl.waitForFunction(() => document.getElementById('se').textContent.includes('could not confirm'));
    await delay(450); assert.equal(attempts, 1, 'failed writes must never auto-replay'); assert.equal(await pl.inputValue('#scB'), '6');
    await pl.unroute('**/api/leagues/*/score');
    await pl.click('button:has-text("Save score")'); await pl.waitForSelector('#sheetwrap', { state: 'detached' });
    await pl.waitForSelector('.sb .digits:has-text("11")');
    console.log('PASS network: offline banner, retained scores, no write auto-retry, user retry succeeds and cache invalidates');

    await pl.click('[data-my-membership]'); await pl.waitForSelector('#save-membership');
    const before = await api(`leagues/${id}`, null, token), mid = before.members[0].id;
    await pl.selectOption('#my-entity', league.teams[1].id); await pl.click('#save-membership');
    await pl.waitForSelector('#sheetwrap', { state: 'detached' });
    let after = await api(`leagues/${id}`, null, token);
    assert.equal(after.members.length, 1); assert.equal(after.members[0].id, mid); assert.equal(after.members[0].entityId, league.teams[1].id);
    assert.deepEqual(after.sessions.map(s => s.matches), before.sessions.map(s => s.matches));
    await pl.click('[data-rsvp="going"]'); await pl.waitForSelector('[data-rsvp="going"][aria-pressed="true"]');
    await pl.click('[data-my-membership]'); await pl.click('#my-role button:has-text("Spectator")');
    await pl.screenshot({ path: path.join(screenshots, 'member-role-correction.png') });
    await pl.click('#save-membership'); await pl.waitForSelector('#sheetwrap', { state: 'detached' });
    await pl.waitForFunction(() => document.querySelector('.bar .pill')?.textContent === 'Spectator');
    assert.equal(await pl.locator('.sb:not([disabled])').count(), 0);
    after = await api(`leagues/${id}`, null, token); assert.equal(after.members[0].role, 'spectator'); assert.equal(after.sessions[0].attendance.counts.going, 0);
    await pl.click('[data-my-membership]'); await pl.click('#my-role button:has-text("Player")'); await pl.selectOption('#my-entity', '');
    await pl.click('#save-membership'); assert((await pl.textContent('#membership-error')).includes('Choose'));
    await pl.selectOption('#my-entity', league.teams[0].id); await pl.click('#save-membership'); await pl.waitForSelector('#sheetwrap', { state: 'detached' });
    await pl.waitForFunction(() => document.querySelector('.bar .pill')?.textContent === 'Player');
    assert(await pl.locator('.sb:not([disabled])').count());
    console.log('PASS self-correction: same identity/token, team reassignment, spectator/player round trip, scores preserved, seats released');

    // A failed invitation lookup is not a bad code, and read retry is explicit.
    const guest = await makePage(false,393,true);
    await guest.route('**/api/join/*', r => r.fulfill({ status: 503, json: { error: 'Invitation lookup is temporarily unavailable. Try again.' } }));
    await guest.goto(H + '/#/join/' + league.joinCode); await guest.waitForSelector('b:has-text("Cannot open this invitation yet")');
    assert(!(await guest.locator('body').innerText()).includes('Code not found'));
    await guest.unroute('**/api/join/*'); await guest.click('button:has-text("Try again")'); await guest.waitForSelector('#n');
    await guest.evaluate(() => UX.timeout = 60);
    await guest.route('**/api/join/*', async r => { await delay(200); await r.fulfill({ json: {} }).catch(() => {}); });
    await guest.evaluate(() => route({ refresh: true }));
    await guest.waitForSelector('b:has-text("Cannot open this invitation yet")'); assert((await guest.locator('body').innerText()).includes('taking too long'));
    await guest.unroute('**/api/join/*'); await guest.evaluate(() => UX.timeout = 20000); await guest.click('button:has-text("Try again")'); await guest.waitForSelector('#n');
    console.log('PASS read recovery: server outage and bounded timeout distinguish connection trouble from invalid code');

    // Settings owns rebuilding, with an explicit choice after schedule-affecting saves.
    const scheduleId = (await api('leagues', { name: 'Settings rebuild test', courts: 2, teamNames: ['A', 'B', 'C', 'D'] }, token)).id;
    await api(`leagues/${scheduleId}/schedule`, {}, token);
    const originalSchedule = await api(`leagues/${scheduleId}`, null, token);
    await api(`leagues/${scheduleId}/score`, { matchId: originalSchedule.sessions[0].matches[0].id, scoreA: 11, scoreB: 6 }, token);
    const preserved = (await api(`leagues/${scheduleId}`, null, token)).sessions;
    const settingsPage = await makePage(true);
    await settingsPage.goto(H + `/#/l/${scheduleId}/manage`); await settingsPage.waitForSelector('.row:has-text("Settings")');
    assert.equal(await settingsPage.getByRole('button', { name: 'Rebuild schedule', exact: true }).count(), 0);
    await settingsPage.getByRole('button', { name: /Settings/ }).click(); await settingsPage.waitForSelector('#s_name');
    await settingsPage.fill('#s_gamesPerSession', '8'); await settingsPage.click('#save-settings'); await settingsPage.waitForSelector('#confirm-rebuild');
    assert((await settingsPage.locator('[role="dialog"]').innerText()).includes('1 recorded score will be erased'));
    await settingsPage.screenshot({ path: path.join(screenshots, 'settings-rebuild-choice.png') });
    assert.deepEqual((await api(`leagues/${scheduleId}`, null, token)).sessions, preserved);
    await settingsPage.click('#keep-schedule'); await settingsPage.waitForSelector('#sheetwrap', { state: 'detached' });
    await settingsPage.reload(); await settingsPage.waitForSelector('#s_name'); assert(await settingsPage.locator('#schedule-pending').isVisible());
    assert.equal(await settingsPage.inputValue('#s_gamesPerSession'), '8');
    await settingsPage.screenshot({ path: path.join(screenshots, 'settings-rebuild-location.png'), fullPage: true });
    await settingsPage.click('#settings-rebuild'); await settingsPage.waitForSelector('#confirm-rebuild');
    await settingsPage.route('**/api/leagues/*/schedule', r => r.fulfill({ status: 503, json: { error: 'Schedule service unavailable. Please try again.' } }));
    await settingsPage.click('#confirm-rebuild'); await settingsPage.waitForFunction(() => document.getElementById('schedule-error').textContent.includes('unavailable'));
    assert.deepEqual((await api(`leagues/${scheduleId}`, null, token)).sessions, preserved);
    await settingsPage.unroute('**/api/leagues/*/schedule');
    let rebuildRequests = 0;
    await settingsPage.route('**/api/leagues/*/schedule', async r => { rebuildRequests++; await delay(200); await r.continue(); });
    await settingsPage.click('#confirm-rebuild'); assert(await settingsPage.locator('#confirm-rebuild').isDisabled());
    await settingsPage.waitForSelector('.sb'); assert.equal(rebuildRequests, 1);
    const rebuilt = await api(`leagues/${scheduleId}`, null, token);
    assert.equal(rebuilt.sessions[0].matches.length, 8); assert.equal(new Set(rebuilt.sessions[0].matches.map(m => m.round)).size, 4);
    assert.equal(rebuilt.scheduleNeedsRebuild, false); assert(rebuilt.sessions[0].matches.every(m => m.scoreA == null));
    await settingsPage.goto(H + `/#/l/${scheduleId}/manage/settings`); await settingsPage.waitForSelector('#s_name');
    await settingsPage.fill('#s_name', 'Only the name changes'); await settingsPage.click('#save-settings');
    await settingsPage.waitForFunction(() => document.querySelector('.toast')?.textContent === 'Settings saved'); assert.equal(await settingsPage.locator('#sheetwrap').count(), 0);
    await settingsPage.route('**/api/leagues/' + scheduleId, r => r.request().method() === 'PUT' ? r.fulfill({ status: 503, json: { error: 'Settings unavailable' } }) : r.continue());
    await settingsPage.fill('#s_gamesPerSession', '10'); await settingsPage.click('#save-settings'); await settingsPage.waitForSelector('[data-action-error]');
    assert.equal(await settingsPage.locator('#sheetwrap').count(), 0); assert.equal(await settingsPage.inputValue('#s_gamesPerSession'), '10');
    assert.equal((await api(`leagues/${scheduleId}`, null, token)).gamesPerSession, 8);
    console.log('PASS settings rebuild: contextual prompt, score warning, postpone persists, save and rebuild failures preserve data, explicit single rebuild applies 8 games / 4 rounds');

    // Member removal has a named confirmation, cancel path and recoverable failure.
    await admin.goto(H + `/#/l/${id}/manage`); await admin.waitForSelector('.avatar');
    await admin.click('.row:has-text("Amy")'); await admin.waitForSelector('button:has-text("Remove from league")');
    admin.dialogDecision = 'dismiss'; await admin.click('button:has-text("Remove from league")'); assert(dialogs.at(-1).includes('Remove Amy'));
    assert.equal((await api(`leagues/${id}`, null, token)).members.length, 1);
    admin.dialogDecision = 'accept';
    await admin.route('**/api/leagues/*/members/*', async r => { if (r.request().method() === 'DELETE') await r.abort('failed'); else await r.continue(); });
    await admin.click('button:has-text("Remove from league")'); await admin.waitForSelector('[data-action-error]'); assert(await admin.locator('[role="dialog"]').count());
    assert.equal((await api(`leagues/${id}`, null, token)).members.length, 1);
    await admin.unroute('**/api/leagues/*/members/*'); await admin.click('button:has-text("Remove from league")'); await admin.waitForSelector('#sheetwrap', { state: 'detached' });
    assert.equal((await api(`leagues/${id}`, null, token)).members.length, 0);
    console.log('PASS removal safety: named consequence, cancellation, failure stays editable, explicit retry removes only intended member');
    assert.deepEqual(errors, []);
    console.log('USABILITY ACCEPTANCE CLEAN. Screenshots: ' + screenshots);
  } finally { if (browser) await browser.close(); server.close(); }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
