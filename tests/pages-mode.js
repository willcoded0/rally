// Runs any existing browser suite against the deployed GitHub Pages frontend.
// Usage: PAGES_URL=https://willcoded0.github.io/rally node -r ./tests/pages-mode.js tests/e2e.js
// Page navigations to the local test server are rewritten to PAGES_URL, so the
// browser loads the real published HTML/JS/CSS from GitHub. API calls the app makes
// to the production API origin are routed to the suite's disposable local Django
// server, so tests never touch production data.
const PAGES = (process.env.PAGES_URL || '').replace(/\/$/, '');
const PROD_API = process.env.PAGES_API || 'https://pickleball.batmap.win';
if (PAGES) {
  const pw = require('playwright-core');
  const stats = { pagesLoads: 0, apiRouted: 0 };
  process.on('exit', () => console.log(`[pages-mode] ${stats.pagesLoads} page loads from ${PAGES}, ${stats.apiRouted} API calls routed to local Django`));
  const toPages = (url) => {
    const m = /^https?:\/\/(localhost|127\.0\.0\.1):(\d+)(\/[^#?]*)?(\?[^#]*)?(#.*)?$/.exec(url);
    if (!m) return { url };
    const p = (m[3] || '/');
    if (p !== '/' && p !== '/index.html') return { url };
    stats.pagesLoads++;
    return { url: PAGES + '/' + (m[4] || '') + (m[5] || ''), local: `http://${m[1]}:${m[2]}` };
  };
  const patchContext = (ctx) => {
    let local = null;
    ctx.route(PROD_API + '/api/**', async (route) => {
      stats.apiRouted++;
      const target = route.request().url().replace(PROD_API, local || 'http://127.0.0.1:3131');
      try { const res = await route.fetch({ url: target }); await route.fulfill({ response: res }); }
      catch (e) { await route.abort(); }
    });
    // Permissions granted to the local origin must apply to the Pages origin instead.
    const grant = ctx.grantPermissions.bind(ctx);
    ctx.grantPermissions = (perms, opts = {}) => grant(perms, opts.origin ? { ...opts, origin: new URL(PAGES).origin } : opts);
    const origNewPage = ctx.newPage.bind(ctx);
    ctx.newPage = async (...a) => patchPage(await origNewPage(...a), (l) => { local = l; });
    ctx.on('page', (p) => patchPage(p, (l) => { local = l; }));
    return ctx;
  };
  const patchPage = (page, setLocal) => {
    if (page.__pagesPatched) return page; page.__pagesPatched = true;
    // Page-level routes that call continue() must still reach the local API, not production.
    const origRoute = page.route.bind(page);
    page.route = (pattern, handler, opts) => origRoute(pattern, async (route, req) => {
      if (route.request().url().startsWith(PROD_API)) {
        const cont = route.continue.bind(route);
        route.continue = (o) => (o && o.url) ? cont(o) : route.fallback(o);
      }
      return handler(route, req);
    }, opts);
    const orig = page.goto.bind(page);
    page.goto = (url, opts) => { const r = toPages(url); if (r.local) setLocal(r.local); return orig(r.url, opts); };
    return page;
  };
  for (const type of [pw.chromium, pw.webkit, pw.firefox]) {
    const lpc = type.launchPersistentContext.bind(type);
    type.launchPersistentContext = async (...a) => patchContext(await lpc(...a));
    const launch = type.launch.bind(type);
    type.launch = async (...a) => {
      const browser = await launch(...a);
      const nc = browser.newContext.bind(browser);
      browser.newContext = async (...b) => patchContext(await nc(...b));
      const np = browser.newPage.bind(browser);
      browser.newPage = async (...b) => { const p = await np(...b); patchContext(p.context()); return patchPage(p, () => {}); };
      return browser;
    };
  }
}
