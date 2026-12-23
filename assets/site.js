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
    set('[data-update-android]', '64-bit Android 7+');
    const sha = String(m.sha256 || '').trim();
    set('[data-update-sha]', /^[a-f0-9]{64}$/i.test(sha) ? sha : 'Published with the release');
    const notes = Array.isArray(m.notes) ? m.notes : (m.changelog ? String(m.changelog).split('\n') : []);
    const list = $('[data-update-notes]');
    if (list) list.innerHTML = notes.filter(Boolean).slice(0, 6).map(n => '<li>' + esc(n) + '</li>').join('');
    set('[data-update-status]', (m.title || ('MaxMovies' + (version ? ' v' + version : ''))) + ' is the latest official release.');
    btn.href = url;
    btn.classList.remove('disabled');
    btn.removeAttribute('aria-disabled');
    btn.innerHTML = '↓&nbsp; Download' + (version ? ' v' + esc(version) : '') + ' APK';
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
  } catch {
    status.innerHTML = '<span class="err">Could not load the catalogue right now. Please try again shortly.</span>';
  }
}

// Real APK download count from the official GitHub releases (sum of .apk
// asset download_count across releases). Hidden if the API is unreachable —
// never a fake number.
async function loadDownloadCount() {
  const els = $$('[data-download-count]');
  if (!els.length) return;
  try {
    const r = await fetch('https://api.github.com/repos/giddytj305-svg/maxmovies-releases/releases?per_page=100');
    if (!r.ok) throw new Error('github ' + r.status);
    const releases = await r.json();
    if (!Array.isArray(releases)) throw new Error('unexpected');
    let total = 0;
    for (const rel of releases) for (const a of (rel.assets || []))
      if (/\.apk$/i.test(a.name || '')) total += Number(a.download_count) || 0;
    els.forEach(el => el.textContent = total.toLocaleString('en-US'));
  } catch {
    els.forEach(el => { const box = el.closest('[data-download-count-box]'); if (box) box.style.display = 'none'; });
  }
}

// Cleaned app screenshots ship as base64 text assets (same pattern as the
// install-guide video); decode lazily into blob URLs when near the viewport.
function loadShots() {
  const imgs = $$('img[data-shot]');
  if (!imgs.length) return;
  const load = img => {
    fetch(img.dataset.shot).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(t => {
        const bin = atob(t.replace(/\s/g, '')), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        img.src = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
      }).catch(() => {});
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { io.unobserve(e.target); load(e.target); }
    }), { rootMargin: '300px' });
    imgs.forEach(img => io.observe(img));
  } else imgs.forEach(load);
}

function initInstallVideo() {
  const b = $('#installGuidePlay'), v = $('#installGuideVideo');
  if (!b || !v) return;
  b.addEventListener('click', () => {
    b.disabled = true; b.textContent = 'Loading video…';
    fetch('/assets/install-guide.mp4.b64').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(t => {
        const bin = atob(t.replace(/\s/g, '')), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        v.src = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
        b.remove(); return v.play();
      }).catch(() => { b.disabled = false; b.textContent = 'Video could not load — follow the steps below'; });
  });
}
document.addEventListener('DOMContentLoaded', () => {
  initInstallVideo();
  loadUpdate();
  loadDownloadCount();
  loadShots();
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
