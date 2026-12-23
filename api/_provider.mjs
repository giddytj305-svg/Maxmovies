// Server-side provider layer for the MaxMovies website prototype.
// Cinemax tRPC primary; direct provider fallback (same constructions as
// the Android app). No secrets. Playback resolve uses the phone-proven
// Cinemax-exact construction; CDN bytes are fetched with cdnHeaders.
import { randomUUID } from 'node:crypto';

export const CINEMAX = 'https://cinemax-tria-jmbmav4k.manus.space';
const BFF = 'https://h5-api.aoneroom.com';
const LEGACY = 'https://h5.aoneroom.com';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36';

async function fetchT(url, init = {}, ms = 12000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctl.signal, redirect: 'follow' }); }
  finally { clearTimeout(t); }
}
const text = v => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

export async function trpc(proc, input = null) {
  const url = `${CINEMAX}/api/trpc/${proc}?input=${encodeURIComponent(JSON.stringify({ json: input }))}`;
  const res = await fetchT(url, { headers: { accept: 'application/json', 'user-agent': UA } }, 10000);
  const body = await res.text();
  let json; try { json = JSON.parse(body); } catch { /* hosting page */ }
  const payload = json?.result?.data?.json;
  if (!res.ok || payload === undefined) {
    const e = new Error(`Cinemax ${proc} HTTP ${res.status}${/hosting offline/i.test(body) ? ' (hosting offline)' : ''}`);
    e.status = res.status; throw e;
  }
  return payload;
}

// ---- Direct BFF (search/detail/home) with shared guest token ----
let token = '', tokenExp = 0, minting = null;
const bffHeaders = () => ({
  accept: 'application/json', 'accept-language': 'en-GB,en-US;q=0.9,en;q=0.8',
  'x-client-info': JSON.stringify({ timezone: 'Africa/Nairobi' }), 'x-request-lang': 'en',
  referer: 'https://moviebox.ph/', origin: 'https://moviebox.ph', 'user-agent': UA,
});
async function mint() {
  const res = await fetchT(`${BFF}/wefeed-h5api-bff/subject/search-suggest`, {
    method: 'POST', headers: { ...bffHeaders(), 'content-type': 'application/json' },
    body: JSON.stringify({ keyword: '', perPage: 0 }),
  }, 20000);
  try { token = text(JSON.parse(res.headers.get('x-user') ?? '{}').token); } catch { /* below */ }
  if (!token) {
    const sc = res.headers.getSetCookie?.().join('; ') ?? res.headers.get('set-cookie') ?? '';
    token = /(?:^|;\s*)token=([^;]+)/.exec(sc)?.[1] ?? '';
  }
  if (!token) throw new Error(`BFF token unavailable (HTTP ${res.status})`);
  tokenExp = Date.now() + 3600_000;
  try { const p = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()); if (p.exp) tokenExp = p.exp * 1000; } catch {}
  return token;
}
async function ensureToken(force = false) {
  if (!force && token && Date.now() < tokenExp - 300_000) return token;
  minting ??= mint().finally(() => { minting = null; });
  return minting;
}
async function bff(path, body, params = {}, retry = true) {
  const qs = Object.entries(params).filter(([, v]) => String(v) !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const res = await fetchT(`${BFF}${path}${qs ? '?' + qs : ''}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...bffHeaders(), authorization: `Bearer ${await ensureToken()}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }, 20000);
  const json = await res.json().catch(() => null);
  if ([400, 401, 403].includes(res.status) && retry) { await ensureToken(true); return bff(path, body, params, false); }
  if (!res.ok || Number(json?.code ?? -1) !== 0) throw new Error(json?.message || `BFF ${path} HTTP ${res.status}`);
  return json.data ?? {};
}

// ---- Legacy (trending/detail) with session cookies ----
let cookies = new Map(), sessionAt = 0;
const legacyHeaders = () => ({
  accept: 'application/json, text/plain, */*', 'accept-language': 'en-GB,en-US;q=0.9,en;q=0.8',
  'cache-control': 'no-cache', pragma: 'no-cache', 'user-agent': UA,
  referer: `${LEGACY}/`, origin: LEGACY,
  'x-client-info': JSON.stringify({ timezone: 'Africa/Nairobi' }),
  ...(cookies.size ? { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
});
function mergeCookies(res) {
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [pair] = c.split(';'); const i = pair.indexOf('=');
    if (i > 0) cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
}
async function legacy(path, params = {}, retry = true) {
  if (Date.now() - sessionAt > 1_500_000) {
    cookies.clear();
    mergeCookies(await fetchT(`${LEGACY}/wefeed-h5-bff/app/get-latest-app-pkgs?app_name=moviebox`, { headers: legacyHeaders() }, 20000));
    sessionAt = Date.now();
  }
  const qs = Object.entries(params).filter(([, v]) => String(v) !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const res = await fetchT(`${LEGACY}${path}${qs ? '?' + qs : ''}`, { headers: legacyHeaders() }, 20000);
  mergeCookies(res);
  if ([401, 403].includes(res.status) && retry) { sessionAt = 0; return legacy(path, params, false); }
  const json = await res.json().catch(() => null);
  if (!res.ok || Number(json?.code ?? -1) !== 0) throw new Error(json?.message || `Legacy ${path} HTTP ${res.status}`);
  return json.data ?? {};
}

// ---- Title mapping (trimmed from Android catalogDirect) ----
function img(v, ...keys) {
  for (const k of keys) { let r = v?.[k]; if (Array.isArray(r)) r = r[0];
    const c = r && typeof r === 'object' ? text(r.url) : text(r);
    if (c.startsWith('//')) return 'https:' + c; if (c.startsWith('http')) return c; }
  return '';
}
export function parseTitle(v) {
  if (!v || typeof v !== 'object') return null;
  const n = v.subject && typeof v.subject === 'object' ? v.subject : undefined;
  const id = text(v.subjectId) || text(n?.subjectId);
  const title = text(v.title) || text(n?.title);
  if (!id || !title) return null;
  const st = text(v.subjectType) || text(n?.subjectType);
  return { id, title, cover: img(v, 'cover', 'poster', 'thumbnail') || img(n, 'cover', 'poster'),
    year: (text(v.releaseDate) || text(n?.releaseDate)).slice(0, 4),
    rating: text(v.imdbRatingValue) || text(n?.imdbRatingValue),
    description: (text(v.description) || text(n?.description)).slice(0, 800),
    genre: Array.isArray(v.genre ?? n?.genre) ? (v.genre ?? n.genre).map(text).filter(Boolean).join(', ') : text(v.genre ?? n?.genre),
    isSeries: st === '2' || st === '7', detailPath: text(v.detailPath) || text(n?.detailPath),
    appointmentDate: text(v.appointmentDate) || text(n?.appointmentDate) };
}
export function collectTitles(v, out = [], seen = new Set()) {
  if (Array.isArray(v)) v.forEach(c => collectTitles(c, out, seen));
  else if (v && typeof v === 'object') {
    const t = parseTitle(v);
    if (t && !seen.has(t.id)) { seen.add(t.id); out.push(t); }
    else Object.values(v).forEach(c => collectTitles(c, out, seen));
  }
  return out;
}


// ---- Home sections (metadata only: titles/posters/ratings/dates) ----
const directTitles = v => {
  if (!Array.isArray(v)) return [];
  const seen = new Set(), out = [];
  for (const i of v) { const t = i && typeof i === 'object' ? parseTitle(i) : null;
    if (t && !seen.has(t.id)) { seen.add(t.id); out.push(t); } }
  return out;
};
function parseHome(data) {
  const hero = [], sections = [];
  for (const item of Array.isArray(data?.operatingList) ? data.operatingList : []) {
    if (!item || typeof item !== 'object') continue;
    const type = text(item.type).toUpperCase();
    if (type === 'BANNER') { hero.push(...directTitles(item.banner?.items).filter(t => t.cover && t.id.length > 5 && !/premium|download|vip|sale/i.test(t.title))); continue; }
    if (type === 'SPORT_LIVE' || type === 'FILTER') continue;
    const items = directTitles(item.subjects);
    if (items.length >= (type === 'APPOINTMENT_LIST' ? 1 : 2))
      sections.push({ title: text(item.title) || text(item.name) || 'More to watch', comingSoon: type === 'APPOINTMENT_LIST', items: items.slice(0, 24) });
  }
  if (!hero.length && !sections.length) {
    const all = collectTitles(data);
    if (all.length) sections.push({ title: 'Popular', comingSoon: false, items: all.slice(0, 24) });
  }
  return { hero: [...new Map(hero.map(t => [t.id, t])).values()].slice(0, 12), sections };
}
export async function home() {
  const [b, l] = await Promise.allSettled([
    bff('/wefeed-h5api-bff/home', undefined, { host: 'moviebox.ph' }),
    legacy('/wefeed-h5-bff/web/home'),
  ]);
  const parts = [b, l].filter(r => r.status === 'fulfilled').map(r => parseHome(r.value))
    .filter(d => d.hero.length || d.sections.length);
  if (!parts.length) throw new Error('Catalogue home unavailable');
  const hero = [...new Map(parts.flatMap(d => d.hero).map(t => [t.id, t])).values()].slice(0, 12);
  const map = new Map();
  for (const sec of parts.flatMap(d => d.sections)) {
    const key = sec.title.trim().toLowerCase(), ex = map.get(key);
    if (!ex) { map.set(key, { ...sec, items: [...sec.items] }); continue; }
    const seen = new Set(ex.items.map(i => i.id));
    for (const i of sec.items) if (!seen.has(i.id)) ex.items.push(i);
    ex.items = ex.items.slice(0, 24); ex.comingSoon = ex.comingSoon || sec.comingSoon;
  }
  const secs = [...map.values()].filter(s2 => s2.items.length);
  secs.sort((a, b) => Number(b.comingSoon) - Number(a.comingSoon));
  return { source: 'direct-home', hero, sections: secs.slice(0, 12) };
}

// ---- Public catalog API: Cinemax primary, direct fallback ----
export async function search(keyword, page = 1) {
  try {
    const d = await trpc('moviebox.search', { keyword, page });
    const items = collectTitles(d);
    if (items.length) return { source: 'cinemax', items };
    throw new Error('empty');
  } catch (cinemaxError) {
    const d = await bff('/wefeed-h5api-bff/subject/search',
      { keyword, page, perPage: 20, subjectType: 0 });
    return { source: 'direct-bff', cinemaxError: cinemaxError.message, items: collectTitles(d).slice(0, 30) };
  }
}
export async function trending(page = 1) {
  try {
    const d = await trpc('moviebox.trending', { page });
    const items = collectTitles(d);
    if (items.length) return { source: 'cinemax', items };
    throw new Error('empty');
  } catch (cinemaxError) {
    const d = await legacy('/wefeed-h5-bff/web/subject/trending', { page, perPage: 20 });
    return { source: 'direct-legacy', cinemaxError: cinemaxError.message, items: collectTitles(d) };
  }
}
export async function detail(id, detailPathHint = '') {
  try {
    const d = await trpc('moviebox.detail', { subjectId: id, detailPath: detailPathHint });
    const t = parseTitle(d?.subject ?? d) ?? collectTitles(d)[0];
    if (t) return { source: 'cinemax', item: { ...t, raw: undefined }, seasons: d?.resource?.seasons ?? d?.seasons ?? [] };
    throw new Error('empty');
  } catch (cinemaxError) {
    const [leg, b] = await Promise.all([
      legacy('/wefeed-h5-bff/web/subject/detail', { subjectId: id }).catch(() => null),
      detailPathHint ? bff('/wefeed-h5api-bff/detail', undefined, { detailPath: detailPathHint }).catch(() => null) : null,
    ]);
    const subj = leg?.subject ?? b?.subject;
    const t = parseTitle({ subjectId: id, ...(subj ?? {}) });
    if (!t) throw new Error(`Detail unavailable (cinemax: ${cinemaxError.message})`);
    const seasons = (leg?.resource?.seasons ?? b?.resource?.seasons ?? [])
      .map(s => ({ season: Number(s.se ?? 0), maxEpisode: Number(s.maxEp ?? 0) })).filter(s => s.maxEpisode > 0);
    return { source: 'direct', cinemaxError: cinemaxError.message,
      item: { ...t, detailPath: t.detailPath || detailPathHint }, seasons };
  }
}

