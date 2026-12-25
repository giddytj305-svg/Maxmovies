// MaxMovies website: dynamic update manifest + catalogue.
// The update card always reflects the public release manifest; when a new
// release is published there, this page shows it automatically — no site
// redeploy needed. If the manifest is missing/unreachable, the download
// button stays honestly disabled instead of pointing anywhere fake.
const MANIFEST_URL = 'https://raw.githubusercontent.com/giddytj305-svg/maxmovies-releases/main/maxmovies-update.json';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const safeImg = u => { try { const x=new URL(String(u||'')); return x.protocol==='https:' ? x.href : ''; } catch { return ''; } };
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

// Catalogue: metadata only (posters, titles, ratings, dates) via /api.
// No stream or download sources are ever requested or shown here.
const fmtDate = d => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
  if (!m) return '';
  return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
function posterCard(t, comingSoon) {
  const badge = comingSoon && t.appointmentDate ? fmtDate(t.appointmentDate)
    : (t.rating ? '★ ' + t.rating : '');
  const meta = [t.year, t.isSeries ? 'Series' : 'Movie'].filter(Boolean).join(' • ');
  return `<a class="poster" href="/title/${encodeURIComponent(t.id)}${comingSoon && t.appointmentDate ? '?soon=' + encodeURIComponent(t.appointmentDate.slice(0,10)) : ''}" aria-label="${esc(t.title)}">
    <span class="poster-img"><img loading="lazy" src="${esc(safeImg(t.cover))}" alt="" onerror="this.style.visibility='hidden'">${badge ? `<span class="badge${comingSoon ? ' soon' : ''}">${esc(badge)}</span>` : ''}</span>
    <span class="poster-txt"><b>${esc(t.title)}</b><small>${esc(meta)}</small></span></a>`;
}
let catalogueRails = [], activeGenre = '';
function renderRails() {
  const wrap = $('#rails'); if (!wrap) return;
  const match = t => !activeGenre || String(t.genre || '').toLowerCase().split(',').map(g => g.trim()).includes(activeGenre.toLowerCase());
  wrap.innerHTML = catalogueRails.map(r => {
    const items = r.items.filter(match).slice(0, 16);
    if (items.length < 2) return '';
    return `<div class="rail"><div class="rail-head"><h3>${esc(r.title)}</h3>${r.comingSoon ? '<span class="soon-tag">Coming soon</span>' : ''}</div>
      <div class="rail-row">${items.map(t => posterCard(t, r.comingSoon)).join('')}</div></div>`;
  }).join('') || '<p class="note">Nothing in this genre right now — try All.</p>';
}
function renderChips(all) {
  const box = $('#genre-chips'); if (!box) return;
  const counts = {};
  all.forEach(t => String(t.genre || '').split(',').forEach(g => { g = g.trim(); if (g) counts[g] = (counts[g] || 0) + 1; }));
  const genres = Object.entries(counts).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([g]) => g);
  if (!genres.length) { box.innerHTML = ''; return; }
  box.innerHTML = ['', ...genres].map(g =>
    `<button type="button" class="chip${g === activeGenre ? ' on' : ''}" data-genre="${esc(g)}">${esc(g || 'All')}</button>`).join('');
  box.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => {
    activeGenre = c.dataset.genre; renderChips(all); renderRails();
  }));
}
async function loadRails() {
  const wrap = $('#rails'), status = $('#status'); if (!wrap) return;
  const get = u => fetch(u).then(r => r.json()).then(j => { if (!j.success) throw new Error(j.error || 'failed'); return j.data; });
  const [trend, home] = await Promise.allSettled([get('/api/trending'), get('/api/home')]);
  const trending = trend.status === 'fulfilled' ? (trend.value.items || []) : [];
  const sections = home.status === 'fulfilled' ? (home.value.sections || []) : [];
  const hero = home.status === 'fulfilled' ? (home.value.hero || []) : [];
  const uniq = arr => [...new Map(arr.map(t => [t.id, t])).values()];
  const all = uniq([...trending, ...hero, ...sections.flatMap(s2 => s2.items)]);
  if (!all.length) {
    status.innerHTML = '<span class="err">Could not load the catalogue right now. Please try again shortly.</span>';
    return;
  }
  const used = new Set(trending.map(t => t.id));
  const popularSec = sections.filter(s2 => !s2.comingSoon).sort((a, b) => b.items.length - a.items.length)[0];
  const popular = uniq([...hero, ...(popularSec ? popularSec.items : [])]).filter(t => !used.has(t.id));
  popular.forEach(t => used.add(t.id));
  const coming = uniq(sections.filter(s2 => s2.comingSoon).flatMap(s2 => s2.items))
    .sort((a, b) => String(a.appointmentDate || '9999').localeCompare(String(b.appointmentDate || '9999')));
  const topRated = all.filter(t => Number(t.rating) > 0)
    .sort((a, b) => Number(b.rating) - Number(a.rating));
  const topFresh = topRated.filter(t => !used.has(t.id));
  catalogueRails = [
    { title: 'Trending now', items: trending },
    { title: 'Popular', items: popular.length >= 4 ? popular : uniq([...hero, ...sections.filter(s2 => !s2.comingSoon).flatMap(s2 => s2.items)]) },
    { title: 'Coming soon', comingSoon: true, items: coming },
    { title: 'Top rated', items: topFresh.length >= 4 ? topFresh : topRated },
  ].filter(r => r.items.length >= 2);
  status.textContent = 'Tap a title for details, then open it in the app.';
  renderChips(all);
  renderRails();
}
async function loadSearch(q) {
  const grid = $('#grid'), status = $('#status'), h = $('#catalogue-title'), rails = $('#rails'), chips = $('#genre-chips');
  if (!grid) return;
  if (h) h.textContent = 'Results for “' + q + '”';
  status.textContent = 'Searching…';
  try {
    const r = await fetch('/api/search?q=' + encodeURIComponent(q)); const j = await r.json();
    if (!j.success) throw new Error(j.error || 'failed');
    const items = j.data.items || [];
    if (rails) rails.hidden = true;
    if (chips) chips.hidden = true;
    grid.hidden = false;
    grid.innerHTML = items.map(t => posterCard(t, !!t.appointmentDate)).join('');
    status.innerHTML = items.length
      ? 'Tap a title for details. <button type="button" class="linklike" id="clear-search">Back to catalogue</button>'
      : 'Nothing found — try another search. <button type="button" class="linklike" id="clear-search">Back to catalogue</button>';
    const clear = $('#clear-search');
    if (clear) clear.addEventListener('click', () => {
      grid.hidden = true; grid.innerHTML = '';
      if (rails) rails.hidden = false;
      if (chips) chips.hidden = false;
      if (h) h.textContent = 'Explore the catalogue';
      $('#q').value = '';
      status.textContent = 'Tap a title for details, then open it in the app.';
    });
  } catch {
    status.innerHTML = '<span class="err">Search could not load right now. Please try again shortly.</span>';
  }
}


// Sports fixtures: real provider data via /api/sports (metadata only,
// no stream sources). Logos/names/scores come from the provider; a
// missing logo falls back to team initials, never a fake crest.
function fixtureCard(m) {
  const when = new Date(m.startTime);
  const date = when.toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short' });
  const time = when.toLocaleTimeString('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hour12: false });
  const team = t => `<span class="fx-team">${t.logo
    ? `<img loading="lazy" src="${esc(safeImg(t.logo))}" alt="" onerror="this.outerHTML='<span class=\\'fx-initials\\'>${esc((t.abbreviation || t.name).slice(0, 3).toUpperCase())}</span>'">`
    : `<span class="fx-initials">${esc((t.abbreviation || t.name).slice(0, 3).toUpperCase())}</span>`}<b>${esc(t.name)}</b></span>`;
  const centre = m.status === 'live'
    ? `<span class="fx-live"><i></i>LIVE</span><strong>${esc(m.home.score ?? '–')} - ${esc(m.away.score ?? '–')}</strong>`
    : m.status === 'finished'
      ? `<span class="fx-ft">Full time</span><strong>${esc(m.home.score ?? '–')} - ${esc(m.away.score ?? '–')}</strong>`
      : `<span class="fx-vs">VS</span><strong>${esc(time)} EAT</strong>`;
  return `<article class="fixture${m.status === 'live' ? ' is-live' : ''}">
    <header><span>${esc(m.league)}</span><time>${esc(date)}</time></header>
    <div class="fx-main">${team(m.home)}<span class="fx-centre">${centre}</span>${team(m.away)}</div>
  </article>`;
}
async function loadFixtures() {
  const wrap = $('#fixtures'), status = $('#sports-status');
  if (!wrap || !status) return;
  try {
    const r = await fetch('/api/sports'); const j = await r.json();
    if (!j.success) throw new Error(j.error || 'failed');
    const fixtures = j.data.fixtures || [];
    if (!fixtures.length) { status.textContent = 'No fixtures listed right now — check again shortly.'; return; }
    const live = fixtures.filter(m => m.status === 'live').length;
    status.textContent = live ? `${live} live now · upcoming fixtures in East Africa Time` : 'Upcoming fixtures · East Africa Time';
    wrap.innerHTML = fixtures.map(fixtureCard).join('');
  } catch {
    status.innerHTML = '<span class="err">Fixtures could not load right now. Please try again shortly.</span>';
  }
}

// Real APK download count via our own /api/downloads (server-side GitHub
// fetch, CDN-cached) — browsers no longer hit GitHub's 60/hr unauthenticated
// rate limit, which made the count disappear. Last real count is kept in
// localStorage and shown if the endpoint is unreachable; the box only hides
// when no real count has ever been seen. Never a fake number.
async function loadDownloadCount() {
  const els = $$('[data-download-count]');
  if (!els.length) return;
  const show = total => els.forEach(el => el.textContent = Number(total).toLocaleString('en-US'));
  let cached = null;
  try { cached = localStorage.getItem('maxmovies:downloadCount'); } catch {}
  if (cached !== null && Number.isFinite(Number(cached))) show(cached);
  try {
    const r = await fetch('/api/downloads');
    if (!r.ok) throw new Error('downloads ' + r.status);
    const j = await r.json();
    const total = Number(j?.data?.total);
    if (!j.success || !Number.isFinite(total)) throw new Error('unexpected');
    show(total);
    try { localStorage.setItem('maxmovies:downloadCount', String(total)); } catch {}
  } catch {
    if (cached === null)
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
    fetch('/assets/install-guide.mp4.b64?v=20261223d').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(t => {
        const bin = atob(t.replace(/\s/g, '')), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        v.src = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
        b.remove(); return v.play();
      }).catch(() => { b.disabled = false; b.textContent = 'Video could not load — follow the steps below'; });
  });
}

// Subtle Christmas UI, 22–26 December only in Africa/Nairobi. Outside those
// dates nothing is inserted, so the site returns to normal automatically.
function initChristmas() {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Nairobi', month: 'numeric', day: 'numeric'
    }).formatToParts(new Date());
    const month = Number(parts.find(p => p.type === 'month')?.value);
    const day = Number(parts.find(p => p.type === 'day')?.value);
    if (month !== 12 || day < 22 || day > 26) return;
    const header = document.querySelector('header.site');
    if (!header || document.querySelector('.xmas-banner')) return;
    const garland = document.createElement('div');
    garland.className = 'xmas-garland';
    garland.setAttribute('aria-hidden', 'true');
    garland.innerHTML = '<i></i>'.repeat(28);
    header.prepend(garland);
    const banner = document.createElement('div');
    banner.className = 'xmas-banner';
    banner.innerHTML = `<div class="wrap"><svg class="xmas-tree" viewBox="0 0 24 28" aria-hidden="true"><path d="M12 1 19 11h-4l6 8H3l6-8H5Z" fill="#22c55e"/><rect x="10.5" y="19" width="3" height="5" rx="1" fill="#92400e"/><circle cx="12" cy="8" r="1.5" fill="#facc15"/><circle cx="9" cy="14" r="1.3" fill="#ef4444"/><circle cx="15" cy="15" r="1.3" fill="#38bdf8"/></svg><b>Merry Christmas from MaxMovies</b><span>· Home of pure entertainment</span></div>`;
    header.after(banner);
  } catch { /* Seasonal accent is optional; never block the page. */ }
}

document.addEventListener('DOMContentLoaded', () => {
  initChristmas();
  initInstallVideo();
  loadUpdate();
  loadDownloadCount();
  loadShots();
  loadFixtures();
  const form = $('#search-form');
  if (form) {
    loadRails();
    form.addEventListener('submit', e => {
      e.preventDefault();
      const q = $('#q').value.trim();
      if (q) loadSearch(q);
    });
  }
  $$('[data-year]').forEach(el => el.textContent = new Date().getFullYear());
});
