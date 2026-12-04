/* Shared safety and accessibility for Rally's task screens. No draft values leave memory. */
(() => {
  const baselines = new WeakMap();
  let renderedHash = null, returnFocus = null, writes = 0, wasOffline = !navigator.onLine;
  const activeWrites = new Set();
  const app = () => document.getElementById('app');
  const sheet = () => document.querySelector('#sheetwrap .sheet');
  const fingerprint = root => JSON.stringify([
    ...[...root.querySelectorAll('input,select,textarea')].filter(e => !e.readOnly).map(e => [e.id, e.type === 'checkbox' ? e.checked : e.type === 'file' ? [...e.files].map(f => [f.name, f.size]) : e.value]),
    ...[...root.querySelectorAll('.opts[data-v],#divs button,.avatar-choices button')].map(e => [e.id, e.dataset.v, e.className, e.getAttribute('aria-pressed')]),
    root.querySelector('#photo-preview')?.innerHTML || ''
  ]);
  const currentForm = () => sheet() || app()?.querySelector('.screen');
  const tracked = root => root && (root.matches('.sheet') || root.querySelector('#create,#s_name,#n,#u,#np'));
  const markClean = root => { if (root) baselines.set(root, fingerprint(root)); };
  const dirty = root => !!(tracked(root) && baselines.has(root) && baselines.get(root) !== fingerprint(root));
  const hasChanges = () => dirty(sheet()) || dirty(app()?.querySelector('.screen'));
  function enhance(root) {
    if (!root) return;
    root.querySelectorAll('.field').forEach(field => {
      const label = field.querySelector('label'), input = field.querySelector('input,select,textarea');
      if (label && input?.id && !label.contains(input)) label.htmlFor = input.id;
    });
    root.querySelectorAll('.err').forEach(e => { e.setAttribute('role', 'alert'); e.setAttribute('aria-atomic', 'true'); });
    markClean(root);
  }
  function connectionStatus() {
    document.getElementById('connection-status')?.remove();
    if (navigator.onLine && !wasOffline) return;
    const region = document.createElement('div');
    region.id = 'connection-status'; region.className = 'connection-status'; region.setAttribute('role', 'status');
    region.textContent = navigator.onLine ? 'Connection restored. Your entries are still here. Try saving again when you are ready.' : 'You’re offline. Keep this page open. Changes cannot be saved until you reconnect.';
    const body = app()?.querySelector('.body');
    if (sheet()) sheet().querySelector('.sheet-top').after(region);
    else if (body) body.before(region); else app()?.querySelector('.screen')?.append(region);
  }
  function guardRoute() {
    const target = location.hash;
    if (renderedHash === null) return true;
    if (writes || (target === renderedHash && hasChanges())) {
      if (target !== renderedHash) { history.replaceState(null, '', renderedHash || location.pathname); notify('Please wait for saving to finish before leaving.'); }
      return false;
    }
    if (target !== renderedHash && hasChanges() && !confirm('Discard your unsaved changes? Choose Cancel to keep editing, or OK to leave without saving.')) {
      history.replaceState(null, '', renderedHash || location.pathname); return false;
    }
    if (target !== renderedHash && hasChanges()) { markClean(sheet()); markClean(app()?.querySelector('.screen')); }
    return true;
  }
  function notify(message) {
    const region = document.createElement('div'); region.className = 'toast'; region.setAttribute('role', 'status'); region.textContent = message;
    document.body.append(region); setTimeout(() => region.remove(), 5000);
  }
  function showFailure(error, retry) {
    const root = sheet() || app()?.querySelector('.body') || app();
    root.querySelector('[data-action-error]')?.remove();
    const region = document.createElement('div'); region.className = 'action-error'; region.dataset.actionError = 'true'; region.setAttribute('role', 'alert');
    const text = document.createElement('p'); text.textContent = error.message || String(error);
    const dismiss = document.createElement('button'); dismiss.className = 'btn sm ghost'; dismiss.textContent = 'Dismiss message'; dismiss.onclick = () => region.remove();
    region.append(text);
    if (retry) { const again = document.createElement('button'); again.className = 'btn sm'; again.textContent = 'Try again'; again.onclick = retry; region.append(again); }
    region.append(dismiss);
    if (root.matches('.sheet')) root.querySelector('.sheet-top').after(region); else root.prepend(region);
    region.scrollIntoView({ block: 'nearest' });
  }
  function openSheet(html) {
    const previous = sheet(), originalFocus = returnFocus;
    if (previous && !closeSheet()) return false;
    returnFocus = previous ? originalFocus : document.activeElement;
    const wrap = document.createElement('div'); wrap.id = 'sheetwrap';
    wrap.innerHTML = '<div class="scrim" aria-hidden="true"></div><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1"><div class="sheet-top"><div class="grab" aria-hidden="true"></div><button class="sheet-close" type="button" aria-label="Close dialog">Close ×</button></div>' + html + '</section>';
    document.body.append(wrap);
    const dialog = sheet(), heading = dialog.querySelector('h2');
    if (heading) heading.id = 'sheet-title'; else dialog.setAttribute('aria-label', 'League action');
    if (!heading) dialog.removeAttribute('aria-labelledby');
    wrap.querySelector('.scrim').onclick = () => closeSheet();
    wrap.querySelector('.sheet-close').onclick = () => closeSheet();
    app().inert = true;
    enhance(dialog);
    connectionStatus();
    dialog.focus({ preventScroll: true });
    return true;
  }
  function closeSheet(force = false) {
    const wrap = document.getElementById('sheetwrap');
    if (!wrap) return true;
    if (!force && writes) { notify('Please wait for saving to finish.'); return false; }
    if (!force && dirty(sheet()) && !confirm('Discard your unsaved changes? Choose Cancel to keep editing, or OK to close without saving.')) return false;
    wrap.remove(); app().inert = false;
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
    connectionStatus();
    return true;
  }
  document.addEventListener('keydown', event => {
    const dialog = sheet(); if (!dialog) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeSheet(); return; }
    if (event.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll('button,a[href],input,select,textarea,summary,[tabindex="0"]')].filter(e => !e.disabled && e.tabIndex >= 0 && e.getClientRects().length);
    if (!focusable.length) { event.preventDefault(); dialog.focus(); return; }
    const first = focusable[0], last = focusable[focusable.length - 1], current = document.activeElement;
    if (event.shiftKey && (current === first || current === dialog || !dialog.contains(current))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (current === last || current === dialog || !dialog.contains(current))) { event.preventDefault(); first.focus(); }
  }, true);
  document.addEventListener('focusin', event => {
    const dialog = sheet(); if (dialog && !dialog.contains(event.target)) dialog.focus({ preventScroll: true });
  });
  addEventListener('beforeunload', event => { if (hasChanges() || writes) { event.preventDefault(); event.returnValue = ''; } });
  addEventListener('offline', () => { wasOffline = true; connectionStatus(); });
  addEventListener('online', connectionStatus);

  class APIError extends Error {
    constructor(message, status = 0, uncertain = false) { super(message); this.status = status; this.uncertain = uncertain; }
  }
  async function request(path, options, token) {
    const method = options.method || 'GET', write = method !== 'GET', root = currentForm(), initial = root ? fingerprint(root) : null;
    const key = method + ':' + path + ':' + JSON.stringify(options.body || {});
    if (write && activeWrites.has(key)) throw new APIError('This action is already saving. Please wait.');
    if (!navigator.onLine) throw new APIError('You’re offline. Your entries are still here. Reconnect, then try again.');
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), UX.timeout);
    const controls = write && root ? [...root.querySelectorAll('button,input,select,textarea')].map(e => [e, e.disabled]) : [];
    if (write) { writes++; activeWrites.add(key); controls.forEach(([e]) => e.disabled = true); }
    try {
      const response = await fetch(RALLY_API + '/api/' + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: options.body ? JSON.stringify(options.body) : undefined, signal: controller.signal });
      let data;
      try { data = await response.json(); }
      catch { throw new APIError(write ? 'We could not confirm this save. Your entries are still here. Check the latest result before trying again.' : 'The server did not send a usable response. Try again in a moment.', response.status, write); }
      if (!response.ok) throw new APIError(data.error || (response.status >= 500 ? 'The server is having trouble. Your entries are still here. Try again in a moment.' : 'This action could not be completed. Please check your details.'), response.status);
      if (write && root) baselines.set(root, initial);
      if (wasOffline) { wasOffline = false; document.getElementById('connection-status')?.remove(); }
      return data;
    } catch (error) {
      if (error instanceof APIError) throw error;
      throw new APIError(write ? 'We could not confirm this save. Your entries are still here. Check your connection and the latest result before trying again.' : (error.name === 'AbortError' ? 'The connection is taking too long. Try again when your connection is stronger.' : 'Could not connect to Rally. Check your connection, then try again.'), 0, write);
    } finally {
      clearTimeout(timer); if (write) { writes--; activeWrites.delete(key); controls.forEach(([e, disabled]) => { if (e.isConnected) e.disabled = disabled; }); }
    }
  }
  window.UX = {
    timeout: 20000, request, showFailure, openSheet, closeSheet, guardRoute, hasChanges, markClean, enhance,
    screenReady() { renderedHash = location.hash; enhance(app()?.querySelector('.screen')); connectionStatus(); },
    navigationBusy(busy) { app()?.querySelectorAll('.screen > .bar,.screen > .body').forEach(e => { e.inert = busy; e.setAttribute('aria-busy', String(busy)); }); },
    routeReady() { this.navigationBusy(false); markClean(app()?.querySelector('.screen')); },
    get saving() { return writes > 0; }
  };
})();
