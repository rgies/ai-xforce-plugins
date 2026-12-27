// Welche Beiträge sind fällig? Neue täglich, ältere seltener: LinkedIn erlaubt neuen Apps nur 100 Abrufe je Konto und Tag.
const cfg = $('Configuration').first().json, q = $('Start Or Schedule').first().json, s = settingsOf(rows('Read Settings')), now = Date.now(), DAY = 86400000;
const only = Number(q.postId ?? 0), live = rows('Read Posts').filter(p => p.status === 'published' && isUrn(p.urn) && (!only || Number(p.id) === only));
if (s.mode !== 'community' || s.stats === 'no' || s.status !== 'ok') return [{ json: { write: false } }];
const age = p => (now - Date.parse(p.publishedAt)) / DAY, waited = p => { const t = Date.parse(p.metricsAt ?? ''); return Number.isNaN(t) ? Infinity : (now - t) / DAY; };
const due = p => only || waited(p) >= (age(p) <= 14 ? (q.manual ? 0.2 : 0.8) : age(p) <= 90 ? 3 : 14);
const order = (a, c) => Number(age(a) > 14) - Number(age(c) > 14) || waited(c) - waited(a);
const enc = encodeURIComponent, out = [], add = (kind, url, more) => out.push({ json: { write: true, kind, url: 'https://api.linkedin.com/rest/' + url, ...more } });
for (const p of live.filter(p => p.authorUrn === s.personUrn && age(p) <= 365 && due(p)).sort(order).slice(0, cfg.maxPosts)) {
  const share = p.urn.startsWith('urn:li:share:');
  for (const [key, type] of METRICS) add('person', 'memberCreatorPostAnalytics?q=entity&entity=(' + (share ? 'share' : 'ugc') + ':' + enc(p.urn) + ')&queryType=' + type + '&aggregation=TOTAL', { postId: Number(p.id), key });
}
// Unternehmensseite: ein Abruf je Beitragsart für bis zu 50 Beiträge.
const page = /^urn:li:organization:\d+$/.test(s.orgUrn ?? '') ? live.filter(p => p.authorUrn === s.orgUrn && age(p) <= 365) : [];
for (const [type, prefix] of [['shares', 'urn:li:share:'], ['ugcPosts', 'urn:li:ugcPost:']]) {
  const list = page.filter(p => p.urn.startsWith(prefix)).sort((a, c) => String(c.publishedAt).localeCompare(String(a.publishedAt))).slice(0, 50);
  if (list.length) add('organization', 'organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=' + enc(s.orgUrn) + '&' + type + '=List(' + list.map(p => enc(p.urn)).join(',') + ')', { posts: list.map(p => ({ id: Number(p.id), urn: p.urn })) });
}
// Ganzes Profil der letzten 28 Tage, auch von Hand geschriebene Beiträge.
if (!only) { const d = t => { const x = new Date(t); return '(day:' + x.getUTCDate() + ',month:' + (x.getUTCMonth() + 1) + ',year:' + x.getUTCFullYear() + ')'; };
  for (const [key, type] of METRICS.slice(0, 4)) add('profile', 'memberCreatorPostAnalytics?q=me&queryType=' + type + '&aggregation=TOTAL&dateRange=(start:' + d(now - 28 * DAY) + ',end:' + d(now) + ')', { key }); }
return out.length ? out : [{ json: { write: false } }];
