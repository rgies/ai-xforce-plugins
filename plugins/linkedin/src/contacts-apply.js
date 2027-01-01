// Antworten prüfen und Zeilen bilden. Nichts übernehmen, was nicht belegt ist: Adresse aus der Suche, Name aus dem Text, keine erfundene Zahl und kein Satz über die Nachricht selbst im Entwurf.
const plan = $('Plan').first().json, calls = $('Plan Rating').first().json.calls, answers = calls.length ? $('Rate People').all().map(x => x.json) : [], s = settingsOf(rows('Read Settings')), run = runOf({ contactsRun: plan.row.contactsRun }), people = rows('Read People'), now = new Date().toISOString(), out = [];
const answer = ref => { const a = answers.find(x => x.ref === ref)?.data?.personen; return Array.isArray(a) ? a.filter(x => x && typeof x === 'object') : null; }, call = ref => calls.find(x => x.ref === ref);
const clean = v => String(v ?? '').replace(/\b(?:https?:\/\/|www\.)\S+/gi, '').replace(/[^\s<>()"',;:]+@[^\s<>()"',;:]+\.[a-z]{2,}/gi, ''), digits = t => (String(t).match(/\d+/g) ?? []).map(n => n.replace(/^0+(?=\d)/, ''));
const draftOf = (v, input) => { const t = line(clean(v), 300), known = new Set(digits(input)); return digits(t).every(n => known.has(n)) && !/anknüpf|aufhänger|vernetzungsanfrage/i.test(t) ? t : ''; }, FITS = { hoch: 'high', mittel: 'mid', nein: 'low' };
const errors = [], list = answer('suggest'), react = answer('react'), texts = answer('write');
if (plan.searches.length && !$('Web Search').all().some(x => ['ok', 'partial'].includes(x.json.status))) errors.push('Websuche ohne Ergebnis');
if (call('suggest') && !list || call('react') && !react || call('write') && !texts) errors.push('Auswertung fehlgeschlagen');
if (list) {
  const k = call('suggest'), allowed = new Set(k.urls.map(slugOf)), text = ' ' + norm(JSON.parse(k.request.input).recherche) + ' ';
  const good = list.map(x => ({ x, slug: slugOf(x.adresse), name: line(clean(x.name), 120) })).filter(({ x, slug, name }) => allowed.has(slug) && ['hoch', 'mittel'].includes(x.passt) && norm(name).length > 2 && text.includes(' ' + norm(name).split(' ').at(-1) + ' ')).sort((a, c) => (a.x.passt === 'hoch' ? 0 : 1) - (c.x.passt === 'hoch' ? 0 : 1));
  for (const { x, slug, name } of good) {
    if (out.length >= plan.missing) break;
    const p = { kind: 'suggest', slug, name, eventAt: now }; if (knownIn([...people, ...out.map(o => o.row)], p)) continue;
    out.push({ id: -1, row: personRow({ ...p, key: 'suggest|' + slug, role: line(clean(x.funktion), 160), company: line(clean(x.firma), 160), place: line(clean(x.ort), 80), status: 'open', fit: FITS[x.passt], reason: line(clean(x.warum), 400), draft: draftOf(x.text, k.request.input) }) });
  }
}
let added = out.length; const suggested = out.length;
if (react) {
  const k = call('react'), input = k.request.input, entries = JSON.parse(input).eintraege, KIND = { follower: 'follow', like: 'like', kommentar: 'comment' };
  for (const e of entries) {
    const x = react.find(r => r.nr === e.nr); if (!x) continue;
    // Ohne Funktion und Firma ist die Begründung nur Füllsatz.
    const about = line(x.funktion, 160) || line(x.firma, 160), rated = { fit: about ? FITS[x.passt] ?? 'mid' : '', reason: about ? line(clean(x.warum), 400) : '', draft: draftOf(x.text, input), role: line(clean(x.funktion), 160), company: line(clean(x.firma), 160), status: 'open' };
    if (!plan.paste) { const p = people.find(r => Number(r.id) === plan.fresh[e.nr - 1]); if (p) out.push({ id: Number(p.id), row: personRow({ ...rated, role: p.role || rated.role, company: p.company || rated.company }, p) }); continue; }
    const src = plan.paste.lines[e.nr - 1], kind = KIND[x.art], name = line(clean(x.name), 120); if (!kind || !norm(name) || !(' ' + norm(src.text) + ' ').includes(' ' + norm(name).split(' ').at(-1) + ' ')) continue;
    const p = { kind, slug: src.slug, name, post: '', eventAt: now }; if (knownIn([...people, ...out.map(o => o.row)], p)) continue;
    out.push({ id: -1, row: personRow({ ...p, ...rated, key: kind + '|' + src.slug + '|' + now.slice(0, 7), text: kind === 'comment' && norm(src.text).includes(norm(x.kommentar)) ? block(x.kommentar, 1500) : '' }) }); added++;
  }
}
let rewritten = 0;
if (texts) for (const [i, id] of plan.rewrite.entries()) {
  // Ohne brauchbaren neuen Text bleibt der alte stehen.
  const p = people.find(r => Number(r.id) === id), draft = draftOf(texts.find(x => x.nr === i + 1)?.text, call('write').request.input); if (!p || !draft) continue;
  out.push({ id, row: personRow({ draft }, p) }); rewritten++;
}
// Verbrauch je Monat: Suchläufe mit gemessenem Richtwert, Modellaufrufe mit dem Preis aus dem System.
const month = local(Date.now()).day.slice(0, 7), old = run.month === month ? run : {}, cost = Number(old.cost ?? 0) + plan.searches.length * SEARCH_USD + answers.reduce((n, a) => n + (typeof a.costUsd === 'number' ? a.costUsd : 0), 0);
const text = errors.length ? errors.join(', ') : suggested ? suggested + (suggested === 1 ? ' neuer Vorschlag' : ' neue Vorschläge') : plan.searches.length ? 'keine neuen passenden Personen gefunden' : rewritten ? rewritten + (rewritten === 1 ? ' Text neu geschrieben' : ' Texte neu geschrieben') : '';
return [{ json: { ok: !errors.length, added, text, items: out, settings: { row: { contactsRun: JSON.stringify({ ...run, finishedAt: now, ok: !errors.length, text: text || run.text || '', month, searches: Number(old.searches ?? 0) + plan.searches.length, cost: Math.round(cost * 10000) / 10000 }) } } } }];
