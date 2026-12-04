// Optional black/blue theme acceptance. Disposable database, no production writes.
const { chromium } = require('playwright-core');
const assert = require('assert/strict');
const fs = require('fs'), path = require('path'), os = require('os');
const DIR = path.join(process.env.JCODE_SCRATCH_DIR || os.tmpdir(), 'rally-theme-tests');
fs.mkdirSync(DIR, { recursive: true }); process.env.DB_FILE = path.join(DIR, 'database');
const { server } = require('./django-server');
const H = 'http://localhost:3135';
const api = async (p, b, token) => { const r = await fetch(H + '/api/' + p, { method: b ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: b ? JSON.stringify(b) : undefined }); assert.equal(r.status, 200); return r.json(); };
let browser;
(async () => {
  await new Promise(r => server.listen(3135, r));
  try {
    const token = (await api('setup', { username: 'theme', password: 'secret123' })).token;
    const id = (await api('leagues', { name: 'Tuesday Pickleball', courts: 2, teamNames: ['Dink Dynasty', 'Kitchen Crew', 'Net Ninjas', 'Paddle Pals'] }, token)).id;
    await api(`leagues/${id}/schedule`, {}, token); const league = await api(`leagues/${id}`, null, token);
    const player = await api('join/' + league.joinCode, { name: 'Amy', role: 'player', entityId: league.teams[0].id });
    const cache = path.join(os.homedir(), '.cache/ms-playwright'), d = fs.readdirSync(cache).find(x => /^chromium-\d+$/.test(x));
    browser = await chromium.launch({ executablePath: path.join(cache, d, 'chrome-linux64/chrome') });
    const errors = [], writes = [];
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await ctx.addInitScript(({ token }) => { localStorage.adminToken = token; localStorage.iosHint = '1'; }, { token });
    let p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('request', r => { if (r.url().includes('/api/') && r.method() !== 'GET') writes.push(r.url()); });
    const settle = () => p.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
    const shot = async name => { await settle(); await p.screenshot({ path: path.join(DIR, name + '.png') }); };
    const layout = async () => { await settle(); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.bar>*,.theme-toggle,.league-nav button')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1); }).map(e => e.className)), []); };
    await p.goto(H); await p.waitForSelector('[data-theme-toggle]'); assert.equal(await p.getAttribute('html', 'data-theme'), 'light'); await shot('dashboard-light');
    await p.getByRole('button', { name: 'Dark mode', exact: true }).click(); assert.equal(await p.getAttribute('html', 'data-theme'), 'dark'); assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ball').trim()), '#1D5BFF');
    assert.equal(await p.locator('[data-theme-toggle]').getAttribute('aria-pressed'), 'true'); assert.equal(await p.evaluate(() => localStorage.rallyTheme), 'dark'); await shot('dashboard-dark');
    await p.reload(); await p.waitForSelector('[data-theme-toggle]'); assert.equal(await p.getAttribute('html', 'data-theme'), 'dark'); assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ball').trim()), '#1D5BFF');
    assert.equal(await p.locator('meta[name="theme-color"]').getAttribute('content'), '#080808');
    const second = await ctx.newPage(); await second.goto(H); await second.waitForSelector('[data-theme-toggle]');
    await second.getByRole('button', { name: 'Dark mode', exact: true }).click(); await p.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await second.close(); await p.getByRole('button', { name: 'Dark mode', exact: true }).click();
    for (const width of [320, 393, 560]) { await p.setViewportSize({ width, height: 852 }); await layout(); }
    await p.setViewportSize({ width: 393, height: 852 });
    await p.goto(H + `/#/l/${id}/games`); await p.waitForSelector('.sb'); await shot('games-dark'); await layout();
    // Compute actual text/background contrast for theme's key dark surfaces.
    const checkContrast = async selectors => {
      const results = await p.evaluate(selectors => {
        const rgb = x => (x.match(/[\d.]+/g) || []).map(Number);
        const blend = (top, bottom) => { const a = top[3] ?? 1; return top.slice(0, 3).map((v, i) => v * a + bottom[i] * (1 - a)); };
        const background = el => { if (!el) return [255, 255, 255]; return blend(rgb(getComputedStyle(el).backgroundColor), background(el.parentElement)); };
        const lum = c => c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
        return selectors.flatMap(selector => [...document.querySelectorAll(selector)].filter(el => el.getBoundingClientRect().width).map(el => { const bg = background(el), fg = blend(rgb(getComputedStyle(el).color), bg), a = lum(fg), b = lum(bg); return { selector, ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) }; }));
      }, selectors);
      for (const r of results) assert(r.ratio >= 4.5, JSON.stringify(r));
      return results.length;
    };
    let pairs = await checkContrast(['.theme-toggle', '.hero .nm', '.hero .meta div', '.hero .meta b', '.hero .pill', '.wk.on span', '.sb-top', '.sb-side .who', '.digits', '.round-h span']);
    await p.click('#league-tab-standings'); await p.waitForSelector('.board'); await shot('standings-dark'); pairs += await checkContrast(['.board-h', '.brow .nm', '.wl', '.pn']);
    await p.goto(H + `/#/l/${id}/manage/settings`); await p.waitForSelector('#s_name'); await p.fill('#s_name', 'Unsaved evening league');
    await p.getByRole('button', { name: 'Dark mode', exact: true }).click(); assert.equal(await p.inputValue('#s_name'), 'Unsaved evening league');
    await p.getByRole('button', { name: 'Dark mode', exact: true }).click(); assert.equal(await p.inputValue('#s_name'), 'Unsaved evening league'); pairs += await checkContrast(['.field label', '.opts button', '#save-settings', '#s_name']);
    await p.fill('#s_name', league.name); await p.goto(H + `/#/l/${id}/manage/share`); await p.waitForSelector('.qr img'); assert.equal(await p.locator('.qr').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');
    // Player header and dialogs must work at small widths too.
    const playerContext = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await playerContext.addInitScript(({ id, player }) => { localStorage.iosHint = '1'; localStorage.rallyTheme = 'dark'; localStorage.memberTokens = JSON.stringify({ [id]: { token: player.token, name: 'Tuesday Pickleball', role: 'player' } }); }, { id, player });
    await p.close(); p = await playerContext.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('request', r => { if (r.url().includes('/api/') && r.method() !== 'GET') writes.push(r.url()); });
    await p.goto(H + `/#/l/${id}/games`); await p.waitForSelector('[data-my-membership]');
    for (const width of [320, 393]) { await p.setViewportSize({ width, height: 852 }); await layout(); }
    await p.locator('.sb.mine').first().click(); await p.waitForSelector('#scA'); await shot('score-dialog-dark'); pairs += await checkContrast(['.sheet', '.sheet-close', '.score-in .who', '.score-in input', '.sheet .btn']);
    await p.getByRole('button', { name: 'Close dialog' }).click();
    await p.click('#league-tab-people'); await p.waitForSelector('.profile-edit'); await p.click('.profile-edit'); await p.waitForSelector('#photo-save'); await shot('profile-dialog-dark'); pairs += await checkContrast(['.sheet .muted', '#photo-save']);
    // The signed-out welcome and join form have the same working control.
    const guestContext = await browser.newContext({ viewport: { width: 320, height: 852 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const guest = await guestContext.newPage(); guest.on('pageerror', e => errors.push(e.message));
    await guest.goto(H); await guest.waitForSelector('.splash'); await guest.getByRole('button', { name: 'Dark mode', exact: true }).click();
    assert.equal(await guest.getAttribute('html', 'data-theme'), 'dark');
    await guest.getByRole('button', { name: 'Join a league', exact: true }).click(); await guest.waitForSelector('#code');
    await guest.fill('#code', 'AB'); await guest.focus('[data-theme-toggle]'); await guest.keyboard.press('Enter');
    assert.equal(await guest.inputValue('#code'), 'AB'); assert.equal(await guest.getAttribute('html', 'data-theme'), 'light');
    await guest.close();
    assert.deepEqual(errors, []); assert.deepEqual(writes, [], 'Theme changes must not write league data');
    console.log(`THEME PASS: saved preference, reload, cross-tab sync, mobile headers, retained drafts, QR white, dialogs and ${pairs} computed AA text contrast pairs. Screens: ${DIR}`);
  } finally { if (browser) await browser.close(); server.close(); }
})().catch(e => { console.error(e.stack); process.exitCode = 1; });
