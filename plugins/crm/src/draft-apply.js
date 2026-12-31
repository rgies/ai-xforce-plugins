// Entwürfe, Teil 2: Antworten prüfen. Eine Zahl, die nicht in der Eingabe steht, ist erfunden: Dann bleibt der Entwurf weg, bis sich etwas ändert.
const plan = $('Plan Drafts').first().json, answers = plan.calls.length ? $('Write Drafts').all().map(x => x.json) : [], saves = [], used = usageOf(answers);
const unlink = v => String(v ?? '').replace(/\b(?:https?:\/\/|www\.)\S+/gi, '').replace(/[^\s<>()"',;:]+@[^\s<>()"',;:]+\.[a-z]{2,}/gi, ''), digits = t => (String(t).match(/\d+/g) ?? []).map(n => n.replace(/^0+(?=\d)/, ''));
for (const call of plan.calls) {
  const a = answers.find(x => x.ref === call.ref || x.ref === call.request.ref)?.data; if (!a || typeof a !== 'object') continue;
  const known = new Set(digits(call.request.input)), ok = t => digits(t).every(n => known.has(n)), one = (v, n) => { const t = line(unlink(v), n); return ok(t) ? t : ''; };
  let draft = null;
  if (call.input.aufgabe === 'linkedin') { const text = block(unlink(a.text), 1500); draft = { art: 'linkedin', ...(text && ok(text) ? { text } : {}), hinweis: one(a.hinweis, 300) }; }
  else if (['mail', 'termin', 'aufgabe'].includes(a.art)) {
    const text = block(unlink(a.text), 2500), betreff = line(unlink(a.betreff), 120), mail = a.art === 'mail' && !!text && !!betreff && ok(text) && ok(betreff);
    draft = { art: a.art === 'mail' && !mail ? 'aufgabe' : a.art, ...(mail ? { betreff, text } : {}), hinweis: one(a.hinweis, 300) };
  }
  // stepAt mitschreiben: Das Speichern ändert sonst das Datum, an dem ältere Zeilen ihren Schritt erkennen.
  if (draft) saves.push({ id: call.id, row: { stepAt: call.stepAt, draft: JSON.stringify(draft), draftKey: call.key } });
}
const steps = $('Apply Steps').first().json.usage, sum = k => Number(steps[k] ?? 0) + Number(used[k] ?? 0);
return [{ json: { saves, usage: { kind: 'day', day: today, calls: plan.calls.length + Number(steps.calls), ...Object.fromEntries(Object.keys(used).map(k => [k, sum(k)])) } } }];
