// Ergebnis für den Aufrufer (Werkzeug oder Seite).
const p = $('Plan').first().json;
if (!p.write) return [{ json: { ok: false, error: p.error } }];
if ($('Login').isExecuted && !$('Login').first().json.write) return [{ json: { ok: false, status: $('Login').first().json.row.status, error: $('Login').first().json.reason } }];
if (!$('Evaluate').isExecuted) return [{ json: { ok: false, error: 'Der Beitrag ist schon veröffentlicht oder in Arbeit' } }];
const r = $('Evaluate').first().json.row;
return [{ json: r.status === 'published' ? { ok: true, status: r.status, url: postUrl(r) } : { ok: false, status: r.status, error: r.error.replace(/\.$/, '') } }];
