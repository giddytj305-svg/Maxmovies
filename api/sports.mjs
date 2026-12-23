import { guard, ok, fail } from './_guard.mjs';

// Sports fixtures for the website: same provider routes the Android app
// uses (sports.dayMatches + sports.home aggregate), metadata only.
// Stream/play fields are stripped here and never reach the browser.
const SPORT_API = 'https://h5-sport-api.aoneroom.com/wefeed-h5api-bff';
const HEADERS = {
  accept: 'application/json',
  'accept-language': 'en-GB,en-US;q=0.9,en;q=0.8',
  origin: 'https://goalnivo.com',
  referer: 'https://goalnivo.com/',
  'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36',
  'x-client-info': JSON.stringify({ timezone: 'Africa/Nairobi' }),
  'x-request-lang': 'en',
};
const text = v => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const epoch = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? (n < 100_000_000_000 ? n * 1000 : n) : 0; };
const logo = t => {
  const raw = t?.avatar?.url || t?.avatar || t?.avator?.url || t?.avator || t?.iconUrl?.url || t?.iconUrl || '';
  const u = text(raw);
  return u.startsWith('//') ? 'https:' + u : (u.startsWith('https://') ? u : '');
};
async function sportGet(path, params = {}) {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(`${SPORT_API}${path}${qs ? '?' + qs : ''}`, { headers: HEADERS, signal: ctl.signal });
    const json = await res.json().catch(() => null);
    if (!res.ok || Number(json?.code ?? -1) !== 0) throw new Error(text(json?.message) || `Sports provider HTTP ${res.status}`);
    return json.data || {};
  } finally { clearTimeout(timer); }
}
function cleanMatch(m, leagueFallback = '') {
  if (!m || typeof m !== 'object' || !text(m.id)) return null;
  const startTime = epoch(m.startTime);
  let endTime = epoch(m.endTime);
  if (!endTime && startTime) endTime = startTime + 10_800_000;
  const now = Date.now();
  const ended = text(m.status) === 'MatchEnded' || (endTime > 0 && now >= endTime);
  const live = !ended && startTime > 0 && now >= startTime
    && (text(m.status) === 'MatchIng' || text(m.statusLive) === 'Living');
  const team = t => ({
    name: text(t?.name),
    abbreviation: text(t?.abbreviation),
    logo: logo(t),
    // Scores only for live/finished matches; never invent a 0-0 pre-match.
    score: (live || ended) && text(t?.score) !== '' ? text(t.score) : null,
  });
  const home = team(m.team1), away = team(m.team2);
  if (!home.name || !away.name || !startTime) return null;
  return {
    id: text(m.id),
    league: text(m.league) || leagueFallback || 'Football',
    round: text(m.matchRound),
    startTime, endTime,
    status: live ? 'live' : ended ? 'finished' : 'upcoming',
    home, away,
  };
}
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  try {
    // Next 7 days in East Africa Time (UTC+3, no DST).
    const now = Date.now();
    const eat = new Date(now + 3 * 3600_000);
    const dayStartUtc = Date.UTC(eat.getUTCFullYear(), eat.getUTCMonth(), eat.getUTCDate()) - 3 * 3600_000;
    const dayCalls = Array.from({ length: 7 }, (_, d) => {
      const startTime = dayStartUtc + d * 86_400_000;
      return sportGet('/live/match-list-v3', {
        status: '0', matchType: 'football', startTime, endTime: startTime + 86_400_000,
      }).then(data => (Array.isArray(data.list) ? data.list : [])
        .flatMap(g => (Array.isArray(g?.matchList) ? g.matchList : [])
          .map(m => cleanMatch(m, text(g?.league)))));
    });
    const aggregateCall = sportGet('/sport/aggregate-v2', { sportType: 'football' })
      .then(data => (Array.isArray(data.latestMatchList) ? data.latestMatchList : []).map(m => cleanMatch(m)));
    const settled = await Promise.allSettled([...dayCalls, aggregateCall]);
    const byId = new Map();
    for (const r of settled) if (r.status === 'fulfilled')
      for (const m of r.value) if (m && !byId.has(m.id)) byId.set(m.id, m);
    if (!byId.size && settled.every(r => r.status === 'rejected'))
      throw new Error('Sports fixtures unavailable right now');
    const rank = { live: 0, upcoming: 1, finished: 2 };
    const fixtures = [...byId.values()]
      .filter(m => m.status !== 'finished' || now - m.endTime < 12 * 3600_000)
      .sort((a, b) => rank[a.status] - rank[b.status] || a.startTime - b.startTime)
      .slice(0, 12);
    ok(res, { fixtures, generatedAt: new Date(now).toISOString(), timezone: 'Africa/Nairobi' });
  } catch (e) { fail(res, e); }
}
