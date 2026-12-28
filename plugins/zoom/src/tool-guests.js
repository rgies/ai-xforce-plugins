// Wer schon angemeldet ist, bekommt keine zweite E-Mail.
const p = $('Check Meeting').first().json, r = $input.first().json;
if (!good(r)) return [{ json: { write: false, error: reason(r) + '. Es wurde niemand angemeldet.' } }];
const known = new Set((r.body?.registrants ?? []).map(x => String(x.email ?? '').toLowerCase())), fresh = p.guests.filter(g => !known.has(g.email));
if (!fresh.length) return [{ json: { write: false } }];
return fresh.map(g => ({ json: { write: true, email: g.email, name: g.name, url: p.url + '/registrants', body: { email: g.email, first_name: g.first_name, ...(g.last_name ? { last_name: g.last_name } : {}), language: p.language } } }));
