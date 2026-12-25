import { guard, ok, fail } from './_guard.mjs';

// Real APK download count, fetched server-side so visitors don't burn the
// unauthenticated GitHub API rate limit (60/hr per IP) from their browsers —
// that limit is why the count kept disappearing. CDN-cached; if GitHub
// fails, serve the last known real count from this instance instead of
// hiding the box. Never invent a number.
let lastKnown = null; // { total, at }

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=86400');
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    let releases;
    try {
      const r = await fetch(
        'https://api.github.com/repos/giddytj305-svg/maxmovies-releases/releases?per_page=100',
        { headers: { accept: 'application/vnd.github+json', 'user-agent': 'maxmovies-website' }, signal: ctl.signal },
      );
      if (!r.ok) throw new Error('github ' + r.status);
      releases = await r.json();
    } finally { clearTimeout(timer); }
    if (!Array.isArray(releases)) throw new Error('unexpected github response');
    let total = 0;
    for (const rel of releases) for (const a of (rel.assets || []))
      if (/\.apk$/i.test(a.name || '')) total += Number(a.download_count) || 0;
    lastKnown = { total, at: new Date().toISOString() };
    ok(res, { total, source: 'github-releases', updatedAt: lastKnown.at });
  } catch (e) {
    if (lastKnown) {
      ok(res, { total: lastKnown.total, source: 'github-releases', updatedAt: lastKnown.at, stale: true });
    } else {
      fail(res, e);
    }
  }
}
