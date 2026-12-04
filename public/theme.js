/* Apply before first paint. Theme is a browser preference, never league data. */
(() => {
  const key = 'rallyTheme';
  let dark = false;
  try { dark = localStorage.getItem(key) === 'dark'; } catch { /* Storage may be disabled. */ }
  const moon = '<path d="M20.5 13A8.5 8.5 0 0111 3.5 8.5 8.5 0 1020.5 13z"/>';
  const sun = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>';
  function apply() {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#080808' : '#FFFFFF');
    document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute('content', dark ? 'black-translucent' : 'default');
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      button.setAttribute('aria-pressed', String(dark));
      button.title = dark ? 'Switch to light mode' : 'Switch to black and blue dark mode';
      button.innerHTML = '<svg class="i" aria-hidden="true" viewBox="0 0 24 24">' + (dark ? sun : moon) + '</svg><span class="theme-label">' + (dark ? 'Light' : 'Dark') + '</span>';
    });
  }
  window.RallyTheme = {
    refresh: apply,
    toggle() { dark = !dark; try { localStorage.setItem(key, dark ? 'dark' : 'light'); } catch { /* Still works for this page. */ } apply(); }
  };
  window.addEventListener('storage', event => { if (event.key === key || event.key === null) { dark = event.key !== null && event.newValue === 'dark'; apply(); } });
  apply();
})();
