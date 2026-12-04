// Read-only checks of the real deployment: GitHub Pages frontend + production API.
// Only GET/OPTIONS requests reach production, plus one deliberately failing login. Nothing is created, edited or deleted.
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), os = require('os');
const PAGES = (process.env.PAGES_URL || 'https://willcoded0.github.io/rally').replace(/\/$/, '');
const API = process.env.PAGES_API || 'https://pickleball.batmap.win';
const ORIGIN = new URL(PAGES).origin;
let passed = 0; const failed = [];
const check = async (name, fn) => { try { await fn(); passed++; console.log('ok   ', name); } catch (e) { failed.push(name); console.log('FAIL ', name, '-', e.message); } };
const expect = (c, msg) => { if (!c) throw new Error(msg || 'expectation failed'); };
const get = (u, h = {}) => fetch(u, { headers: h, redirect: 'manual' });

(async () => {
  // ---- Static hosting ----
  const assets = { '/': 'text/html', '/index.html': 'text/html', '/config.js': 'javascript', '/theme.js': 'javascript', '/usability.js': 'javascript', '/sw.js': 'javascript',
    '/theme.css': 'text/css', '/desktop.css': 'text/css', '/manifest.webmanifest': '', '/icon.svg': 'image/svg', '/icon-192.png': 'image/png', '/icon-512.png': 'image/png',
    '/apple-touch-icon.png': 'image/png', '/brand/rally-mark.svg': 'image/svg', '/brand/rally-logo-light.svg': 'image/svg', '/brand/rally-logo-dark.svg': 'image/svg' };
  for (const [p, type] of Object.entries(assets)) await check(`Pages serves ${p}`, async () => {
    const r = await get(PAGES + p); expect(r.status === 200, 'status ' + r.status);
    if (type) expect((r.headers.get('content-type') || '').includes(type), 'content-type ' + r.headers.get('content-type'));
    expect((await r.arrayBuffer()).byteLength > 50, 'empty body');
  });
  await check('Pages has no leaked server files', async () => {
    for (const p of ['/rally.sqlite3', '/.env', '/manage.py', '/league/views.py']) expect((await get(PAGES + p)).status === 404, p + ' is public');
  });
  await check('config.js points at production API', async () => expect((await (await get(PAGES + '/config.js')).text()).includes(API)));
  const html = await (await get(PAGES + '/')).text();
  await check('index.html uses only relative asset paths', async () => {
    const abs = [...html.matchAll(/(?:href|src)="(\/[^"/][^"]*)"/g)].map(m => m[1]); expect(abs.length === 0, 'absolute: ' + abs.join(', '));
  });
  await check('every local asset referenced by index.html resolves', async () => {
    const refs = [...new Set([...html.matchAll(/(?:href|src)="\.\/([^"?#]+)/g)].map(m => m[1]))];
    expect(refs.length >= 5, 'too few refs');
    for (const r of refs) expect((await get(PAGES + '/' + r)).status === 200, r + ' missing');
  });
  await check('manifest is valid and icons resolve', async () => {
    const m = await (await get(PAGES + '/manifest.webmanifest')).json();
    expect(m.name && m.start_url === './', 'start_url ' + m.start_url);
    for (const i of m.icons) { const r = await get(new URL(i.src, PAGES + '/').href); expect(r.status === 200, i.src); }
  });
  await check('service worker shell files all exist', async () => {
    const sw = await (await get(PAGES + '/sw.js')).text();
    const shell = JSON.parse(sw.match(/SHELL=(\[[^\]]*\])/)[1].replace(/'/g, '"'));
    for (const f of shell) expect((await get(new URL(f, PAGES + '/').href)).status === 200, f);
  });
  await check('PNG icons are real PNGs of the right size', async () => {
    for (const [f, s] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
      const b = Buffer.from(await (await get(PAGES + '/' + f)).arrayBuffer());
      expect(b.slice(1, 4).toString() === 'PNG', f + ' not PNG'); expect(b.readUInt32BE(16) === s && b.readUInt32BE(20) === s, `${f} is ${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`);
    }
  });

  // ---- Production API + CORS (read-only) ----
  await check('API healthz', async () => { const j = await (await get(API + '/healthz')).json(); expect(j.ok && j.backend === 'django'); });
  await check('API status from Pages origin has CORS', async () => {
    const r = await get(API + '/api/status', { Origin: ORIGIN }); expect(r.status === 200); expect(r.headers.get('access-control-allow-origin') === ORIGIN, 'ACAO ' + r.headers.get('access-control-allow-origin'));
    const j = await r.json(); expect(typeof j.needsSetup === 'boolean');
  });
  for (const m of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) await check(`CORS preflight allows ${m}`, async () => {
    const r = await fetch(API + '/api/leagues', { method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': m, 'Access-Control-Request-Headers': 'authorization,content-type' } });
    expect(r.status === 204, 'status ' + r.status);
    expect((r.headers.get('access-control-allow-methods') || '').includes(m)); expect(/authorization/i.test(r.headers.get('access-control-allow-headers') || ''));
  });
  for (const o of ['https://evil.example', 'https://willcoded0.github.io.evil.example', 'null', 'http://willcoded0.github.io']) await check(`CORS denies origin ${o}`, async () => {
    const r = await get(API + '/api/status', { Origin: o }); expect(!r.headers.get('access-control-allow-origin'), 'allowed!');
    const pre = await fetch(API + '/api/leagues', { method: 'OPTIONS', headers: { Origin: o, 'Access-Control-Request-Method': 'DELETE' } });
    expect(!pre.headers.get('access-control-allow-origin'), 'preflight allowed!');
  });
  await check('CORS not applied to non-API paths', async () => expect(!(await get(API + '/', { Origin: ORIGIN })).headers.get('access-control-allow-origin')));
  await check('API responses are not cacheable', async () => expect((await get(API + '/api/status')).headers.get('cache-control') === 'no-store'));
  await check('unauthenticated league list is refused', async () => { const r = await get(API + '/api/leagues', { Origin: ORIGIN }); expect(r.status >= 400 && r.status < 500, 'status ' + r.status); });
  await check('bogus bearer token is refused', async () => { const r = await get(API + '/api/leagues', { Origin: ORIGIN, Authorization: 'Bearer not-a-real-token' }); expect(r.status >= 400 && r.status < 500, 'status ' + r.status); });
  await check('unknown league id is refused', async () => { const r = await get(API + '/api/leagues/doesnotexist', { Origin: ORIGIN }); expect(r.status >= 400 && r.status < 500, 'status ' + r.status); });
  await check('errors still carry CORS so the app can show them', async () => expect((await get(API + '/api/leagues', { Origin: ORIGIN })).headers.get('access-control-allow-origin') === ORIGIN));

  // ---- Real browser on the real Pages site, talking to the real API (reads only) ----
  const root = path.join(os.homedir(), '.cache/ms-playwright'); const d = fs.readdirSync(root).find(x => /^chromium-\d+$/.test(x));
  const browser = await chromium.launch({ executablePath: path.join(root, d, 'chrome-linux64/chrome') });
  const viewports = { phone: { width: 393, height: 852, isMobile: true, hasTouch: true }, tablet: { width: 820, height: 1180 }, desktop: { width: 1440, height: 900 } };
  for (const [vname, vp] of Object.entries(viewports)) for (const theme of ['light', 'dark']) {
    await check(`browser ${vname}/${theme}: home loads with no errors and reaches API`, async () => {
      const { width, height, ...rest } = vp;
      const ctx = await browser.newContext({ viewport: { width, height }, ...rest, colorScheme: theme });
      const page = await ctx.newPage(); const errors = []; const apiCalls = []; const bad = [];
      page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
      page.on('request', r => { if (r.url().startsWith(API + '/api/')) { apiCalls.push(r.method() + ' ' + r.url()); if (r.method() !== 'GET' && r.method() !== 'OPTIONS') bad.push(r.url()); } });
      page.on('response', r => { if (r.url().startsWith(PAGES) && r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
      await page.goto(PAGES + '/', { waitUntil: 'networkidle' });
      await page.waitForSelector('text=Join a league');
      expect(await page.locator('img[src*="icon.svg"]').first().evaluate(i => i.complete && i.naturalWidth > 0), 'logo image did not render');
      expect(apiCalls.some(c => c.includes('/api/status')), 'never called production API');
      expect(bad.length === 0, 'wrote to production: ' + bad.join());
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); expect(!overflow, 'horizontal overflow');
      expect(errors.length === 0, errors.join(' | '));
      await page.screenshot({ path: `/tmp/rally-all/smoke-${vname}-${theme}.png` }); await ctx.close();
    });
  }
  for (const route of ['#/join', '#/login', '#/join/ZZ-ZZZZ']) await check(`browser route ${route} renders`, async () => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } }); const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (r.url().startsWith(API) && !['GET', 'OPTIONS'].includes(r.method())) errors.push('write ' + r.url()); });
    await page.goto(PAGES + '/' + route, { waitUntil: 'networkidle' });
    expect((await page.locator('body').innerText()).trim().length > 20, 'blank page');
    expect(errors.length === 0, errors.join(' | ')); await ctx.close();
  });
  await check('login form rejects wrong password via production API without crashing', async () => {
    // A failed login is a read-only check: no account, league or session is created.
    const ctx = await browser.newContext(); const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(PAGES + '/#/login', { waitUntil: 'networkidle' });
    const user = page.locator('input').first(); if (await page.locator('#u').count()) await page.fill('#u', 'rally-smoke-test-nonexistent'); else await user.fill('rally-smoke-test-nonexistent');
    await page.fill('#p', 'definitely-wrong-password-123');
    const [resp] = await Promise.all([page.waitForResponse(r => r.url().startsWith(API + '/api/login')), page.keyboard.press('Enter')]);
    expect(resp.status() >= 400 && resp.status() < 500, 'login status ' + resp.status());
    expect(resp.headers()['access-control-allow-origin'] === ORIGIN, 'login response missing CORS');
    expect(errors.length === 0, errors.join(' | ')); await ctx.close();
  });
  await check('service worker installs and app shell works offline', async () => {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await page.goto(PAGES + '/', { waitUntil: 'networkidle' });
    await page.evaluate(() => navigator.serviceWorker.ready); await page.reload({ waitUntil: 'networkidle' });
    await ctx.setOffline(true); await page.reload(); await page.waitForSelector('text=Could not connect to Rally', { timeout: 10000 }); expect(await page.locator('text=Try again').count() > 0, 'no retry button offline');
    await ctx.close();
  });
  await check('invite links generated on Pages stay on Pages', async () => {
    const ctx = await browser.newContext(); const page = await ctx.newPage(); await page.goto(PAGES + '/', { waitUntil: 'networkidle' });
    const link = await page.evaluate(() => `${location.origin}${location.pathname}#/join/AB-CDEF`); expect(link === PAGES + '/#/join/AB-CDEF', link); await ctx.close();
  });
  await browser.close();
  console.log(`\nSMOKE: ${passed} passed, ${failed.length} failed`); if (failed.length) { console.log('FAILED: ' + failed.join('; ')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
