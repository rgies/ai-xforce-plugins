// Ein fehlgeschlagener Abruf ändert nichts; der bisherige Wert bleibt stehen.
const req = $('Plan Requests').all().map(x => x.json), res = $input.all().map(x => x.json), s = settingsOf(rows('Read Settings')), now = new Date().toISOString(), day = local(now).day, got = new Map(), profile = {}, errors = [];
req.forEach((q, n) => {
  const r = res[n] ?? {}; if (Number(r.statusCode) !== 200) { errors.push(reason(r)); return; }
  const e = Array.isArray(r.body?.elements) ? r.body.elements : [], sum = e.reduce((t, x) => t + (Number(x.count) || 0), 0), put = (id, m) => got.set(id, { ...(got.get(id) ?? {}), ...m });
  if (q.kind === 'person') put(q.postId, { [q.key]: sum });
  else if (q.kind === 'profile') profile[q.key] = sum;
  // Beiträge ohne jede Aktion lässt LinkedIn aus: das sind Nullen, keine Fehler.
  else for (const p of q.posts) { const t = e.find(x => (x.share ?? x.ugcPost) === p.urn)?.totalShareStatistics ?? {}, n0 = v => Math.max(0, Number(v) || 0); put(p.id, { impressions: n0(t.impressionCount), reactions: n0(t.likeCount), comments: n0(t.commentCount), reshares: n0(t.shareCount), clicks: n0(t.clickCount), ...(t.uniqueImpressionsCount === undefined ? {} : { reached: n0(t.uniqueImpressionsCount) }) }); }
});
const posts = rows('Read Posts'), KEYS = METRICS.map(m => m[0]);
const items = [...got].map(([id, m]) => { const old = posts.find(p => Number(p.id) === id) ?? {}, row = Object.fromEntries(KEYS.map(k => [k, has(m[k]) ? m[k] : has(old[k]) ? old[k] : null])); return { postId: id, day, metricsAt: now, row }; });
const failed = [...new Set(errors)];
return [{ json: { items, settings: { id: s.id, row: { syncAt: now, syncText: failed.length ? cut(failed[0], 200) + (items.length ? ' (' + errors.length + ' von ' + req.length + ' Abrufen)' : '') : '', profile: Object.keys(profile).length ? JSON.stringify({ at: now, ...profile }) : s.profile ?? '' } }, updated: items.length, errors: errors.length } }];
