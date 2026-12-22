// MaxMovies website: dynamic update manifest + catalogue.
// The update card always reflects the public release manifest; when a new
// release is published there, this page shows it automatically — no site
// redeploy needed. If the manifest is missing/unreachable, the download
// button stays honestly disabled instead of pointing anywhere fake.
const MANIFEST_URL = 'https://raw.githubusercontent.com/giddytj305-svg/maxmovies-releases/main/maxmovies-update.json';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function fmtSize(v) {
  if (v == null || v === '') return '—';
  if (typeof v === 'string' && /[a-z]/i.test(v)) return v;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
}
function validApkUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && url.hostname === 'github.com'
      && url.pathname.startsWith('/giddytj305-svg/maxmovies-releases/releases/download/')
      && url.pathname.toLowerCase().endsWith('.apk');
  } catch { return false; }
}
async function loadUpdate() {
  const btn = $('[data-apk-btn]'); if (!btn) return;
  const set = (sel, txt) => $$(sel).forEach(el => el.textContent = txt);
  try {
    const r = await fetch(MANIFEST_URL, { cache: 'no-store' });
    if (!r.ok) throw new Error('manifest ' + r.status);
    const m = await r.json();
    const url = m.url || m.downloadUrl || m.apkUrl;
    if (!validApkUrl(url)) throw new Error('no valid apk url');
    const version = String(m.version || '').replace(/^v/i, '');
    set('[data-update-version]', version ? 'v' + version : 'Latest');
    set('[data-update-size]', fmtSize(m.size ?? m.apkSize ?? m.fileSize ?? m.sizeBytes));
    set('[data-update-android]', m.minAndroid || 'Android 7.0+');
    const sha = String(m.sha256 || '').trim();
    set('[data-update-sha]', /^[a-f0-9]{64}$/i.test(sha) ? sha : 'Published with the release');
    const notes = Array.isArray(m.notes) ? m.notes : (m.changelog ? String(m.changelog).split('\n') : []);
    const list = $('[data-update-notes]');
    if (list) list.innerHTML = notes.filter(Boolean).slice(0, 6).map(n => '<li>' + esc(n) + '</li>').join('');
    set('[data-update-status]', (m.title || ('MaxMovies' + (version ? ' v' + version : ''))) + ' is the latest official release.');
    btn.href = url;
    btn.classList.remove('disabled');
    btn.removeAttribute('aria-disabled');
    btn.innerHTML = '⬇&nbsp; Download MaxMovies' + (version ? ' v' + esc(version) : '') + ' APK';
  } catch {
    set('[data-update-status]', 'The public APK link is being pinned to the signed release. Check back shortly — this page updates itself when it is published.');
    btn.textContent = 'APK download coming shortly';
  }
}

// Catalogue (preserved from the previous site: trending + search via /api).
async function loadCatalogue(url, label) {
  const grid = $('#grid'); if (!grid) return;
  const status = $('#status'), h = $('#catalogue-title');
  if (h) h.textContent = label;
  status.textContent = 'Loading…'; grid.innerHTML = '';
  try {
    const r = await fetch(url); const j = await r.json();
    if (!j.success) throw new Error(j.error || 'failed');
    const items = j.data.items || [];
    grid.innerHTML = items.map(t => `<a class="poster" href="/title/${encodeURIComponent(t.id)}">
      <img loading="lazy" src="${esc(t.cover)}" alt="" onerror="this.style.visibility='hidden'">
      <div><b>${esc(t.title)}</b><small>${esc(t.year)}${t.rating ? ' • ★ ' + esc(t.rating) : ''}</small></div></a>`).join('');
    status.textContent = items.length ? 'Tap a title to open it in the app.' : 'Nothing found — try another search.';
    // Fill the phone previews with real catalogue posters.
    const covers = items.map(t => t.cover).filter(Boolean);
    $$('[data-poster]').forEach((img, i) => { if (covers[i % covers.length]) img.src = covers[i % covers.length]; });
    const feat = $('[data-featured-title]');
    if (feat && items[0]) feat.innerHTML = esc(items[0].title) + '<small>' + esc(items[0].year) + (items[0].rating ? ' • ★ ' + esc(items[0].rating) : '') + '</small>';
  } catch {
    status.innerHTML = '<span class="err">Could not load the catalogue right now. Please try again shortly.</span>';
  }
}
document.addEventListener('DOMContentLoaded', () => {
  loadUpdate();
  const form = $('#search-form');
  if (form) {
    loadCatalogue('/api/trending', 'Trending now');
    form.addEventListener('submit', e => {
      e.preventDefault();
      const q = $('#q').value.trim();
      if (q) loadCatalogue('/api/search?q=' + encodeURIComponent(q), 'Results for “' + q + '”');
    });
  }
  $$('[data-year]').forEach(el => el.textContent = new Date().getFullYear());
});
