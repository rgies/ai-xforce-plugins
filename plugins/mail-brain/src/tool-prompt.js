// Auswahl für die Antwort: beste Fundstellen zuerst, jede E-Mail einmal, zusammen höchstens maxInputChars; dem Modell nach Datum sortiert.
const c = $('Configuration').first().json, p = $('Plan Search').first().json, docs = $('Read Texts').all().flatMap(x => x.json.documents ?? []), order = $('Read Requests').first().json.ids ?? [];
const rank = d => { const i = order.indexOf(d.id); return i < 0 ? 5.5 : i; }, seen = new Set(), picked = []; let size = 0;
const label = (d, k) => (d.labels ?? []).filter(l => l.startsWith(k + ':')).map(l => l.slice(k.length + 1));
for (const d of [...docs].sort((a, b) => rank(a) - rank(b))) {
  const key = (d.meta?.m ?? d.id) + ' ' + (label(d, 'von')[0] ?? ''); if (seen.has(key)) continue;
  const mail = { datum: String(d.date).slice(0, 10), von: label(d, 'von')[0] ?? '', an: label(d, 'an').slice(0, 6).join(', '), betreff: d.title, text: d.text + (d.truncated ? ' […]' : '') }, chars = JSON.stringify(mail).length + 12;
  if (size + chars > c.maxInputChars) continue; size += chars; seen.add(key); picked.push({ ...mail, date: d.date });
}
const mails = picked.sort((a, b) => String(a.date).localeCompare(String(b.date))).map(({ date, ...m }, i) => ({ nr: i + 1, ...m }));
return [{ json: { mails, request: { operation: 'extract', ref: 'answer', instructions: c.instructions, input: JSON.stringify({ heute: today, frage: p.question, ...(p.person ? { person: p.person } : {}), emails: mails }),
  schema: { type: 'object', properties: { found: { type: 'boolean', description: 'true, wenn die E-Mails die Frage ganz oder teilweise beantworten' }, answer: { type: 'string', description: 'Antwort mit Belegen in der Form [nr]' }, sources: { type: 'array', items: { type: 'integer' }, description: 'nr der E-Mails, auf die sich die Antwort stützt' } }, required: ['found', 'answer', 'sources'], additionalProperties: false } } } }];
