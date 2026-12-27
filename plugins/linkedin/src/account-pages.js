// Namen der verwalteten Seiten (höchstens 10); ohne Seiten ein Leerschritt.
const kinds = $('Requests').all().map(x => x.json.kind), r = $('Ask LinkedIn').all().map(x => x.json)[kinds.indexOf('pages')];
const ids = Number(r?.statusCode) === 200 ? [...new Set((r.body?.elements ?? []).map(e => /^urn:li:organization:(\d{1,20})$/.exec(String(e.organization ?? e.organizationalTarget ?? ''))?.[1]).filter(Boolean))].slice(0, 10) : [];
return ids.length ? ids.map(id => ({ json: { write: true, id, url: 'https://api.linkedin.com/rest/organizations/' + id } })) : [{ json: { write: false } }];
